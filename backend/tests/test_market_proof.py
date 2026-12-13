from datetime import date, timedelta
from decimal import Decimal

from sqlalchemy import insert
from sqlalchemy.exc import DBAPIError
import pytest

from app.core.config import settings
from app.core.db import SessionLocal
from app.models import ProductionCost, User
from app.radar.engine import neutral_note
from app.radar.indicators import holding_lens
from app.security import create_access_token
from app.services.audit import record_event
from mcp_server.server import readonly_session

API = "/api/v1"


def test_price_proof_is_reproducible(client):
    with SessionLocal() as db:
        db.add(ProductionCost(crop="onion", district="Faridpur", upazila="Faridpur Sadar",
                              cost_per_kg=35, margin_rate=Decimal(".15"), range_rate=Decimal(".05"),
                              source_label="Test input", simulated=True))
        db.commit()
    path = f"{API}/prices/fair?crop=onion&district=Faridpur&upazila=Faridpur+Sadar"
    for offer, status, gap in (("38.24", "green", 0), ("35.24", "amber", 3000), ("35.23", "red", 3010)):
        proof = client.get(f"{path}&offer={offer}").json()
        assert (proof["minimum"], proof["maximum"]) == ("38.24", "42.26")
        components = {key: Decimal(value) for key, value in proof["components"].items() if value is not None}
        midpoint = (components["production_cost_per_kg"] + components["margin_per_kg"]) * components["cost_weight"]
        midpoint += components.get("local_reference_per_kg", 0) * components["reference_weight"]
        assert midpoint == components["unrounded_midpoint"]
        rate = components["range_rate"]
        assert [Decimal(proof[key]) for key in ("minimum", "maximum")] == [
            (midpoint * (1 - rate)).quantize(Decimal(".01")), (midpoint * (1 + rate)).quantize(Decimal(".01")),
        ]
        assert proof["provenance"]["source"] == "rules"
        assert proof["provenance"]["simulated"] is True
        assert proof["offer_comparison"]["status"] == status
        assert Decimal(proof["offer_comparison"]["gap_bdt_per_ton"]) == gap


def test_impact_invariants_and_missing_scenario(client):
    path = f"{API}/simulation/impact"
    baseline = client.get(path).json()
    assert baseline["simulated"] and baseline["formula_version"] == "v1"
    assert baseline["flag_day"] == 41 and baseline["action_day"] == 44
    assert len(baseline["points"]) == 90
    for point in client.get(f"{path}?deter_share=0").json()["points"]:
        assert point["retail_without"] == point["retail_with"]
    stronger = client.get(f"{path}?deter_share=0.9").json()
    assert all(after["retail_with"] <= before["retail_with"]
               for before, after in zip(baseline["points"], stronger["points"], strict=True))
    no_scenario = client.get(f"{path}?district=Dhaka").json()
    assert not no_scenario["scenario_available"] and not no_scenario["points"]
    assert set(no_scenario["counters"].values()) == {0}
    assert client.get(f"{path}?deter_share=1.1").status_code == 422


def test_passport_owner_shares_coarse_timeline(client):
    def register(role, phone):
        result = client.post(f"{API}/auth/register", json={
            "name": f"Example {role}", "phone": phone, "password": "test-password-123", "role": role,
        }).json()
        return result["user"]["id"], {"Authorization": f"Bearer {result['access_token']}"}

    _, farmer = register("farmer", "+8801830010401")
    buyer_id, buyer = register("buyer", "+8801830010402")
    _, other = register("buyer", "+8801830010403")
    sale = client.post(f"{API}/transactions", headers=farmer, json={
        "buyer_id": buyer_id, "crop": "onion", "quantity_kg": 123, "price_per_kg": 42,
        "district": "Faridpur", "upazila": "Faridpur Sadar", "sale_date": date.today().isoformat(),
    }).json()
    transaction = sale["id"]
    assert client.post(f"{API}/transactions/{transaction}/confirm", headers=buyer, json={"confirm": True}).is_success
    lot = client.get(f"{API}/inventory/lots", headers=buyer).json()[0]["id"]
    path = f"{API}/lots/{lot}/passport"
    assert client.get(path, headers=other).status_code == 404
    assert client.get(f"{API}/transactions/{transaction}/passport", headers=farmer).json()["chain_verified"]
    assert client.post(f"{path}/share", headers=farmer).status_code == 403
    assert client.get(path, headers=buyer).json()["public_code"] is None
    assert client.post(f"{API}/inventory/lots/{lot}/declaration", headers=buyer, json={
        "purpose": "storage", "storage_location": "Private facility",
        "expected_release_date": (date.today() + timedelta(days=1)).isoformat(),
    }).is_success
    assert client.post(f"{API}/inventory/lots/{lot}/movements", headers=buyer, json={
        "movement_type": "release", "quantity_kg": 123,
    }).is_success
    code = client.post(f"{path}/share", headers=buyer).json()["public_code"]
    assert code and client.post(f"{path}/share", headers=buyer).json()["public_code"] == code
    response = client.get(f"{API}/public/passport/{code}")
    assert response.is_success and response.headers["cache-control"] == "private, no-store"
    public = response.json()
    assert set(public) == {"simulated", "chain_verified", "stages"}
    assert public["chain_verified"]
    assert all(set(stage) == {"stage", "verified", "days_elapsed"} for stage in public["stages"])
    assert [stage["verified"] for stage in public["stages"]] == [None, True, True, True, True]
    assert all(secret not in response.text for secret in (lot, transaction, "Private facility", "Faridpur", buyer_id))


def test_holding_baseline_and_neutral_review_language():
    assert not holding_lens(40, [20] * 19)["available"]
    zero_mad = holding_lens(40, [20] * 20)
    assert zero_mad["available"] and zero_mad["robust_score"] is None
    baseline = holding_lens(21, [10] * 10 + [20] * 10)
    assert baseline["median"] == 15 and baseline["mad"] == 5
    for word in ("guilty", "hoarder", "culprit", "criminal", "offender", "অপরাধী", "দোষী", "মজুতদার"):
        assert not neutral_note(word)
    assert neutral_note("Please review the dates and weather records.")


def test_mcp_session_rejects_inserts(client):
    with readonly_session() as db:
        with pytest.raises(DBAPIError):
            db.execute(insert(User).values(name="write test", role="farmer", phone="+8801830010404", password_hash="x"))


def test_demo_mode_switch_is_gated(client, monkeypatch):
    monkeypatch.setattr(settings, "demo_mode", False)
    assert client.get(f"{API}/demo/status").json() == {"enabled": False, "accounts": {}}
    monkeypatch.setattr(settings, "demo_mode", True)
    assert client.get(f"{API}/demo/status").json()["accounts"]["buyer"]


def test_demo_tamper_only_changes_a_copy(client, monkeypatch):
    monkeypatch.setattr(settings, "demo_mode", True)
    with SessionLocal() as db:
        admin = User(name="Example administrator", role="admin", phone="+8801830010405", password_hash="unused")
        db.add(admin)
        db.flush()
        token = create_access_token(admin)
        for index in range(23):
            record_event(db, entity_type="test", entity_id="copy-verification", actor_id=admin.id,
                         event_type="seeded", payload={"entry": index + 1})
            db.flush()
        db.commit()
    headers = {"Authorization": f"Bearer {token}"}
    response = client.get(f"{API}/demo/audit/simulate-tamper", headers=headers).json()
    assert response == {"simulated": True, "available": True, "entry": 23,
                        "detected": True, "original_valid": True}
    assert client.get(f"{API}/admin/audit/verify", headers=headers).json()["valid"]
