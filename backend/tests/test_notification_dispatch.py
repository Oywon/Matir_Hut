import hashlib
import hmac
import json

from app.core.db import SessionLocal
from app.models import Notification, User
from app.security import hash_password
from app.services.notifications import dispatch_pending_notifications


class _Response:
    def raise_for_status(self):
        return None


class _FakeClient:
    captured = []

    def __init__(self, *, timeout):
        assert timeout == 10.0

    def __enter__(self):
        return self

    def __exit__(self, *_args):
        return None

    def post(self, url, *, content, headers):
        self.captured.append((url, content, headers))
        return _Response()


def test_notification_webhook_is_signed_idempotent_and_retry_safe(client, monkeypatch):
    monkeypatch.setenv("N8N_WEBHOOK_URL", "http://localhost:5678/webhook/notifications")
    monkeypatch.setenv("N8N_WEBHOOK_SECRET", "test-webhook-secret")
    _FakeClient.captured = []
    with SessionLocal() as db:
        user = User(name="Webhook recipient", phone="+8801700000111", role="farmer",
                    password_hash=hash_password("SecureDemo!123"))
        db.add(user)
        db.flush()
        notification = Notification(user_id=user.id, title="Sale update", message="A sale needs your review.")
        db.add(notification)
        db.commit()
        notification_id = notification.id

    result = dispatch_pending_notifications(_FakeClient)
    assert result == {"disabled": False, "claimed": 1, "delivered": 1, "failed": 0}
    url, body, headers = _FakeClient.captured[0]
    assert url == "http://localhost:5678/webhook/notifications"
    digest = hmac.new(b"test-webhook-secret", body, hashlib.sha256).hexdigest()
    assert headers["X-SwachchhoHat-Signature"] == f"sha256={digest}"
    assert headers["Idempotency-Key"] == notification_id
    assert json.loads(body)["message"] == "A sale needs your review."

    second_run = dispatch_pending_notifications(_FakeClient)
    assert second_run["claimed"] == 0
    assert len(_FakeClient.captured) == 1
    with SessionLocal() as db:
        delivered = db.get(Notification, notification_id)
        assert delivered.webhook_attempts == 1
        assert delivered.webhook_delivered_at is not None


def test_notification_dispatch_is_disabled_without_webhook_configuration(client, monkeypatch):
    monkeypatch.setenv("N8N_WEBHOOK_URL", "")
    monkeypatch.setenv("N8N_WEBHOOK_SECRET", "")
    assert dispatch_pending_notifications() == {
        "disabled": True, "claimed": 0, "delivered": 0, "failed": 0,
    }


def test_notification_read_state_is_private_to_recipient(client):
    with SessionLocal() as db:
        recipient = User(name="Recipient", phone="+8801700000112", role="farmer",
                         password_hash=hash_password("SecureDemo!123"))
        other = User(name="Other", phone="+8801700000113", role="farmer",
                     password_hash=hash_password("SecureDemo!123"))
        db.add_all([recipient, other])
        db.flush()
        note = Notification(user_id=recipient.id, title="A notification", message="Private recipient message")
        db.add(note)
        db.commit()
        notification_id = note.id

    def login(phone):
        response = client.post("/api/v1/auth/login", json={"phone": phone, "password": "SecureDemo!123"})
        assert response.status_code == 200
        return {"Authorization": f"Bearer {response.json()['access_token']}"}

    recipient_headers = login("+8801700000112")
    other_headers = login("+8801700000113")
    read = client.post(f"/api/v1/notifications/{notification_id}/read", headers=recipient_headers)
    assert read.status_code == 200
    assert read.json()["read_at"] is not None
    assert client.post(f"/api/v1/notifications/{notification_id}/read", headers=other_headers).status_code == 404
