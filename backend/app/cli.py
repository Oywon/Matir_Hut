"""Host-only bootstrap. Credentials are never accepted in command-line arguments."""

import argparse
import sys
from getpass import getpass

from sqlalchemy import select, text

from app.accounts import log
from app.core.db import SessionLocal
from app.identity import lookup, normalize, protect
from app.models import User
from app.security import hash_password


def create_admin(db, identity, password):
    if db.get_bind().dialect.name == "postgresql":
        db.execute(text("LOCK TABLE users IN SHARE ROW EXCLUSIVE MODE"))
    else:
        db.execute(text("BEGIN IMMEDIATE"))
    if db.scalar(select(User.id).where(User.role == "admin", User.deleted_at.is_(None))):
        raise ValueError("An administrator already exists")
    value = normalize(identity)
    if lookup(db, value) or len(password) < 14 or len(password) > 128:
        raise ValueError("Use a new identity and a 14–128 character password")
    user = User(
        name="Administrator", password_hash=hash_password(password), role="admin", phone_verified=True
    )
    protect(user, value)
    db.add(user)
    db.flush()
    log(db, user, user, "administrator_created")
    db.commit()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("command", choices=["create-admin", "enroll-staff"])
    parser.add_argument("--allow-script", action="store_true")
    args = parser.parse_args()
    if args.command == "enroll-staff":
        from app.mfa import enroll

        return enroll()
    if not sys.stdin.isatty() and not args.allow_script:
        parser.error("Use an interactive terminal or --allow-script with a protected input stream")
    identity = input("Verified phone or email: ")
    password = getpass() if sys.stdin.isatty() else input()
    try:
        with SessionLocal() as db:
            create_admin(db, identity, password)
    except ValueError as exc:
        parser.error(str(exc))


if __name__ == "__main__":
    main()
