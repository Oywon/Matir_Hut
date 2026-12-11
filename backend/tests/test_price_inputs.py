from datetime import date, datetime, timezone
from decimal import Decimal

from app.core.db import SessionLocal
from app.models import AuditEvent, MarketObservation, ProductionCost, User
from app.security import hash_password
from app.services.audit import verify_entity_chain
from sqlalchemy import select


def test_public_onion_trend_is_daily_local_and_source_separated(client, monkeypatch):
    monkeypatch.setattr("app.api.market_day", lambda: date(2026, 4, 14))
    path = "/api/v1/prices/onion-trend"
    assert client.get(path).json()["points"] == []

    observations = [
        ("2026-03-31T17:59:00", "Faridpur", "onion", "A", "99", False),  # Before April 1 in Dhaka.
        ("2026-03-31T18:00:00", "Faridpur", "onion", "A", "62", False),
        ("2026-04-01T06:00:00", "Faridpur", "onion", "A", "66", False),
        ("2026-04-01T07:00:00", "Faridpur", "onion", "B", "60", False),
        ("2026-04-02T07:00:00", "Faridpur", "onion", "A", "90", True),
        ("2026-04-14T17:59:00", "Faridpur", "onion", "A", "58", False),
        ("2026-04-14T18:00:00", "Faridpur", "onion", "A", "97", False),
        ("2026-04-14T04:00:00", "Pabna", "onion", "A", "80", False),
        ("2026-04-14T04:00:00", "Faridpur", "potato", "A", "80", False),
    ]
    with SessionLocal() as db:
        for stamp, district, crop, market, price, simulated in observations:
            db.add(MarketObservation(
                crop=crop, district=district, upazila="Sadar", market=market,
                price_per_kg=Decimal(price), source_label="Test observation",
                simulated=simulated, observed_at=datetime.fromisoformat(stamp).replace(tzinfo=timezone.utc),
            ))
        db.commit()

    response = client.get(path)
    assert response.status_code == 200, response.text
    assert response.json() == {
        "start_date": "2026-04-01", "end_date": "2026-04-14", "price_level": "market",
        "simulated": False, "points": [
            {"date": "2026-04-01", "price_per_kg": "62.00"},
            {"date": "2026-04-14", "price_per_kg": "58.00"},
        ],
    }


def _register(client, name: str, phone: str, role: str) -> dict:
    response = client.post("/api/v1/auth/register", json={
        "name": name, "phone": phone, "password": "PriceInput!123", "role": role,
    })
    assert response.status_code == 201, response.text
    return response.json()


def _admin_token(client) -> str:
    with SessionLocal() as db:
        db.add(User(name="Price administrator", phone="+8801700000951", role="admin",
                    password_hash=hash_password("PriceInput!123")))
        db.commit()
    response = client.post("/api/v1/auth/login", json={
        "phone": "+8801700000951", "password": "PriceInput!123",
    })
    return response.json()["access_token"]


def test_admin_can_upsert_price_inputs_and_append_market_observations(client):
    farmer = _register(client, "Price farmer", "+8801700000952", "farmer")
    headers = {"Authorization": f"Bearer {_admin_token(client)}"}
    path = "/api/v1/admin/prices/cost-input"
    payload = {
        "crop": "onion", "district": "Faridpur", "upazila": "Sadar",
        "cost_per_kg": "40.00", "margin_rate": "0.1000", "range_rate": "0.0500",
        "source_label": "Synthetic test fixture",
    }
    denied = client.put(path, headers={"Authorization": f"Bearer {farmer['access_token']}"}, json=payload)
    assert denied.status_code == 403

    created = client.put(path, headers=headers, json=payload)
    assert created.status_code == 200
    assert created.json()["simulated"] is True
    assert created.json()["version"] == 1
    updated = client.put(path, headers=headers, json={**payload, "cost_per_kg": "42.00"})
    assert updated.status_code == 200
    assert updated.json()["id"] == created.json()["id"]
    assert updated.json()["simulated"] is True
    assert updated.json()["version"] == 2

    price = client.get("/api/v1/prices/fair-range?district=Faridpur&upazila=Sadar")
    assert price.status_code == 200
    assert price.json()["simulated"] is True
    assert price.json()["source_label"] == "Synthetic test fixture"

    observation = client.post("/api/v1/admin/prices/observations", headers=headers, json={
        "crop": "onion", "district": "Faridpur", "upazila": "Sadar",
        "market": "Faridpur demo market", "price_per_kg": "47.00",
        "source_label": "Synthetic test observation",
    })
    assert observation.status_code == 201
    assert observation.json()["simulated"] is True
    assert observation.json()["source_label"] == "Synthetic test observation"

    with SessionLocal() as db:
        config = db.scalar(select(ProductionCost).where(
            ProductionCost.crop == "onion",
            ProductionCost.district == "Faridpur",
            ProductionCost.upazila == "Sadar",
        ))
        events = db.scalars(select(AuditEvent).where(
            AuditEvent.entity_type == "production_cost", AuditEvent.entity_id == config.id,
        )).all()
        assert len(events) == 2
        assert config.version == 2
        assert verify_entity_chain(db, "production_cost", config.id)
