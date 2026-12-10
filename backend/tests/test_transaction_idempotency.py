from datetime import date


def _register(client, name: str, phone: str, role: str) -> dict:
    response = client.post("/api/v1/auth/register", json={
        "name": name, "phone": phone, "password": "Idempotency!123", "role": role,
    })
    assert response.status_code == 201, response.text
    return response.json()


def test_idempotency_key_returns_original_sale_and_rejects_changed_payload(client):
    farmer = _register(client, "Retry farmer", "+8801700000991", "farmer")
    buyer = _register(client, "Retry buyer", "+8801700000992", "buyer")
    path = "/api/v1/transactions"
    headers = {
        "Authorization": f"Bearer {farmer['access_token']}",
        "Idempotency-Key": "sale-retry-key-0001",
    }
    payload = {
        "buyer_id": buyer["user"]["id"], "quantity_kg": "5", "price_per_kg": "40",
        "district": "Faridpur", "upazila": "Sadar", "sale_date": date.today().isoformat(),
    }
    first = client.post(path, headers=headers, json=payload)
    replay = client.post(path, headers=headers, json=payload)
    assert first.status_code == replay.status_code == 201
    assert first.json()["id"] == replay.json()["id"]

    changed = client.post(path, headers=headers, json={**payload, "quantity_kg": "6"})
    assert changed.status_code == 409
    transactions = client.get(path, headers=headers)
    assert len(transactions.json()) == 1
