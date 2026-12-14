"""Regression tests for local configuration handling.

The backend must start for any developer who follows the documented setup:
copy ``.env.example`` to ``.env``, then run the server. These tests protect
that path, because a startup failure there presents as an opaque error long
after the real cause.
"""

from pathlib import Path

import pytest
from pydantic import ValidationError

from app.core.config import Settings

BACKEND_DIR = Path(__file__).resolve().parent.parent


def _env_example_keys() -> set[str]:
    keys: set[str] = set()
    for raw_line in (BACKEND_DIR / ".env.example").read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        keys.add(line.partition("=")[0].strip())
    return keys


def test_every_documented_environment_variable_is_a_declared_setting():
    """A .env copied from .env.example must never fail validation."""
    declared = {name.lower() for name in Settings.model_fields}
    missing = {key.lower() for key in _env_example_keys()} - declared
    assert not missing, f"Declared in .env.example but not in Settings: {sorted(missing)}"


def test_unknown_environment_variables_are_ignored(monkeypatch):
    """An unrecognised variable must not stop the backend from starting."""
    monkeypatch.setenv("SOME_FUTURE_SETTING", "value")
    settings = Settings(_env_file=None)
    assert settings.app_env


def test_settings_load_a_full_example_environment_file(tmp_path, monkeypatch):
    """The documented .env must load cleanly with every variable populated."""
    # The test session sets DATABASE_URL, which takes precedence over a file.
    monkeypatch.delenv("DATABASE_URL", raising=False)
    env_file = tmp_path / ".env"
    env_file.write_text(
        "APP_ENV=development\n"
        "DATABASE_URL=sqlite:///./local.db\n"
        "SECRET_KEY=local-secret-not-for-production-1234567890\n"
        "DB_POOL_SIZE=2\n"
        "DB_MAX_OVERFLOW=0\n"
        "ACCESS_TOKEN_EXPIRE_MINUTES=60\n"
        "CORS_ORIGINS=http://localhost:5173\n"
        "OLLAMA_BASE_URL=\n"
        "OLLAMA_MODEL=\n"
        "OLLAMA_TIMEOUT_SECONDS=20\n"
        "N8N_WEBHOOK_URL=\n"
        "N8N_WEBHOOK_SECRET=\n"
        "EVIDENCE_S3_BUCKET=\n"
        "EVIDENCE_S3_ENDPOINT_URL=\n"
        "EVIDENCE_S3_REGION=us-east-1\n"
        "EVIDENCE_S3_ACCESS_KEY_ID=\n"
        "EVIDENCE_S3_SECRET_ACCESS_KEY=\n"
        "SMS_WEBHOOK_URL=\n"
        "SMS_WEBHOOK_SECRET=\n",
        encoding="utf-8",
    )
    settings = Settings(_env_file=env_file)
    assert settings.app_env == "development"
    assert settings.database_url == "sqlite:///./local.db"
    assert settings.db_pool_size == 2
    assert settings.evidence_s3_region == "us-east-1"


def test_production_still_rejects_unsafe_configuration(monkeypatch):
    """Ignoring unknown variables must not weaken production validation."""
    monkeypatch.setenv("APP_ENV", "production")
    monkeypatch.setenv("SECRET_KEY", "short")
    monkeypatch.setenv("DATABASE_URL", "sqlite:///./local.db")
    with pytest.raises(ValidationError):
        Settings(_env_file=None)
