import pytest

from app.core.config import Settings
from app.core.db import normalize_database_url, validate_database_url
from app.core.config import Settings


def test_settings_ignore_environment_variables_it_does_not_model():
    """Undeclared settings must not stop the app from starting.

    Most settings are read directly with os.getenv where they are used (pool
    sizes, object storage, webhooks), so the `.env` file legitimately contains
    variables this class does not model. Reading the file must not fail.
    """
    settings = Settings(
        app_env="development",
        db_pool_size="2",
        ollama_timeout_seconds="20",
        evidence_s3_region="us-east-1",
    )
    assert settings.app_env == "development"
    assert settings.secret_key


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


def test_production_requires_a_dedicated_internal_job_key():
    with pytest.raises(ValueError, match="INTERNAL_API_KEY"):
        Settings(
            _env_file=None,
            app_env="production",
            secret_key="test-production-key-with-more-than-32-characters",
            database_url="postgresql+psycopg://user:pass@localhost/db",
        )
