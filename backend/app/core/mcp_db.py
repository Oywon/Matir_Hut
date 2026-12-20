"""Dedicated pool and read-only transactions for both MCP registries."""
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import NullPool

from app.core.config import settings
from app.core.db import validate_database_url

_url = validate_database_url(settings.mcp_database_url or settings.database_url, settings.app_env)
_engine = create_engine(_url, pool_pre_ping=True, **({"poolclass": NullPool} if _url.startswith("sqlite") else {}))


@event.listens_for(_engine, "begin")
def enforce_readonly(connection):
    if connection.dialect.name == "postgresql":
        connection.exec_driver_sql("SET TRANSACTION READ ONLY")
    elif connection.dialect.name == "sqlite":
        connection.exec_driver_sql("PRAGMA query_only = ON")
    else:
        raise RuntimeError("MCP requires a database with enforced read-only transactions")


ReadSession = sessionmaker(bind=_engine, autoflush=False, expire_on_commit=False)
