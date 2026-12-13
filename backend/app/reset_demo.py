"""Recreate the dedicated local demo SQLite database on explicit CLI request."""

import argparse
from pathlib import Path
import sqlite3
from tempfile import TemporaryDirectory

from alembic import command
from alembic.config import Config
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app import seed
from app.core.config import settings
from app.core.db import engine


def reset_demo() -> None:
    if not settings.demo_enabled:
        raise SystemExit("Reset requires DEMO_MODE=true and APP_ENV=development")
    if engine.url.get_backend_name() != "sqlite" or not engine.url.database:
        raise SystemExit("Reset requires a dedicated local SQLite database")
    configured = Path(engine.url.database)
    target = configured.resolve()
    if target.name != "swachchhohat-demo.db" or configured.is_symlink():
        raise SystemExit("Use a dedicated database named swachchhohat-demo.db")
    if target.exists():
        with sqlite3.connect(target.as_uri() + "?mode=ro", uri=True) as db:
            try:
                marker = db.execute("SELECT 1 FROM audit_events WHERE entity_type = 'synthetic_seed' LIMIT 1").fetchone()
            except sqlite3.Error:
                marker = None
        if not marker:
            raise SystemExit("The existing file does not contain a demo seed marker")
        if any(Path(str(target) + suffix).exists() for suffix in ("-wal", "-shm", "-journal")):
            raise SystemExit("Stop the demo server before resetting the database")
    with TemporaryDirectory(dir=target.parent) as temp:
        replacement = Path(temp) / target.name
        replacement_url = f"sqlite:///{replacement.as_posix()}"
        migration = Config(str(Path(__file__).resolve().parents[1] / "alembic.ini"))
        migration.set_main_option("script_location", str(Path(__file__).resolve().parents[1] / "migrations"))
        replacement_engine = create_engine(replacement_url)
        original_engine, original_session = seed.engine, seed.SessionLocal
        try:
            with replacement_engine.connect() as connection:
                migration.attributes["connection"] = connection
                command.upgrade(migration, "head")
            seed.engine = replacement_engine
            seed.SessionLocal = sessionmaker(bind=replacement_engine, autoflush=False, expire_on_commit=False)
            seed.seed()
        finally:
            seed.engine, seed.SessionLocal = original_engine, original_session
            replacement_engine.dispose()
        engine.dispose()
        replacement.replace(target)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--confirm", action="store_true", help="Replace the dedicated demo database")
    arguments = parser.parse_args()
    if not arguments.confirm:
        parser.error("pass --confirm after stopping the demo server")
    reset_demo()
