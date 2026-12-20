"""Read-only dependency checks. Only standalone development can omit services."""
import logging
import os
from functools import lru_cache
from pathlib import Path

from alembic.migration import MigrationContext
from alembic.script import ScriptDirectory
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.services.evidence_storage import check_storage


@lru_cache
def expected_heads() -> frozenset[str]:
    directory = Path(__file__).resolve().parents[2] / "migrations"
    return frozenset(ScriptDirectory(str(directory)).get_heads())


def check_schema(db: Session) -> None:
    connection = db.connection()
    current = MigrationContext.configure(connection).get_current_heads()
    if not current or frozenset(current) != expected_heads():
        raise RuntimeError("Schema is not current")


def check_redis() -> None:
    from redis import Redis
    from redis.backoff import NoBackoff
    from redis.retry import Retry

    url = os.environ["REDIS_URL"]
    if not url.startswith(("redis://", "rediss://")):
        raise ValueError("Invalid Redis endpoint")
    with Redis.from_url(url, socket_connect_timeout=2, socket_timeout=2,
                        retry=Retry(NoBackoff(), 0)) as client:
        if not client.ping():
            raise RuntimeError("Redis ping failed")


def ready(db: Session) -> bool:
    stage = "database"
    try:
        db.execute(select(1))
        deployed = settings.env != "dev" or bool(os.getenv("VERCEL"))
        if deployed or os.getenv("CHECK_MIGRATIONS") == "1":
            stage = "schema"
            if deployed and db.get_bind().dialect.name != "postgresql":
                return False
            check_schema(db)
        db.rollback()  # Return the connection before making network calls.
        if deployed or os.getenv("REDIS_URL"):
            stage = "redis"
            check_redis()
        if deployed or any(os.getenv(k) for k in ("EVIDENCE_S3_BUCKET", "S3_BUCKET_PRIVATE", "STORAGE_PROVIDER")):
            stage = "storage"
            check_storage()
        return True
    except Exception:
        logging.getLogger(__name__).warning("readiness_failed dependency=%s", stage)
        return False
