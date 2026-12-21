import pytest
from datetime import date


pytestmark = pytest.mark.usefixtures("preapproved_buyers")


def _register(client, name: str, phone: str, role: str) -> dict:
    response = client.post("/api/v1/auth/register", json={
        "name": name, "phone": phone, "password": "HistoryTest!123", "role": role,
    })
    assert response.status_code == 201, response.text
    return response.json()


def test_transaction_history_is_visible_only_to_participants(client):
    farmer = _register(client, "History farmer", "+8801700000941", "farmer")
    buyer = _register(client, "History buyer", "+8801700000942", "buyer")
    other_buyer = _register(client, "Other buyer", "+8801700000943", "buyer")
    sale = client.post("/api/v1/transactions", headers={
        "Authorization": f"Bearer {farmer['access_token']}",
    }, json={
        "buyer_id": buyer["user"]["id"], "quantity_kg": "10", "price_per_kg": "44",
        "district": "Faridpur", "upazila": "Sadar", "sale_date": date.today().isoformat(),
    })
    assert sale.status_code == 201
    path = f"/api/v1/transactions/{sale.json()['id']}/history"

    farmer_history = client.get(path, headers={
        "Authorization": f"Bearer {farmer['access_token']}",
    })
    buyer_history = client.get(path, headers={
        "Authorization": f"Bearer {buyer['access_token']}",
    })
    other_history = client.get(path, headers={
        "Authorization": f"Bearer {other_buyer['access_token']}",
    })
    assert farmer_history.status_code == 200
    assert buyer_history.status_code == 200
    assert farmer_history.json()["chain_valid"] is True
    assert buyer_history.json()["chain_valid"] is True
    assert other_history.status_code == 403
