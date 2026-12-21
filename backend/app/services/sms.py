"""Transactional verification and recovery via SMS or email."""

import hashlib
import hmac
import json
import os
import re

import httpx

from app.core.config import settings


class SmsDeliveryUnavailable(RuntimeError):
    pass


def provider(channel):
    name = os.getenv(channel + "_PROVIDER", "").lower().strip()
    if name in {"", "mock", "webhook"}:
        return "webhook"
    if channel == "SMS" and name == "twilio":
        return name
    if channel == "EMAIL" and name == "resend":
        return name
    raise SmsDeliveryUnavailable("Invalid provider")


def validate_channel(channel):
    name = provider(channel)
    if name == "twilio":
        ok = (
            re.fullmatch("AC[a-fA-F0-9]{32}", os.getenv("TWILIO_ACCOUNT_SID", ""))
            and os.getenv("TWILIO_AUTH_TOKEN")
            and os.getenv("SMS_SENDER_ID")
        )
    elif name == "resend":
        ok = os.getenv("RESEND_API_KEY") and "@" in os.getenv("EMAIL_FROM", "")
    else:
        ok = (
            os.getenv(channel + "_WEBHOOK_URL", "").startswith("https://")
            and len(os.getenv(channel + "_WEBHOOK_SECRET", "")) >= 32
        )
    if not ok:
        raise SmsDeliveryUnavailable("Missing delivery settings")


def direct(channel, phone, code, request_id, purpose):
    validate_channel(channel)
    action = "পাসওয়ার্ড পরিবর্তন" if purpose == "password_reset" else "অ্যাকাউন্ট যাচাই"
    subject = settings.brand_name_bn + " · " + action
    message = f"{subject} কোড {code}। মেয়াদ ৫ মিনিট। কাউকে কোডটি দেবেন না।"
    try:
        if channel == "SMS":
            sid = os.environ["TWILIO_ACCOUNT_SID"]
            result = httpx.post(
                f"https://api.twilio.com/2010-04-01/Accounts/{sid}/Messages.json",
                auth=(sid, os.environ["TWILIO_AUTH_TOKEN"]),
                data={"From": os.environ["SMS_SENDER_ID"], "To": phone, "Body": message},
                timeout=8,
            )
        else:
            result = httpx.post(
                "https://api.resend.com/emails",
                headers={
                    "Authorization": "Bearer " + os.environ["RESEND_API_KEY"],
                    "Idempotency-Key": request_id,
                },
                json={"from": os.environ["EMAIL_FROM"], "to": [phone], "subject": subject, "text": message},
                timeout=8,
            )
        result.raise_for_status()
        body = result.json()
        if not body.get("sid" if channel == "SMS" else "id") or body.get("status") in {
            "failed",
            "undelivered",
        }:
            raise SmsDeliveryUnavailable("Delivery rejected")
    except (httpx.HTTPError, ValueError, AttributeError):
        raise SmsDeliveryUnavailable("Delivery not confirmed") from None


def deliver_sms_code(*, phone: str, code: str, request_id: str, purpose: str) -> None:
    channel = "EMAIL" if "@" in phone else "SMS"
    if provider(channel) != "webhook":
        return direct(channel, phone, code, request_id, purpose)
    url = os.getenv(channel + "_WEBHOOK_URL", "").strip()
    secret = os.getenv(channel + "_WEBHOOK_SECRET", "")
    if not url or not secret:
        raise SmsDeliveryUnavailable("SMS webhook is not configured")
    if settings.app_env in {"staging", "production"} and not url.lower().startswith("https://"):
        raise SmsDeliveryUnavailable("Production SMS webhooks require HTTPS")
    if settings.app_env in {"staging", "production"} and len(secret) < 32:
        raise SmsDeliveryUnavailable("Production SMS webhook secrets must be at least 32 characters")

    body = json.dumps(
        {
            "request_id": request_id,
            "purpose": purpose,
            ("email" if channel == "EMAIL" else "phone"): phone,
            "code": code,
        },
        separators=(",", ":"),
        ensure_ascii=False,
    ).encode("utf-8")
    signature = hmac.new(secret.encode("utf-8"), body, hashlib.sha256).hexdigest()
    try:
        response = httpx.post(
            url,
            content=body,
            headers={
                "Content-Type": "application/json",
                "X-SwachchhoHat-Signature": signature,
                "Idempotency-Key": request_id,
            },
            timeout=8.0,
        )
        response.raise_for_status()
    except httpx.HTTPError:
        raise SmsDeliveryUnavailable("SMS webhook delivery failed") from None


def deliver_password_reset_code(*, phone: str, code: str, request_id: str) -> None:
    deliver_sms_code(phone=phone, code=code, request_id=request_id, purpose="password_reset")


def deliver_phone_verification_code(*, phone: str, code: str, request_id: str) -> None:
    deliver_sms_code(phone=phone, code=code, request_id=request_id, purpose="phone_verification")
