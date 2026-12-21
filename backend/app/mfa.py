"""Operator-assisted enrollment and a replay-protected second factor for staff."""

import getpass
import hashlib
import hmac
import secrets
import sys
import time

import pyotp
from sqlalchemy import update

from app.core.config import settings
from app.identity import keys, lookup, normalize
from app.models import User
from app.security import verify_password


def required(user):
    return user.role in {"admin", "moderator", "authority"} and (
        settings.env in {"production", "staging"} or settings.staff_2fa_required or bool(user.staff_totp)
    )


def recovery_hash(value):
    return hmac.digest(keys()[1], ("recovery:" + value).encode(), hashlib.sha256).hex()


def verify(db, user, code):
    if not required(user):
        return True
    if not code or not user.staff_totp:
        return False
    if len(code) == 6 and code.isascii() and code.isdigit():
        totp = pyotp.TOTP(keys()[0].decrypt(user.staff_totp.encode()).decode())
        step = int(time.time()) // 30
        for candidate in (step, step - 1, step + 1):
            if totp.verify(code, for_time=candidate * 30):
                result = db.execute(
                    update(User)
                    .where(User.id == user.id, (User.staff_step.is_(None)) | (User.staff_step < candidate))
                    .values(staff_step=candidate)
                )
                return result.rowcount == 1
    remaining = user.recovery_hashes or []
    digest = recovery_hash(code)
    if digest not in remaining:
        return False
    user.recovery_hashes = [item for item in remaining if item != digest]
    return True


def enroll():
    from app.accounts import log, revoke
    from app.core.db import SessionLocal

    if not sys.stdin.isatty() or not sys.stdout.isatty():
        raise SystemExit("Enrollment requires a private interactive terminal")
    value = normalize(getpass.getpass("Verified staff phone or email: "))
    password = getpass.getpass("Password: ")
    with SessionLocal() as db:
        user = lookup(db, value, lock=True)
        if (
            not user
            or not user.phone_verified
            or user.deleted_at
            or user.role not in {"admin", "moderator", "authority"}
            or not verify_password(password, user.password_hash)
        ):
            raise SystemExit("Invalid staff credentials")
        if user.staff_totp and not verify(db, user, getpass.getpass("Current code or recovery code: ")):
            raise SystemExit("Existing second factor required")
        secret = pyotp.random_base32()
        sys.stdout.write(
            "Enter this key in your authenticator, then clear terminal history.\n" + secret + "\n"
        )
        step = int(time.time()) // 30
        if not pyotp.TOTP(secret).verify(getpass.getpass("Authenticator code: "), for_time=step * 30):
            raise SystemExit("Enrollment cancelled")
        codes = [secrets.token_hex(10) for _ in range(8)]
        user.staff_totp = keys()[0].encrypt(secret.encode()).decode()
        user.staff_step = step
        user.recovery_hashes = [recovery_hash(code) for code in codes]
        revoke(db, user)
        log(db, user, user, "staff_mfa_enrolled")
        db.commit()
        sys.stdout.write("Store the single-use recovery codes privately.\n" + "\n".join(codes) + "\n")
