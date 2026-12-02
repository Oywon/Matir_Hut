import hashlib
import hmac
import json
import os
from datetime import datetime, timedelta, timezone
from urllib.parse import urlsplit

import httpx
from sqlalchemy import or_, select, update

from app.core.config import settings
from app.core.db import SessionLocal
from app.models import Notification


MAX_ATTEMPTS = 8
RETRY_DELAY = timedelta(minutes=1)
MAX_BATCH_SIZE = 100


def dispatch_pending_notifications(client_factory=httpx.Client) -> dict[str, int | bool]:
    """Deliver queued inbox notifications to an optional signed n8n webhook."""
    webhook_url = os.getenv("N8N_WEBHOOK_URL", "").strip()
    if not webhook_url:
        return {"disabled": True, "claimed": 0, "delivered": 0, "failed": 0}
    secret = os.getenv("N8N_WEBHOOK_SECRET", "")
    if not secret:
        raise RuntimeError("N8N_WEBHOOK_SECRET is required when N8N_WEBHOOK_URL is configured")
    parsed = urlsplit(webhook_url)
    if parsed.scheme not in {"http", "https"} or not parsed.hostname:
        raise RuntimeError("N8N_WEBHOOK_URL must be a valid HTTP(S) URL")
    if settings.app_env == "production" and parsed.scheme != "https":
        raise RuntimeError("N8N_WEBHOOK_URL must use HTTPS in production")

    now = datetime.now(timezone.utc)
    retry_before = now - RETRY_DELAY
    with SessionLocal() as db:
        candidates = db.scalars(
            select(Notification)
            .where(
                Notification.webhook_delivered_at.is_(None),
                Notification.webhook_attempts < MAX_ATTEMPTS,
                or_(Notification.webhook_last_attempt_at.is_(None),
                    Notification.webhook_last_attempt_at <= retry_before),
            )
            .order_by(Notification.created_at, Notification.id)
            .limit(MAX_BATCH_SIZE)
        ).all()
        claimed: list[Notification] = []
        for notification in candidates:
            result = db.execute(
                update(Notification)
                .where(
                    Notification.id == notification.id,
                    Notification.webhook_delivered_at.is_(None),
                    Notification.webhook_attempts < MAX_ATTEMPTS,
                    or_(Notification.webhook_last_attempt_at.is_(None),
                        Notification.webhook_last_attempt_at <= retry_before),
                )
                .values(
                    webhook_attempts=Notification.webhook_attempts + 1,
                    webhook_last_attempt_at=now,
                )
            )
            if result.rowcount == 1:
                claimed.append(notification)
        db.commit()

    delivered = 0
    failed = 0
    with client_factory(timeout=10.0) as client:
        for notification in claimed:
            payload = {
                "event": "notification.created",
                "id": notification.id,
                "user_id": notification.user_id,
                "title": notification.title,
                "message": notification.message,
                "created_at": notification.created_at.isoformat(),
            }
            body = json.dumps(payload, sort_keys=True, separators=(",", ":")).encode("utf-8")
            signature = hmac.new(secret.encode("utf-8"), body, hashlib.sha256).hexdigest()
            error: str | None = None
            try:
                response = client.post(
                    webhook_url,
                    content=body,
                    headers={
                        "Content-Type": "application/json",
                        "X-SwachchhoHat-Signature": f"sha256={signature}",
                        "X-SwachchhoHat-Event": "notification.created",
                        "Idempotency-Key": notification.id,
                    },
                )
                response.raise_for_status()
            except httpx.HTTPError as exc:
                error = f"delivery_failed:{type(exc).__name__}"[:240]

            with SessionLocal() as db:
                row = db.get(Notification, notification.id)
                if row is not None and error is None:
                    row.webhook_delivered_at = datetime.now(timezone.utc)
                    row.webhook_last_error = None
                    delivered += 1
                elif row is not None:
                    row.webhook_last_error = error
                    failed += 1
                db.commit()
    return {"disabled": False, "claimed": len(claimed), "delivered": delivered, "failed": failed}
