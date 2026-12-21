"""Exercise a disposable SQLite snapshot, restore and audit check. No hosted connections."""

import os
import secrets
import sqlite3
import sys
import tempfile
from pathlib import Path
from time import perf_counter


def drill(folder):
    os.chdir(Path(__file__).resolve().parents[1] / "backend")
    sys.path.insert(0, os.getcwd())
    source, backup, restored = [folder / name for name in ("source.db", "snapshot.db", "restored.db")]
    os.environ.update(
        ENV="dev",
        APP_ENV="development",
        DATABASE_URL="sqlite:///" + source.as_posix(),
        SECRET_KEY=secrets.token_urlsafe(48),
        FIELD_ENCRYPTION_KEY=secrets.token_urlsafe(48),
        PEPPER_KEY=secrets.token_urlsafe(48),
        DEMO_MODE="false",
        REDIS_URL="",
        FEATURE_SMS="false",
    )
    from alembic import command
    from alembic.config import Config
    from app.cli import create_admin
    from app.core.db import SessionLocal, engine
    from app.identity import contact
    from app.models import AuditEvent, User
    from app.services.audit import verify_entity_chain
    from sqlalchemy import create_engine, select
    from sqlalchemy.orm import Session

    command.upgrade(Config("alembic.ini"), "head")
    identity = "restore@example.test"
    with SessionLocal() as db:
        create_admin(db, identity, secrets.token_urlsafe(24))
    engine.dispose()
    db = sqlite3.connect(source)
    snapshot = sqlite3.connect(backup)
    db.backup(snapshot)
    db.close()
    start = perf_counter()
    destination = sqlite3.connect(restored)
    snapshot.backup(destination)
    snapshot.close()
    if (
        destination.execute("PRAGMA integrity_check").fetchone()[0] != "ok"
        or destination.execute("PRAGMA foreign_key_check").fetchall()
    ):
        raise RuntimeError("Restored database failed integrity checks")
    destination.close()
    new = create_engine("sqlite:///" + restored.as_posix())
    with Session(new) as db:
        user = db.scalars(select(User)).one()
        event = db.scalars(select(AuditEvent)).one()
        if (
            event.entity_id != user.id
            or contact(user) != identity
            or not verify_entity_chain(db, "user", user.id)
        ):
            raise RuntimeError("Restore verification failed")
    new.dispose()
    print(
        f"Local restore and verification {perf_counter() - start:.3f}s. Lost writes 0 (quiescent snapshot)."
    )


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as directory:
        drill(Path(directory))
