import hashlib
import hmac
import json

import httpx
import pytest

from app.core.config import settings
from app.services.sms import SmsDeliveryUnavailable, deliver_phone_verification_code


def test_sms_webhook_is_signed_and_uses_idempotency_key(monkeypatch):
    monkeypatch.setattr(settings, "app_env", "production")
    monkeypatch.setenv("SMS_WEBHOOK_URL", "https://sms.example.test/dispatch")
    secret = "deployment-test-secret-that-is-long-enough-123"
    monkeypatch.setenv("SMS_WEBHOOK_SECRET", secret)
    captured = {}

    class Accepted:
        def raise_for_status(self):
            return None

    def fake_post(url, **kwargs):
        captured.update(url=url, **kwargs)
        return Accepted()

    monkeypatch.setattr("app.services.sms.httpx.post", fake_post)
    deliver_phone_verification_code(phone="+8801700000601", code="123456", request_id="req-1")
    body = captured["content"]
    assert json.loads(body) == {
        "request_id": "req-1", "purpose": "phone_verification",
        "phone": "+8801700000601", "code": "123456",
    }
    assert captured["headers"]["Idempotency-Key"] == "req-1"
    expected = hmac.new(secret.encode(), body, hashlib.sha256).hexdigest()
    assert captured["headers"]["X-SwachchhoHat-Signature"] == expected


def test_sms_webhook_rejects_http_or_short_secrets_in_production(monkeypatch):
    monkeypatch.setattr(settings, "app_env", "production")
    monkeypatch.setenv("SMS_WEBHOOK_URL", "http://sms.example.test/dispatch")
    monkeypatch.setenv("SMS_WEBHOOK_SECRET", "a" * 32)
    with pytest.raises(SmsDeliveryUnavailable):
        deliver_phone_verification_code(phone="+8801700000601", code="123456", request_id="req-2")

    monkeypatch.setenv("SMS_WEBHOOK_URL", "https://sms.example.test/dispatch")
    monkeypatch.setenv("SMS_WEBHOOK_SECRET", "short")
    with pytest.raises(SmsDeliveryUnavailable):
        deliver_phone_verification_code(phone="+8801700000601", code="123456", request_id="req-3")


def test_sms_webhook_failure_is_normalized(monkeypatch):
    monkeypatch.setattr(settings, "app_env", "development")
    monkeypatch.setenv("SMS_WEBHOOK_URL", "http://localhost:8001/sms")
    monkeypatch.setenv("SMS_WEBHOOK_SECRET", "test-secret")

    def failed_post(*_args, **_kwargs):
        raise httpx.ConnectError("sensitive provider details")

    monkeypatch.setattr("app.services.sms.httpx.post", failed_post)
    with pytest.raises(SmsDeliveryUnavailable, match="SMS webhook delivery failed"):
        deliver_phone_verification_code(phone="+8801700000601", code="123456", request_id="req-4")
