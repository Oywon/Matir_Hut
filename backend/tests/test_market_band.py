"""Tests for the farmer-facing market band.

These tests assert observable behaviour: what a farmer is shown, and what a
single farmer can and cannot do to the published figures.
"""

from datetime import datetime, timedelta, timezone
from decimal import Decimal

from app.core.db import SessionLocal
from app.models import ProductionCost, SaleTransaction


def _register(client, name, phone, role):
    response = client.post("/api/v1/auth/register", json={
        "name": name, "phone": phone, "password": "[REDACTED]", "role": role,
    })
    assert response.status_code == 201, response.text
    return response.json()


def _auth(account):
    return {"Authorization": f"Bearer {account['access_token']}"}


def _seed_cost(client, upazila="Sadar", cost="40"):
    with SessionLocal() as db:
        db.add(ProductionCost(crop="onion", district="Faridpur", upazila=upazila,
                              cost_per_kg=Decimal(cost), margin_rate=Decimal("0.10"),
                              range_rate=Decimal("0.05"), source_label="Synthetic test fixture",
                              simulated=True))
        db.commit()


def _seed_confirmed_sales(client, farmers, buyer, prices, *, district="Faridpur",
                          upazila="Sadar", created_at=None, quantity="10"):
    """Insert confirmed sales directly so the test controls timing precisely."""
    base = created_at or datetime.now(timezone.utc)
    with SessionLocal() as db:
        for index, (farmer, price) in enumerate(zip(farmers, prices)):
            db.add(SaleTransaction(
                farmer_id=farmer["user"]["id"], buyer_id=buyer["user"]["id"], crop="onion",
                quantity_kg=Decimal(quantity), price_per_kg=Decimal(price),
                district=district, upazila=upazila,
                sale_date=base.date(), status="confirmed",
                created_at=base + timedelta(minutes=index),
            ))
        db.commit()


def test_fair_range_reports_cost_floor_and_market_band_side_by_side(client):
    _seed_cost(client)
    buyer = _register(client, "Buyer", "+8801700000551", "buyer")
    farmers = [
        _register(client, f"Farmer {index}", f"+88017000005{index + 2}", "farmer")
        for index in range(5)
    ]
    _seed_confirmed_sales(client, farmers, buyer, ["42", "45", "48", "50", "55"])

    response = client.get("/api/v1/prices/fair-range?district=Faridpur&upazila=Sadar&crop=onion")
    assert response.status_code == 200
    body = response.json()

    # The cost floor is the configured cost-plus-margin basis: 40 * 1.10 = 44.
    assert body["cost_floor"] == "44.00"
    # The settled market band sits beside it, from real confirmed trades.
    # The floor rounds down (42 -> 40) and the ceiling rounds up (55 -> 55).
    assert body["market_band"]["suppressed"] is False
    assert body["market_band"]["minimum"] == "40"
    assert body["market_band"]["maximum"] == "55"
    assert body["market_band"]["average_price_per_kg"] == "50"
    assert body["market_band"]["farmer_count_band"] == "5-9"
    assert body["market_band"]["privacy_threshold"] == 5


def test_market_band_is_suppressed_below_the_privacy_threshold(client):
    _seed_cost(client)
    buyer = _register(client, "Buyer", "+8801700000601", "buyer")
    farmers = [
        _register(client, f"Few farmer {index}", f"+88017000006{index + 2}", "farmer")
        for index in range(4)
    ]
    _seed_confirmed_sales(client, farmers, buyer, ["42", "45", "48", "50"])

    body = client.get("/api/v1/prices/fair-range?district=Faridpur&upazila=Sadar&crop=onion").json()
    band = body["market_band"]
    assert band["suppressed"] is True
    assert band["minimum"] is None
    assert band["maximum"] is None
    assert band["farmer_count_band"] is None
    assert band["sufficient_history"] is False
    # The cost floor is unaffected by market data availability.
    assert body["cost_floor"] == "44.00"


def test_market_band_becomes_visible_at_exactly_five_farmers(client):
    _seed_cost(client)
    buyer = _register(client, "Buyer", "+8801700000651", "buyer")
    farmers = [
        _register(client, f"Exact farmer {index}", f"+88017000006{index + 2}", "farmer")
        for index in range(5)
    ]
    _seed_confirmed_sales(client, farmers, buyer, ["42", "45", "48", "50", "55"])

    band = client.get(
        "/api/v1/prices/fair-range?district=Faridpur&upazila=Sadar&crop=onion"
    ).json()["market_band"]
    assert band["suppressed"] is False
    assert band["farmer_count_band"] == "5-9"


def test_one_farmer_cannot_shift_the_published_market_band(client):
    """A farmer submitting many sales must not move the published figures."""
    _seed_cost(client)
    buyer = _register(client, "Buyer", "+8801700000701", "buyer")
    farmers = [
        _register(client, f"Stable farmer {index}", f"+88017000007{index + 2}", "farmer")
        for index in range(5)
    ]
    _seed_confirmed_sales(client, farmers, buyer, ["42", "45", "48", "50", "55"])

    path = "/api/v1/prices/fair-range?district=Faridpur&upazila=Sadar&crop=onion"
    baseline = client.get(path).json()["market_band"]
    assert baseline["minimum"] == "40"
    assert baseline["maximum"] == "55"

    # One farmer floods the market with high-priced sales.
    _seed_confirmed_sales(
        client, [farmers[0]], buyer, ["999"] * 20,
        created_at=datetime.now(timezone.utc) + timedelta(hours=1), quantity="5000",
    )

    after = client.get(path).json()["market_band"]
    assert after == baseline


def test_market_band_ignores_sales_older_than_the_window(client):
    """A fair price is a current price; stale trades must not set the band."""
    _seed_cost(client)
    buyer = _register(client, "Buyer", "+8801700000751", "buyer")
    farmers = [
        _register(client, f"Stale farmer {index}", f"+88017000007{index + 2}", "farmer")
        for index in range(5)
    ]
    stale = datetime.now(timezone.utc) - timedelta(days=90)
    _seed_confirmed_sales(client, farmers, buyer, ["42", "45", "48", "50", "55"], created_at=stale)

    band = client.get(
        "/api/v1/prices/fair-range?district=Faridpur&upazila=Sadar&crop=onion"
    ).json()["market_band"]
    assert band["suppressed"] is True
    assert band["window_days"] == 30


def test_market_band_only_counts_confirmed_sales(client):
    """Pending and disputed sales are not settled prices and must not count."""
    _seed_cost(client)
    buyer = _register(client, "Buyer", "+8801700000801", "buyer")
    farmers = [
        _register(client, f"Pending farmer {index}", f"+88017000008{index + 2}", "farmer")
        for index in range(5)
    ]
    with SessionLocal() as db:
        base = datetime.now(timezone.utc)
        for index, farmer in enumerate(farmers):
            db.add(SaleTransaction(
                farmer_id=farmer["user"]["id"], buyer_id=buyer["user"]["id"], crop="onion",
                quantity_kg=Decimal("10"), price_per_kg=Decimal("42"),
                district="Faridpur", upazila="Sadar", sale_date=base.date(),
                status="pending", created_at=base + timedelta(minutes=index),
            ))
        db.commit()

    band = client.get(
        "/api/v1/prices/fair-range?district=Faridpur&upazila=Sadar&crop=onion"
    ).json()["market_band"]
    assert band["suppressed"] is True


def test_market_band_is_scoped_to_the_requested_upazila(client):
    """A band for one upazila must not leak another upazila's prices."""
    _seed_cost(client, upazila="Sadar")
    buyer = _register(client, "Buyer", "+8801700000851", "buyer")
    farmers = [
        _register(client, f"Cross farmer {index}", f"+88017000008{index + 2}", "farmer")
        for index in range(5)
    ]
    _seed_confirmed_sales(client, farmers, buyer, ["42", "45", "48", "50", "55"], upazila="Boalmari")

    body = client.get("/api/v1/prices/fair-range?district=Faridpur&upazila=Sadar&crop=onion").json()
    assert body["market_band"]["suppressed"] is True


def test_market_band_ignores_other_crops(client):
    _seed_cost(client)
    buyer = _register(client, "Buyer", "+8801700000901", "buyer")
    farmers = [
        _register(client, f"Crop farmer {index}", f"+88017000009{index + 2}", "farmer")
        for index in range(5)
    ]
    with SessionLocal() as db:
        base = datetime.now(timezone.utc)
        for index, farmer in enumerate(farmers):
            db.add(SaleTransaction(
                farmer_id=farmer["user"]["id"], buyer_id=buyer["user"]["id"], crop="potato",
                quantity_kg=Decimal("10"), price_per_kg=Decimal("42"),
                district="Faridpur", upazila="Sadar", sale_date=base.date(),
                status="confirmed", created_at=base + timedelta(minutes=index),
            ))
        db.commit()

    band = client.get(
        "/api/v1/prices/fair-range?district=Faridpur&upazila=Sadar&crop=onion"
    ).json()["market_band"]
    assert band["suppressed"] is True


def test_market_band_rounds_prices_to_the_nearest_five_taka(client):
    _seed_cost(client)
    buyer = _register(client, "Buyer", "+8801700000951", "buyer")
    farmers = [
        _register(client, f"Rounding farmer {index}", f"+88017000009{index + 2}", "farmer")
        for index in range(5)
    ]
    _seed_confirmed_sales(client, farmers, buyer, ["41.40", "44.60", "47.20", "52.80", "56"])

    band = client.get(
        "/api/v1/prices/fair-range?district=Faridpur&upazila=Sadar&crop=onion"
    ).json()["market_band"]
    # Lowest settled 41.40 -> floor rounds down to 40.
    # Highest settled 56 -> ceiling rounds up to 60.
    assert band["minimum"] == "40"
    assert band["maximum"] == "60"
    # Average of 41.40, 44.60, 47.20, 52.80, 56 = 48.40 -> 50
    assert band["average_price_per_kg"] == "50"


def test_market_band_states_its_own_method_and_source(client):
    _seed_cost(client)
    buyer = _register(client, "Buyer", "+8801700001001", "buyer")
    farmers = [
        _register(client, f"Method farmer {index}", f"+88017000010{index + 2}", "farmer")
        for index in range(5)
    ]
    _seed_confirmed_sales(client, farmers, buyer, ["42", "45", "48", "50", "55"])

    band = client.get(
        "/api/v1/prices/fair-range?district=Faridpur&upazila=Sadar&crop=onion"
    ).json()["market_band"]
    assert "earliest confirmed sale per farmer" in band["method"].lower()
    assert "1000 kg" in band["method"]
    assert "not an official market survey" in band["source"].lower()


def test_market_band_edges_never_misstate_the_settled_range(client):
    """The floor rounds down and the ceiling rounds up.

    A published band must not understate the price a farmer actually settled
    for, nor overstate the minimum they could have expected.
    """
    _seed_cost(client)
    buyer = _register(client, "Buyer", "+8801700001101", "buyer")
    farmers = [
        _register(client, f"Edge farmer {index}", f"+88017000011{index + 2}", "farmer")
        for index in range(5)
    ]
    _seed_confirmed_sales(client, farmers, buyer, ["42", "45", "48", "50", "55"])

    band = client.get(
        "/api/v1/prices/fair-range?district=Faridpur&upazila=Sadar&crop=onion"
    ).json()["market_band"]
    # Lowest settled price is 42; the floor must not exceed it.
    assert band["minimum"] == "40"
    assert Decimal(band["minimum"]) <= Decimal("42")
    # Highest settled price is 55; the ceiling must not fall below it.
    assert band["maximum"] == "55"
    assert Decimal(band["maximum"]) >= Decimal("55")


def test_existing_fair_range_fields_are_unchanged(client):
    """The side-by-side fields must not alter the established contract."""
    _seed_cost(client)
    body = client.get("/api/v1/prices/fair-range?district=Faridpur&upazila=Sadar&crop=onion").json()
    assert body["crop"] == "onion"
    assert body["district"] == "Faridpur"
    assert body["upazila"] == "Sadar"
    assert body["production_cost_per_kg"] == "40.00"
    assert body["minimum"] == "41.80"
    assert body["maximum"] == "46.20"
    assert body["currency"] == "BDT"
    assert body["unit"] == "kg"
    assert body["simulated"] is True
    assert "market_observations" in body
    assert "source_label" in body
    assert "updated_at" in body
