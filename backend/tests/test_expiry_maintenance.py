import pytest
from datetime import date, datetime, timedelta, timezone

from app.core.db import SessionLocal
from app.models import SaleTransaction, User
from app.security import hash_password


pytestmark = pytest.mark.usefixtures("preapproved_buyers")


def _register(client, name: str, phone: str, role: str) -> dict:
    response = client.post("/api/v1/auth/register", json={
        "name": name, "phone": phone, "password": "ExpiryTest!123", "role": role,
    })
    assert response.status_code == 201, response.text
    return response.json()


def test_admin_can_expire_overdue_transactions_without_list_traffic(client):
    farmer = _register(client, "Expiry farmer", "+8801700000921", "farmer")
    buyer = _register(client, "Expiry buyer", "+8801700000922", "buyer")
    sale = client.post("/api/v1/transactions", headers={
        "Authorization": f"Bearer {farmer['access_token']}",
    }, json={
        "buyer_id": buyer["user"]["id"], "quantity_kg": "5", "price_per_kg": "40",
        "district": "Faridpur", "upazila": "Sadar", "sale_date": date.today().isoformat(),
    })
    assert sale.status_code == 201
    with SessionLocal() as db:
        transaction = db.get(SaleTransaction, sale.json()["id"])
        transaction.created_at = datetime.now(timezone.utc) - timedelta(hours=49)
        admin = User(name="Expiry admin", phone="+8801700000923", role="admin",
                     password_hash=hash_password("ExpiryTest!123"))
        db.add(admin)
        db.commit()

    denied = client.post("/api/v1/maintenance/transactions/expire-pending", headers={
        "Authorization": f"Bearer {buyer['access_token']}",
    })
    assert denied.status_code == 403
    login = client.post("/api/v1/auth/login", json={
        "phone": "+8801700000923", "password": "ExpiryTest!123",
    })
    response = client.post("/api/v1/maintenance/transactions/expire-pending", headers={
        "Authorization": f"Bearer {login.json()['access_token']}",
    })
    assert response.status_code == 200
    assert response.json() == {"expired_count": 1}

    with SessionLocal() as db:
        transaction = db.get(SaleTransaction, sale.json()["id"])
        assert transaction.status == "unconfirmed"
