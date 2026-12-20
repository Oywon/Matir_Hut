from collections.abc import Generator
import os

import certifi
from sqlalchemy import create_engine, event
from sqlalchemy.engine import make_url
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.core.config import settings


class Base(DeclarativeBase):
    pass


def normalize_database_url(database_url: str) -> str:
    if database_url.startswith("postgres://"):
        database_url = "postgresql://" + database_url.removeprefix("postgres://")
    if database_url.startswith("postgresql://"):
        return "postgresql+psycopg://" + database_url.removeprefix("postgresql://")
    return database_url


def validate_database_url(database_url: str, app_env: str) -> str:
    normalized = normalize_database_url(database_url)
    if app_env == "production" and not normalized.startswith("postgresql+psycopg://"):
        raise ValueError("DATABASE_URL must use PostgreSQL with the Psycopg 3 driver in production")
    return normalized


def serverless_tls_options(url: str) -> dict[str, str]:
    if not os.getenv("VERCEL"):
        return {}
    options = make_url(url).query
    if options.get("sslmode") == "verify-full" and options.get("sslrootcert", "system") == "system":
        return {"sslrootcert": certifi.where()}
    return {}


database_url = validate_database_url(settings.database_url, settings.app_env)
connect_args = {"check_same_thread": False} if database_url.startswith("sqlite") else {}
engine_options = {"connect_args": connect_args, "pool_pre_ping": True}
if database_url.startswith("postgresql+psycopg://"):
    connect_args.update(serverless_tls_options(database_url))
    connect_args["connect_timeout"] = 8
    if os.getenv("DB_STATEMENT_TIMEOUT_MS"):
        timeout = max(1, int(os.environ["DB_STATEMENT_TIMEOUT_MS"]))
        connect_args["options"] = f"-c statement_timeout={timeout}"
    engine_options.update(
        pool_timeout=4,
        pool_size=max(1, int(os.getenv("DB_POOL_SIZE", "2"))),
        max_overflow=max(0, int(os.getenv("DB_MAX_OVERFLOW", "0"))),
        pool_recycle=300,
    )
engine = create_engine(database_url, **engine_options)
SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)


if settings.database_url.startswith("sqlite"):
    @event.listens_for(engine, "connect")
    def enable_sqlite_foreign_keys(dbapi_connection, _connection_record):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()


def get_db() -> Generator[Session, None, None]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()

