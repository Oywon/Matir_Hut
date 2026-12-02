import pytest

from app.core.db import normalize_database_url, validate_database_url


def test_postgres_provider_url_schemes_normalize_to_psycopg():
    assert normalize_database_url("postgres://user:pass@host/db") == "postgresql+psycopg://user:pass@host/db"
    assert normalize_database_url("postgresql://user:pass@host/db") == "postgresql+psycopg://user:pass@host/db"


@pytest.mark.parametrize("url", [
    "sqlite:///./local.db",
    "mysql://user:pass@host/db",
    "postgresql+asyncpg://user:pass@host/db",
])
def test_production_rejects_non_sync_psycopg_database_urls(url):
    with pytest.raises(ValueError, match="Psycopg 3"):
        validate_database_url(url, "production")


def test_development_can_use_sqlite():
    assert validate_database_url("sqlite:///./local.db", "development") == "sqlite:///./local.db"


def test_production_accepts_sync_psycopg_url():
    url = "postgresql+psycopg://user:pass@host/db"
    assert validate_database_url(url, "production") == url
