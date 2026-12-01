from datetime import date
from decimal import Decimal

from app.core.db import SessionLocal
from app.models import ProductionCost, User
from app.security import hash_password


def _register(client, name, phone, role):
    response = client.post("/api/v1/auth/register", json={
        "name": name, "phone": phone, "password": "SecureDemo!123", "role": role,
    })
    assert response.status_code == 201, response.text
    return response.json()


def _auth(account):
    return {"Authorization": f"Bearer {account['access_token']}"}


def test_public_market_summary_suppresses_small_groups(client):
    hidden = client.get("/api/v1/public/market-summary?district=Faridpur")
    assert hidden.status_code == 200
    assert hidden.json()["suppressed"] is True
    assert hidden.json()["groups"] == []

    buyer = _register(client, "Buyer", "+8801700000990", "buyer")
    for index in range(5):
        farmer = _register(client, f"Farmer {index}", f"+88017000009{index:02d}", "farmer")
        sale = client.post("/api/v1/transactions", headers=_auth(farmer), json={
            "buyer_id": buyer["user"]["id"], "quantity_kg": "10", "price_per_kg": "40",
            "district": "Faridpur", "upazila": "Sadar", "sale_date": date.today().isoformat(),
        })
        assert sale.status_code == 201, sale.text
        confirmed = client.post(f"/api/v1/transactions/{sale.json()['id']}/confirm",
                                headers=_auth(buyer), json={"confirm": True})
        assert confirmed.status_code == 200

    visible = client.get("/api/v1/public/market-summary?district=Faridpur")
    assert visible.status_code == 200
    group = visible.json()["groups"][0]
    assert group["transaction_count"] == 5
    assert group["average_price_per_kg"] == 40.0


def test_radar_requires_privileged_role_and_explains_flags(client):
    assert client.get("/api/v1/moderation/radar").status_code == 401
    farmer = _register(client, "Farmer", "+8801700000881", "farmer")
    buyer = _register(client, "Buyer", "+8801700000882", "buyer")
    with SessionLocal() as db:
        moderator_user = User(name="Moderator", phone="+8801700000883", role="moderator",
                              password_hash=hash_password("SecureDemo!123"))
        db.add(moderator_user)
        db.add(ProductionCost(crop="onion", district="Faridpur", upazila="Sadar",
                              cost_per_kg=Decimal("40"), margin_rate=Decimal("0.10"),
                              range_rate=Decimal("0.05"), source_label="Synthetic test fixture",
                              simulated=True))
        db.commit()
    login = client.post("/api/v1/auth/login", json={"phone": "+8801700000883", "password": "SecureDemo!123"})
    moderator = {"access_token": login.json()["access_token"]}
    sale = client.post("/api/v1/transactions", headers=_auth(farmer), json={
        "buyer_id": buyer["user"]["id"], "quantity_kg": "10", "price_per_kg": "100",
        "district": "Faridpur", "upazila": "Sadar", "sale_date": date.today().isoformat(),
    })
    assert sale.status_code == 201
    assert client.get("/api/v1/moderation/radar", headers=_auth(farmer)).status_code == 403
    response = client.get("/api/v1/moderation/radar", headers=_auth(moderator))
    assert response.status_code == 200
    flag = response.json()["flags"][0]
    assert flag["entity_id"] == sale.json()["id"]
    assert flag["requires_human_review"] is True
    assert response.json()["automated_decision"] is False
