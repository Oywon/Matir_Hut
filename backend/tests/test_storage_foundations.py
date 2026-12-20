from datetime import date, timedelta
from uuid import uuid4

from sqlalchemy import func, select

from app.core.db import SessionLocal
from app.models import FeatureFlag, IdempotencyRecord, Notification, Outbox, SaleTransaction
from app.services.flags import get_flags
from tests.test_workflows import auth, register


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
        record = db.scalar(select(IdempotencyRecord).where(IdempotencyRecord.actor_id == farmer["user"]["id"]))
        record.expires_at -= timedelta(hours=25)
        db.commit()
    assert client.post(path, headers=headers, json=payload).json()["id"] != first.json()["id"]
