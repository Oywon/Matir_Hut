"""Signed SMS webhook adapter used for account recovery OTP delivery."""

import hashlib
import hmac
import json
import os

import httpx

from app.core.config import settings


class SmsDeliveryUnavailable(RuntimeError):
    pass


def deliver_sms_code(*, phone: str, code: str, request_id: str, purpose: str) -> None:
    channel = "EMAIL" if "@" in phone else "SMS"
    url = os.getenv(channel + "_WEBHOOK_URL", "").strip()
    secret = os.getenv(channel + "_WEBHOOK_SECRET", "")
    if not url or not secret:
        raise SmsDeliveryUnavailable("SMS webhook is not configured")
    if settings.app_env in {"staging", "production"} and not url.lower().startswith("https://"):
        raise SmsDeliveryUnavailable("Production SMS webhooks require HTTPS")
    if settings.app_env in {"staging", "production"} and len(secret) < 32:
        raise SmsDeliveryUnavailable("Production SMS webhook secrets must be at least 32 characters")

    body = json.dumps({
        "request_id": request_id,
        "purpose": purpose,
        ("email" if channel == "EMAIL" else "phone"): phone,
        "code": code,
    }, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
    signature = hmac.new(secret.encode("utf-8"), body, hashlib.sha256).hexdigest()
    try:
        response = httpx.post(url, content=body, headers={
            "Content-Type": "application/json",
            "X-SwachchhoHat-Signature": signature,
            "Idempotency-Key": request_id,
        }, timeout=8.0)
        response.raise_for_status()
    except httpx.HTTPError:
        raise SmsDeliveryUnavailable("SMS webhook delivery failed") from None


def deliver_password_reset_code(*, phone: str, code: str, request_id: str) -> None:
    deliver_sms_code(phone=phone, code=code, request_id=request_id, purpose="password_reset")


def deliver_phone_verification_code(*, phone: str, code: str, request_id: str) -> None:
    deliver_sms_code(phone=phone, code=code, request_id=request_id, purpose="phone_verification")
