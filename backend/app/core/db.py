from collections.abc import Generator
from contextlib import contextmanager
import os

from sqlalchemy import create_engine, event, text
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


database_url = validate_database_url(settings.database_url, settings.app_env)
connect_args = {"check_same_thread": False} if database_url.startswith("sqlite") else {}
engine_options = {"connect_args": connect_args, "pool_pre_ping": True}
if database_url.startswith("postgresql+psycopg://"):
    engine_options.update(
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


McpSession = SessionLocal
if settings.mcp_database_url:
    mcp_url = validate_database_url(settings.mcp_database_url, settings.app_env)
    mcp_engine = create_engine(mcp_url, pool_pre_ping=True)
    McpSession = sessionmaker(bind=mcp_engine, autoflush=False)


@contextmanager
def readonly_session() -> Generator[Session, None, None]:
    with McpSession() as db:
        connection = db.connection()
        postgres = connection.dialect.name == "postgresql"
        connection.execute(text("SET TRANSACTION READ ONLY" if postgres else "PRAGMA query_only = ON"))
        try:
            yield db
        finally:
            if not postgres:
                connection.execute(text("PRAGMA query_only = OFF"))

