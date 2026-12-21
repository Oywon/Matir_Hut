"""One verified login identity per account, with a read path for legacy phone rows."""

import base64
import hashlib
import hmac
import os
import re
import secrets
from datetime import datetime, timezone
from functools import lru_cache
from pathlib import Path

from cryptography.fernet import Fernet
from fastapi import HTTPException
from sqlalchemy import or_, select
from sqlalchemy.engine import make_url
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models import User, new_id


def now():
    return datetime.now(timezone.utc)


def utc(value):
    return value if value.tzinfo else value.replace(tzinfo=timezone.utc)


def normalize(value: str) -> str:
    value = value.strip().casefold()
    if re.fullmatch(r"[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}", value):
        return value
    digits = re.sub(r"[ ()-]", "", value.translate(str.maketrans("০১২৩৪৫৬৭৮৯", "0123456789")))
    if re.fullmatch(r"(?:\+?88)?01[0-9]{9}", digits):
        return "+88" + digits[-11:]
    raise ValueError("Expected a Bangladesh phone number or email address")


@lru_cache
def _local_key(database_url):
    # Keep the encryption fallback stable across dev server restarts.
    url = make_url(database_url)
    if url.get_backend_name() == "sqlite" and url.database == ":memory:":
        return settings.secret_key
    if url.get_backend_name() != "sqlite" or not url.database:
        raise HTTPException(503, "Configure persistent identity keys")
    path = Path(url.database).resolve().with_suffix(".db.identity-key")
    try:
        with os.fdopen(os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), "w") as f:
            f.write(secrets.token_urlsafe(48))
    except FileExistsError:
        pass
    key = path.read_text()
    if len(key) < 32:
        raise HTTPException(503, "Missing development key")
    return key


def keys():
    secret, pepper = settings.field_encryption_key, settings.pepper_key
    if settings.env in {"staging", "production"}:
        if min(len(secret), len(pepper)) < 32 or len({secret, pepper, settings.secret_key}) != 3:
            raise HTTPException(503, "Identity protection is not configured")
    # Disposable local runs use domain-separated keys derived from SECRET_KEY.
    fallback = settings.secret_key
    if settings._ephemeral and (not secret or not pepper):
        fallback = _local_key(settings.database_url)
    key = hashlib.sha256(("fields:" + (secret or fallback)).encode()).digest()
    return Fernet(base64.urlsafe_b64encode(key)), (pepper or fallback).encode()


def digest(value):
    return hmac.digest(keys()[1], ("identity:" + value).encode(), "sha256").hex()


def lookup(db: Session, value: str, *, lock=False):
    legacy = [value] if "@" in value else [value, value[1:], value[-11:]]
    query = select(User).where(
        User.deleted_at.is_(None), or_(User.identity_hash == digest(value), User.phone.in_(legacy))
    )
    if lock:
        query = query.with_for_update()
    return db.scalar(query)


def protect(user: User, value: str):
    user.identity_cipher = keys()[0].encrypt(value.encode()).decode()
    user.identity_hash = digest(value)
    user.phone = "@" + secrets.token_hex(15)
    user.pseudonym = user.pseudonym or new_id()
    user.handle = user.handle or user.role + "-" + "".join(
        secrets.choice("abcdefghijklmnopqrstuvwxyz") for _ in range(9)
    )


def contact(user: User):
    if user.identity_cipher:
        return keys()[0].decrypt(user.identity_cipher.encode()).decode()
    return user.phone


def expired(user):
    return user.deleted_at is not None or (user.delete_after is not None and utc(user.delete_after) <= now())
