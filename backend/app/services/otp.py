"""Atomic challenge delivery with short-lived, encrypted retry data."""

import os
from datetime import timedelta

from cryptography.fernet import InvalidToken
from sqlalchemy import select

from app.core.config import settings
from app.identity import contact, expired, keys, now, utc
from app.models import Outbox, PasswordResetChallenge, PhoneVerificationChallenge, User
from app.services.sms import SmsDeliveryUnavailable, deliver_sms_code

TOPIC = "auth.otp"


def send_or_queue(db, deliver, phone, code, request_id, purpose):
    if not settings.otp_outbox:
        deliver(phone=phone, code=code, request_id=request_id)
        return
    channel = "EMAIL" if "@" in phone else "SMS"
    if (
        not os.getenv(channel + "_WEBHOOK_URL", "").startswith("https://")
        or len(os.getenv(channel + "_WEBHOOK_SECRET", "")) < 32
    ):
        raise SmsDeliveryUnavailable("Configure a signed HTTPS delivery service")
    sealed = keys()[0].encrypt(code.encode()).decode()
    db.add(
        Outbox(
            topic=TOPIC,
            dedupe_key="otp:" + request_id,
            payload={"challenge": request_id, "purpose": purpose, "sealed": sealed},
            next_attempt_at=now(),
        )
    )


def dispatch(db):
    """Claim one due message per transaction. Replays keep their provider idempotency key."""
    at = now()
    row = db.scalar(
        select(Outbox)
        .where(
            Outbox.topic == TOPIC,
            Outbox.status.in_(("pending", "retry_wait")),
            Outbox.next_attempt_at <= at,
        )
        .order_by(Outbox.next_attempt_at)
        .limit(1)
        .with_for_update(skip_locked=True)
    )
    if not row:
        db.rollback()
        return False
    data = row.payload
    model = PasswordResetChallenge if data["purpose"] == "password_reset" else PhoneVerificationChallenge
    challenge = db.get(model, data["challenge"])
    user = db.get(User, challenge.user_id) if challenge else None
    row.attempts += 1
    row.status = "dead"
    if user and not expired(user) and not challenge.consumed_at and utc(challenge.expires_at) > at:
        try:
            code = keys()[0].decrypt(data["sealed"].encode(), ttl=300).decode()
            deliver_sms_code(phone=contact(user), code=code, request_id=challenge.id, purpose=data["purpose"])
            row.status = "sent"
            row.sent_at = at
        except InvalidToken:
            pass
        except SmsDeliveryUnavailable:
            retry = at + timedelta(seconds=5 * 2 ** min(5, row.attempts))
            if row.attempts < 5 and retry < utc(challenge.expires_at):
                row.status = "retry_wait"
                row.next_attempt_at = retry
    if row.status != "retry_wait":
        row.payload = {"purpose": data["purpose"]}
    db.commit()
    return True
