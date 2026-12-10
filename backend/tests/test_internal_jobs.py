from datetime import date, datetime, timedelta, timezone

from app.core.config import settings
from app.core.db import SessionLocal
from app.models import Notification, SaleTransaction


def _register(client, name: str, phone: str, role: str) -> dict:
    response = client.post("/api/v1/auth/register", json={
        "name": name, "phone": phone, "password": "InternalJob!123", "role": role,
    })
    assert response.status_code == 201, response.text
    return response.json()


def test_internal_unconfirmed_job_uses_constant_time_key_and_expires_due_lots(client, monkeypatch):
    farmer = _register(client, "Job farmer", "+8801700000951", "farmer")
    buyer = _register(client, "Job buyer", "+8801700000952", "buyer")
    created = client.post("/api/v1/transactions", headers={
        "Authorization": f"Bearer {farmer['access_token']}",
    }, json={
        "buyer_id": buyer["user"]["id"], "quantity_kg": "5", "price_per_kg": "40",
        "district": "Faridpur", "upazila": "Sadar", "sale_date": date.today().isoformat(),
    })
    assert created.status_code == 201, created.text
    with SessionLocal() as db:
        transaction = db.get(SaleTransaction, created.json()["id"])
        transaction.created_at = datetime.now(timezone.utc) - timedelta(hours=49)
        db.commit()

    monkeypatch.setattr(settings, "internal_api_key", "internal-test-key-with-32-characters")
    endpoint = "/api/v1/internal/jobs/unconfirmed-lots"
    assert client.post(endpoint).status_code == 401
    assert client.post(endpoint, headers={"X-Internal-API-Key": "incorrect"}).status_code == 401
    response = client.post(endpoint, headers={"X-Internal-API-Key": settings.internal_api_key})
    assert response.status_code == 200, response.text
    assert response.json() == {"expired_count": 1}
    with SessionLocal() as db:
        transaction = db.get(SaleTransaction, created.json()["id"])
        assert transaction.status == "unconfirmed"
        expiry_notifications = db.query(Notification).filter(
            Notification.user_id.in_((farmer["user"]["id"], buyer["user"]["id"])),
            Notification.title.in_(("Transaction unconfirmed", "Transaction response overdue")),
        ).count()
        assert expiry_notifications == 2


def test_internal_unconfirmed_job_fails_closed_when_key_is_missing(client, monkeypatch):
    monkeypatch.setattr(settings, "internal_api_key", "")
    response = client.post("/api/v1/internal/jobs/unconfirmed-lots")
    assert response.status_code == 503
