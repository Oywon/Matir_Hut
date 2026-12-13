from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from decimal import Decimal

from sqlalchemy import func, select

from app.core.config import settings
from app.core.db import SessionLocal
from app.models import MarketObservation, SaleTransaction, User
from app.radar.indicators import (
    alert_level, buyer_concentration, farmer_distress, lot_age, price_velocity, release_gap, spread_index,
)
from app.radar.prices import market_day
from app.radar.synthetic import generate, ground_truth
from app.security import create_access_token
from app.seed import seed

API = "/api/v1"
KEY = {"X-Internal-API-Key": "local-market-job-key"}
CSV_HEADER = "date,crop,district,upazila,market,level,price_low,price_high,unit,source,is_simulated"


def headers_for(role):
    with SessionLocal() as db:
        user = User(name=role, role=role, phone=f"test:{role}", password_hash="unused")
        db.add(user)
        db.commit()
        return {"Authorization": f"Bearer {create_access_token(user)}"}


def ingest(client, rows, headers=KEY):
    text = "\n".join((CSV_HEADER, *rows))
    return client.post(f"{API}/internal/ingest/run", headers=headers,
                       files={"file": ("prices.csv", text.encode(), "text/csv")})


def test_indicator_boundaries_and_missing_evidence():
    today = market_day()
    age = lot_age(today - timedelta(days=35), today, 30, "storage", 15)
    assert (age.value, age.threshold, age.fired) == (35, 45, False)
    assert not lot_age(today, today, None, None, 15).evaluated
    assert spread_index(Decimal(20), Decimal(30), Decimal("0.5")).fired is False
    assert buyer_concentration([Decimal(1)] * 4, Decimal("0.2")).value == Decimal("0.25")
    assert not buyer_concentration([], Decimal("0.4")).evaluated
    assert price_velocity(Decimal(5), Decimal(10), Decimal("0.2")).value == Decimal("-0.5")
    assert not price_velocity(Decimal(5), None, Decimal("0.2")).evaluated
    release = release_gap(today - timedelta(days=10), today - timedelta(days=3), today, Decimal(0), 6)
    distress = farmer_distress(Decimal(10), Decimal(20))
    assert release.value == 7 and release.fired and distress.fired
    assert alert_level([]) == "green"
    assert alert_level([release]) == "yellow"
    assert alert_level([release, distress]) == "orange"


def test_atomic_ingest_normalizes_bengali_units_and_separates_data(client, monkeypatch):
    monkeypatch.setattr(settings, "internal_api_key", KEY["X-Internal-API-Key"])
    day = market_day()
    bengali_day = day.isoformat().translate(str.maketrans("0123456789", "০১২৩৪৫৬৭৮৯"))
    simulated = f"{bengali_day},onion,Pabna,Pabna Sadar,Demo stall,farm_gate,৭৪৬.৪৮,১১১৯.৭২,maund,Simulated test,true"
    public = f"{day},onion,Pabna,Pabna Sadar,Test stall,farm_gate,৬০০০০,৮০০০০,tonne,Public fixture,false"
    another = f"{day},onion,Pabna,Pabna Sadar,Test stall,retail,80,90,kg,Public fixture,false"
    assert ingest(client, [simulated], headers={}).status_code == 401
    assert ingest(client, [simulated, another.replace(",kg,", ",invalid,")]).status_code == 422
    with SessionLocal() as db:
        assert db.scalar(select(func.count(MarketObservation.id))) == 0
    # Concurrent identical retries commit one logical batch.
    with ThreadPoolExecutor(max_workers=2) as pool:
        requests = [pool.submit(ingest, client, [simulated, public]) for _ in range(2)]
        responses = [request.result() for request in requests]
    assert [item.status_code for item in responses] == [200, 200]
    assert sorted(item.json()["inserted"] for item in responses) == [0, 2]
    assert ingest(client, [another, public.replace("৮০০০০", "৯০০০০")]).status_code == 422
    query = {"district": "Pabna", "start": str(day), "end": str(day)}
    for label, bounds in ((True, ("20.00", "30.00")), (False, ("60.00", "80.00"))):
        response = client.get(f"{API}/prices/series", params={**query, "simulated": label})
        result = response.json()
        assert result["simulated"] == label and len(result["series"]) == 1
        point = result["series"][0]
        assert (point["price_low"], point["price_high"]) == bounds
        assert "market" not in point

    admin = headers_for("admin")
    cost = client.put(f"{API}/admin/prices/cost-input", headers=admin, json={
        "crop": "onion", "district": "Pabna", "upazila": "Pabna Sadar", "cost_per_kg": "40",
        "margin_rate": "0.10", "range_rate": "0.05", "source_label": "Simulated test", "simulated": True,
    })
    assert cost.status_code == 200
    args = {"upazila": "Pabna Sadar", "date": str(day)}
    fair = client.get(f"{API}/prices/fair", params=args).json()
    assert (fair["midpoint"], fair["minimum"], fair["maximum"]) == ("36.40", "34.58", "38.22")
    assert fair["inputs"]["local_market_median"]["sources"] == ["Simulated test"]
    assert fair["inputs"]["cost_weight"]["version"] == 0
    legacy = client.get(f"{API}/prices/fair-range", params={"upazila": "Pabna Sadar"}).json()
    assert legacy == fair
    change = client.put(f"{API}/admin/config", headers=admin, json={
        "key": "fair_price_cost_weight", "value": "0.5", "source_label": "Test version",
    })
    assert change.status_code == 200
    assert client.get(f"{API}/prices/fair", params=args).json()["midpoint"] == "34.50"
    fallback = client.get(f"{API}/prices/fair", params={**args, "date": str(day - timedelta(days=1))}).json()
    assert fallback["midpoint"] == "44.00"
    assert fallback["inputs"]["local_market_median"]["value"] is None
    assert "cost and margin only" in fallback["uncertainty_note"]


def test_demo_seed_and_radar_moderation_flow(client, monkeypatch):
    monkeypatch.setattr(settings, "demo_mode", True)
    monkeypatch.setattr(settings, "internal_api_key", KEY["X-Internal-API-Key"])
    assert generate(market_day()) == generate(market_day())
    seed()
    seed()
    with SessionLocal() as db:
        assert db.scalar(select(func.count(SaleTransaction.id)).where(SaleTransaction.source == "simulated")) > 2000
    admin = headers_for("moderator")
    authority = headers_for("authority")
    options = client.get(f"{API}/buyers", headers=admin).json()
    assert [option["name"] for option in options] == ["Buyer Demo"]
    queue = client.get(f"{API}/alerts?simulated=true", headers=admin)
    assert queue.status_code == 200, queue.text
    alerts = queue.json()["alerts"]
    points, fixtures = generate(market_day())
    assert len({point.district for point in points}) == 64 and all(point.simulated for point in points)
    strict_alerts = {item["lot_id"]: item for item in alerts if item.get("priority")}
    for item in ground_truth(fixtures):
        alert = strict_alerts.get(item["lot_id"])
        if item["label"] in {"normal", "honest_long_holder"}:
            assert alert is None
        else:
            expected = "high" if item["label"] == "planted_hoarding" else "normal"
            assert alert is not None and alert["priority"] == expected, item
            assert sum(rule["fired"] for rule in alert["indicators"]) == (3 if expected == "high" else 2)
            assert alert["holding_lens"]["available"]
    assert all(item["simulated"] and item["level"] != "red" for item in alerts)
    assert all(rule in {
        (item["district"], indicator["name"])
        for item in alerts for indicator in item["indicators"] if indicator["fired"]
    } for rule in (("Faridpur", "lot_age"), ("Pabna", "spread_index"), ("Rajbari", "release_gap")))
    with ThreadPoolExecutor(max_workers=2) as pool:
        jobs = [pool.submit(client.post, f"{API}/internal/radar/run", headers=KEY) for _ in range(2)]
        assert [job.result().json()["created"] for job in jobs] == [0, 0]

    lot_alert = next(item for item in alerts if item["district"] == "Faridpur" and any(
        rule["name"] == "lot_age" and rule["fired"] for rule in item["indicators"]
    ))
    alert_id = lot_alert["id"]
    url = f"{API}/alerts/{alert_id}"
    assert client.get(f"{url}/evidence", headers=authority).status_code == 403
    assert client.get(f"{url}/evidence", headers=admin).json()["chain_valid"]
    assert client.post(f"{url}/decision", headers=admin, json={
        "decision": "escalate", "note": "The buyer is GUILTY",
    }).status_code == 422
    red = client.post(f"{url}/decision", headers=admin, json={
        "decision": "escalate", "note": "Request a follow-up review of the dates",
    })
    assert red.status_code == 200, red.text
    assert red.json()["level"] == "red"
    assert client.post(f"{API}/internal/radar/run", headers=KEY).json()["updated"] == 0
    evidence = client.get(f"{url}/evidence", headers=admin).json()
    assert [entry["event"] for entry in evidence["history"]] == ["radar_detected", "radar_decided"]
    assert evidence["chain_valid"]
    compatibility = client.get(f"{API}/moderation/radar", headers=admin).json()
    assert any(flag.get("alert_id") == alert_id and flag["level"] == "red" for flag in compatibility["flags"])
    assert all("entity_id" not in item for item in client.get(f"{API}/moderation/radar", headers=authority).json()["flags"])

    transaction_id = lot_alert["transaction_id"]
    opened = client.post(f"{API}/moderation/cases", headers=admin, json={
        "transaction_id": transaction_id, "source": "radar", "title": "Stock review",
        "summary": "Verify stock dates and movement records.",
    })
    assert opened.status_code == 201
    case = opened.json()
    package = client.get(f"{API}/moderation/cases/{case['id']}/evidence-package", headers=admin).json()
    assert package["radar"]["id"] == alert_id and package["audit"]["radar_chain_valid"]
    outcome = client.post(f"{API}/moderation/cases/{case['id']}/decision", headers=admin, json={
        "decision": "upheld", "reason": "Forwarded for verification of the stock dates.",
    })
    assert outcome.status_code == 200
    with SessionLocal() as db:
        sale = db.get(SaleTransaction, transaction_id)
        buyer = {"Authorization": f"Bearer {create_access_token(db.get(User, sale.buyer_id))}"}
    appeal = client.post(f"{url}/appeal", headers=buyer, json={"reason": "Please review the corrected storage dates."})
    assert appeal.status_code == 201, appeal.text
    assert appeal.json()["case_id"] == case["id"]
    assert not client.get(f"{API}/public/summary?district=Faridpur").json()["groups"]
    assert client.get(f"{API}/public/summary?district=Faridpur&simulated=true").json()["groups"]
    published = client.get(f"{API}/public/indicators?district=Pabna&upazila=Pabna+Sadar&simulated=true").json()
    assert published["simulated"] and published["level"] in {"yellow", "orange"}
    assert "buyer_concentration" not in {item["name"] for item in published["indicators"]}
