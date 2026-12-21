from datetime import date, timedelta
from app.core.config import settings


def test_account_dashboard_notification_lot_and_resale(client, monkeypatch):
    def account(name, phone, role):
        response = client.post("/api/v1/auth/register", json={
            "name": name, "phone": phone, "password": "Test-only-password-42", "role": role,
        })
        assert response.status_code == 201
        body = response.json()
        return body["user"]["id"], {"Authorization": "Bearer " + body["access_token"]}

    def view(headers):
        response = client.get("/api/v1/dashboard", headers=headers)
        assert response.status_code == 200
        return response.json()

    _, farmer = account("First grower", "+8801712340010", "farmer")
    _, second = account("Other grower", "+8801712340011", "farmer")
    buyer_id, buyer = account("Trader", "+8801712340012", "buyer")
    _, other = account("Second trader", "+8801712340013", "buyer")
    today = date.today().isoformat()
    assert client.get("/api/v1/dashboard").status_code == 401
    assert client.post("/api/v1/dashboard/purchases", headers=farmer, json={
        "item": "Seeds", "seller": "Store", "amount": "350", "day": today,
    }).status_code == 201
    assert view(farmer)["purchases"][0]["seller"] == "Store"
    assert view(second)["purchases"] == []
    payload = {"buyer_id": buyer_id, "price_per_kg": "42", "quantity_kg": "12.500",
               "cost_per_kg": "25.50", "district": "Faridpur", "upazila": "Sadar", "sale_date": today}
    resp = client.post("/api/v1/transactions", headers=farmer, json=payload)
    assert resp.status_code == 201
    sale = resp.json()["id"]
    assert view(farmer)["trades"][0]["cost"] == "25.50"
    assert view(buyer)["trades"][0]["cost"] is None
    assert view(buyer)["trades"][0]["lot"] is None
    assert view(buyer)["notices"][0]["trade"] == sale
    assert not view(buyer)["notices"][0]["read"]
    assert view(other)["notices"] == [] and view(other)["trades"] == []
    cost = f"/api/v1/dashboard/sales/{sale}/cost"
    assert client.put(cost, headers=second, json={"cost": 30}).status_code == 404
    assert client.put(cost, headers=farmer, json={"cost": 30}).status_code == 200
    action = f"/api/v1/transactions/{sale}/confirm"
    assert client.post(action, headers=other, json={"confirm": True}).status_code == 403
    assert client.post(action, headers=buyer, json={"confirm": True}).status_code == 200
    assert client.post(action, headers=buyer, json={"confirm": True}).status_code == 409
    assert view(buyer)["notices"][0]["read"]
    assert view(farmer)["notices"][0]["trade"] == sale
    lot = view(buyer)["trades"][0]["lot"]
    assert lot and view(farmer)["trades"][0]["lot"] == lot
    path = f"/api/v1/inventory/lots/{lot}"
    assert client.post(path + "/declaration", headers=buyer, json={
        "purpose": "resale", "storage_location": "Test shop",
        "expected_release_date": (date.today() + timedelta(days=1)).isoformat(),
    }).status_code == 200
    assert client.post(path + "/movements", headers=buyer, json={
        "movement_type": "release", "quantity_kg": "2.5", "resale_per_kg": "46.25",
    }).status_code == 200
    assert view(buyer)["movements"][0]["rate"] == "46.25"
    assert view(buyer)["trades"][0]["remaining"] == "10.000"
    assert view(farmer)["movements"] == view(other)["movements"] == []


def test_mobile_login_id_does_not_assert_phone_ownership(client, monkeypatch):
    monkeypatch.setattr(settings, "app_env", "production")
    monkeypatch.setattr(settings, "phone_as_login_id", True)
    login = {"phone": "+8801712345555", "password": "SecureTestOnly123"}
    assert client.post("/api/v1/auth/register", json={
        **login, "password": "1234567890", "role": "buyer", "name": "Merchant",
    }).status_code == 422
    response = client.post("/api/v1/auth/register", json={**login, "role": "buyer", "name": "Merchant"})
    assert response.status_code == 201
    assert not response.json()["user"]["phone_verified"]
    assert client.post("/api/v1/auth/login", json=login).status_code == 200
    assert client.post("/api/v1/auth/login", json={**login, "password": "12345"}).status_code == 401
    assert client.post("/api/v1/auth/refresh", json={"refresh_token": response.json()["refresh_token"]}).status_code == 200
