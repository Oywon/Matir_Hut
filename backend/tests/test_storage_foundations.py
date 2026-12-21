import pytest
from concurrent.futures import ThreadPoolExecutor
from datetime import date, timedelta
from threading import Barrier
from uuid import uuid4

from sqlalchemy import func, select

from app.core.db import SessionLocal
from app.models import (
    AuditEvent, FeatureFlag, IdempotencyRecord, InventoryLot, Notification, Outbox, SaleTransaction,
)
from app.services.flags import get_flags
from tests.test_workflows import auth, register


pytestmark = pytest.mark.usefixtures("preapproved_buyers")


def test_cached_flags_are_allowlisted_and_expire(client):
    with SessionLocal() as db:
        db.add(FeatureFlag(key="COMMUNITY_ENABLED", enabled=True))
        db.commit()
        assert get_flags(db, now=100)["COMMUNITY_ENABLED"]
        db.get(FeatureFlag, "COMMUNITY_ENABLED").enabled = False
        db.commit()
        assert get_flags(db, now=129)["COMMUNITY_ENABLED"]
        assert not get_flags(db, now=130)["COMMUNITY_ENABLED"]


def test_safe_retries_are_scoped_and_atomic(client):
    farmer = register(client, "Seller", "+8801700000241", "farmer")
    buyer = register(client, "Buyer", "+8801700000242", "buyer")
    payload = dict(buyer_id=buyer["user"]["id"], quantity_kg="125", price_per_kg="44",
                   district="Faridpur", upazila="Sadar", sale_date=date.today().isoformat())
    path = "/api/v1/sales"
    headers = auth(farmer["access_token"])
    assert client.post(path, headers=headers, json=payload).status_code == 422
    headers["Idempotency-Key"] = str(uuid4())
    assert client.post(path, headers=headers, json=dict(payload, buyer_id="missing")).status_code == 404
    with SessionLocal() as db:
        assert db.scalar(select(IdempotencyRecord)) is None
    first = client.post(path, headers=headers, json=payload)
    assert first.status_code == 201
    replay = client.post(path, headers=headers, json=payload)
    assert replay.status_code == 201 and first.json() == replay.json()
    conflict = client.post(path, headers=headers, json=dict(payload, price_per_kg="45"))
    assert conflict.status_code == 422 and conflict.json()["code"] == "IDEMPOTENCY_MISMATCH"
    confirm = f"/api/v1/lots/{first.json()['id']}/confirm"
    buyer_headers = auth(buyer["access_token"]) | {"Idempotency-Key": headers["Idempotency-Key"]}
    for _ in range(2):
        assert client.post(confirm, headers=buyer_headers, json={"confirm": True}).status_code == 200
    with SessionLocal() as db:
        assert db.scalar(select(func.count()).select_from(SaleTransaction)) == 1
        assert db.scalar(select(func.count()).select_from(Notification)) == 2
        assert db.scalar(select(func.count()).select_from(Outbox)) == 2
        lot_id = db.scalar(select(InventoryLot.id))
        record = db.scalar(select(IdempotencyRecord).where(IdempotencyRecord.actor_id == farmer["user"]["id"]))
        record.expires_at -= timedelta(hours=25)
        db.commit()
    declare = f"/api/v1/lots/{lot_id}/declare"
    declaration = dict(purpose="storage", storage_location="Test store",
                       expected_release_date=(date.today() + timedelta(days=2)).isoformat())
    assert client.post(declare, headers=auth(buyer["access_token"]), json=declaration).status_code == 422
    buyer_headers["Idempotency-Key"] = str(uuid4())
    original = client.post(declare, headers=buyer_headers, json=declaration)
    repeated = client.post(declare, headers=buyer_headers, json=declaration)
    assert original.status_code == repeated.status_code == 200
    assert original.json() == repeated.json()
    with SessionLocal() as db:
        assert db.scalar(select(func.count()).select_from(AuditEvent).where(
            AuditEvent.entity_id == lot_id, AuditEvent.event_type == "inventory_declared",
        )) == 1
    assert client.post(path, headers=headers, json=payload).json()["id"] != first.json()["id"]


def test_simultaneous_retries_create_one_sale_and_notification(client):
    farmer = register(client, "Test seller", "+8801700000243", "farmer")
    buyer = register(client, "Test buyer", "+8801700000244", "buyer")
    data = dict(buyer_id=buyer["user"]["id"], quantity_kg="15", price_per_kg="42",
                district="Faridpur", upazila="Sadar", sale_date=date.today().isoformat())
    headers = auth(farmer["access_token"]) | {"Idempotency-Key": str(uuid4())}
    barrier = Barrier(2)

    def submit():
        barrier.wait(timeout=10)
        return client.post("/api/v1/sales", headers=headers, json=data)

    with ThreadPoolExecutor(max_workers=2) as pool:
        futures = [pool.submit(submit) for _ in range(2)]
        a, b = [future.result(timeout=30) for future in futures]
    assert a.status_code == b.status_code == 201
    assert a.json() == b.json()
    with SessionLocal() as db:
        for table in (SaleTransaction, Notification, Outbox, IdempotencyRecord):
            assert db.scalar(select(func.count()).select_from(table)) == 1
        assert db.scalar(select(func.count()).select_from(AuditEvent).where(
            AuditEvent.entity_id == a.json()["id"], AuditEvent.event_type == "submitted",
        )) == 1
