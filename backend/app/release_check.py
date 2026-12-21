"""Offline deployment configuration checks. Never send messages or print values."""

import os

from app.core.config import settings
from app.services.sms import SmsDeliveryUnavailable, validate_channel


def missing():
    errors = []
    if settings.env not in {"staging", "production"}:
        errors.append("ENV")
    if not settings.database_url.startswith(("postgres://", "postgresql://", "postgresql+psycopg://")):
        errors.append("DATABASE_URL")
    keys = (settings.secret_key, settings.field_encryption_key, settings.pepper_key)
    if min(map(len, keys)) < 32 or len(set(keys)) != 3 or settings._ephemeral:
        errors.append("SECRET_KEY, FIELD_ENCRYPTION_KEY, PEPPER_KEY")
    origin = os.getenv("PUBLIC_BASE_URL", "").rstrip("/")
    if (
        not origin.startswith("https://")
        or origin not in settings.allowed_origins
        or any(not url.startswith("https://") for url in settings.allowed_origins)
    ):
        errors.append("PUBLIC_BASE_URL, CORS_ORIGINS")
    if not os.getenv("REDIS_URL", "").startswith(("redis://", "rediss://")):
        errors.append("REDIS_URL")
    provider = os.getenv("STORAGE_PROVIDER") or "s3"
    if provider == "s3":
        if not (os.getenv("S3_BUCKET_PRIVATE") or os.getenv("EVIDENCE_S3_BUCKET")):
            errors.append("S3_BUCKET_PRIVATE")
    elif provider != "vercel-blob" or settings.env != "staging" or not os.getenv("BLOB_READ_WRITE_TOKEN"):
        errors.append("STORAGE_PROVIDER")
    if not settings.buyer_approval_required:
        errors.append("BUYER_APPROVAL_REQUIRED")
    if settings.sms_daily_budget <= 0:
        errors.append("SMS_DAILY_BUDGET")
    for channel in ("SMS", "EMAIL"):
        try:
            validate_channel(channel)
        except SmsDeliveryUnavailable:
            errors.append(channel + "_PROVIDER and delivery credentials")
    if "@" not in settings.support_email:
        errors.append("SUPPORT_EMAIL")
    return errors


if __name__ == "__main__":
    errors = missing()
    if errors:
        print("Incomplete deployment configuration")
        for error in errors:
            print("-", error)
        raise SystemExit(1)
    print("Configuration present. Verify infrastructure, worker, data and real delivery separately.")
