from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta, timezone
from threading import Barrier

import pytest
from sqlalchemy import select

from app.core.db import SessionLocal, engine
from app.models import AuditEvent, InventoryLot, Notification, RefreshSession, SaleTransaction, User
from app.security import hash_password
from app.services.audit import record_event, verify_entity_chain
from app.services.workflows import expire_pending_transactions


pytestmark = pytest.mark.usefixtures("preapproved_buyers")


def _register(client, name: str, phone: str, role: str) -> dict:
    response = client.post("/api/v1/auth/register", json={
        "name": name, "phone": phone, "password": "ConcurrencyTest!123", "role": role,
    })
    assert response.status_code == 201, response.text
    return response.json()


def _auth(account: dict) -> dict[str, str]:
    return {"Authorization": f"Bearer {account['access_token']}"}


@pytest.mark.skipif(engine.dialect.name != "postgresql", reason="requires PostgreSQL row-lock semantics")
def test_concurrent_audit_appends_serialize_on_entity_row(client):
    with SessionLocal() as db:
        user = User(name="Concurrency fixture", phone="+8801700000331", role="farmer",
                    password_hash=hash_password("ConcurrencyTest!123"))
        db.add(user)
        db.commit()
        user_id = user.id

    barrier = Barrier(2)

    def append_event(index: int):
        with SessionLocal() as db:
            barrier.wait(timeout=10)
            record_event(
                db,
                entity_type="user",
                entity_id=user_id,
                actor_id=user_id,
                event_type="concurrency_test",
                payload={"writer": index},
            )
            db.commit()

    with ThreadPoolExecutor(max_workers=2) as pool:
        list(pool.map(append_event, (1, 2)))

    with SessionLocal() as db:
        events = db.scalars(select(AuditEvent).where(
            AuditEvent.entity_type == "user", AuditEvent.entity_id == user_id,
        )).all()
        assert len(events) == 2
        assert verify_entity_chain(db, "user", user_id)


@pytest.mark.skipif(engine.dialect.name != "postgresql", reason="requires PostgreSQL row-lock semantics")
def test_concurrent_refresh_rotation_allows_one_use_and_revokes_on_replay(client):
    account = _register(client, "Refresh concurrency", "+8801700000311", "farmer")
    barrier = Barrier(2)

    def rotate():
        barrier.wait(timeout=10)
        return client.post("/api/v1/auth/refresh", json={"refresh_token": account["refresh_token"]})

    with ThreadPoolExecutor(max_workers=2) as pool:
        responses = list(pool.map(lambda _index: rotate(), (1, 2)))
    assert sorted(response.status_code for response in responses) == [200, 401]
    successful = next(response for response in responses if response.status_code == 200).json()
    assert client.get("/api/v1/users/me", headers={
        "Authorization": f"Bearer {successful['access_token']}",
    }).status_code == 401
    with SessionLocal() as db:
        sessions = db.query(RefreshSession).all()
        user = db.get(User, account["user"]["id"])
        assert len(sessions) == 2
        assert all(session.revoked_at is not None for session in sessions)
        assert user.token_version == 1


@pytest.mark.skipif(engine.dialect.name != "postgresql", reason="requires PostgreSQL row-lock semantics")
def test_concurrent_stock_releases_cannot_oversell_a_lot(client):
    farmer = _register(client, "Stock farmer", "+8801700000321", "farmer")
    buyer = _register(client, "Stock buyer", "+8801700000322", "buyer")
    sale = client.post("/api/v1/transactions", headers=_auth(farmer), json={
        "buyer_id": buyer["user"]["id"], "quantity_kg": "10", "price_per_kg": "40",
        "district": "Faridpur", "upazila": "Sadar", "sale_date": date.today().isoformat(),
    })
    assert sale.status_code == 201
    confirmation = client.post(f"/api/v1/transactions/{sale.json()['id']}/confirm",
                               headers=_auth(buyer), json={"confirm": True})
    assert confirmation.status_code == 200
    lots = client.get("/api/v1/inventory/lots", headers=_auth(buyer))
    lot_id = lots.json()[0]["id"]
    declaration = client.post(f"/api/v1/inventory/lots/{lot_id}/declaration", headers=_auth(buyer), json={
        "purpose": "storage", "storage_location": "Concurrency test warehouse",
        "expected_release_date": (date.today() + timedelta(days=1)).isoformat(),
    })
    assert declaration.status_code == 200

    barrier = Barrier(2)

    def release_stock():
        barrier.wait(timeout=10)
        return client.post(f"/api/v1/inventory/lots/{lot_id}/movements", headers=_auth(buyer), json={
            "movement_type": "release", "quantity_kg": "7",
        })

    with ThreadPoolExecutor(max_workers=2) as pool:
        responses = list(pool.map(lambda _index: release_stock(), (1, 2)))
    assert sorted(response.status_code for response in responses) == [200, 422]

    refreshed = client.get("/api/v1/inventory/lots", headers=_auth(buyer))
    assert float(refreshed.json()[0]["remaining_quantity_kg"]) == 3.0
    history = client.get(f"/api/v1/inventory/lots/{lot_id}/history", headers=_auth(buyer))
    assert history.status_code == 200
    assert history.json()["chain_valid"] is True


@pytest.mark.skipif(engine.dialect.name != "postgresql", reason="requires PostgreSQL row-lock semantics")
def test_concurrent_transaction_confirmations_create_one_inventory_lot(client):
    farmer = _register(client, "Confirm farmer", "+8801700000341", "farmer")
    buyer = _register(client, "Confirm buyer", "+8801700000342", "buyer")
    sale = client.post("/api/v1/transactions", headers=_auth(farmer), json={
        "buyer_id": buyer["user"]["id"], "quantity_kg": "8", "price_per_kg": "42",
        "district": "Faridpur", "upazila": "Sadar", "sale_date": date.today().isoformat(),
    })
    assert sale.status_code == 201
    transaction_id = sale.json()["id"]
    barrier = Barrier(2)

    def confirm_sale():
        barrier.wait(timeout=10)
        return client.post(f"/api/v1/transactions/{transaction_id}/confirm",
                           headers=_auth(buyer), json={"confirm": True})

    with ThreadPoolExecutor(max_workers=2) as pool:
        responses = list(pool.map(lambda _index: confirm_sale(), (1, 2)))
    assert sorted(response.status_code for response in responses) == [200, 409]

    with SessionLocal() as db:
        lots = db.scalars(select(InventoryLot).where(
            InventoryLot.transaction_id == transaction_id,
        )).all()
        assert len(lots) == 1
        assert verify_entity_chain(db, "transaction", transaction_id)


@pytest.mark.skipif(engine.dialect.name != "postgresql", reason="requires PostgreSQL row-lock semantics")
def test_concurrent_expiry_workers_process_each_sale_once(client):
    farmer = _register(client, "Expiry race farmer", "+8801700000351", "farmer")
    buyer = _register(client, "Expiry race buyer", "+8801700000352", "buyer")
    sale = client.post("/api/v1/transactions", headers=_auth(farmer), json={
        "buyer_id": buyer["user"]["id"], "quantity_kg": "8", "price_per_kg": "42",
        "district": "Faridpur", "upazila": "Sadar", "sale_date": date.today().isoformat(),
    })
    assert sale.status_code == 201
    transaction_id = sale.json()["id"]
    with SessionLocal() as db:
        transaction = db.get(SaleTransaction, transaction_id)
        transaction.created_at = datetime.now(timezone.utc) - timedelta(hours=49)
        db.commit()

    barrier = Barrier(2)

    def expire():
        with SessionLocal() as db:
            barrier.wait(timeout=10)
            expired = expire_pending_transactions(db)
            db.commit()
            return expired

    with ThreadPoolExecutor(max_workers=2) as pool:
        expired_counts = list(pool.map(lambda _index: expire(), (1, 2)))
    assert sorted(expired_counts) == [0, 1]

    with SessionLocal() as db:
        expiration_events = db.scalars(select(AuditEvent).where(
            AuditEvent.entity_type == "transaction",
            AuditEvent.entity_id == transaction_id,
            AuditEvent.event_type == "expired_unconfirmed",
        )).all()
        notifications = db.scalars(select(Notification).where(
            Notification.user_id.in_((farmer["user"]["id"], buyer["user"]["id"])),
            Notification.title.in_(("Transaction unconfirmed", "Transaction response overdue")),
        )).all()
        assert len(expiration_events) == 1
        assert len(notifications) == 2
        assert verify_entity_chain(db, "transaction", transaction_id)
