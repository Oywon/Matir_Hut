from types import SimpleNamespace

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app.core import readiness
from app.core.config import Settings
from app.services import evidence_storage as storage


def test_staging_refuses_ephemeral_credentials_and_database():
    with pytest.raises(ValueError, match="SECRET_KEY"):
        Settings(env="staging", secret_key="")
    with pytest.raises(ValueError, match="DATABASE_URL"):
        Settings(env="staging", secret_key="1234567890abcdefghijkLMNOPQRSTUVWXYZ", database_url="sqlite://")


def test_unmigrated_and_behind_databases():
    with Session(create_engine("sqlite://")) as db:
        with pytest.raises(RuntimeError):
            readiness.check_schema(db)
        db.connection().exec_driver_sql("CREATE TABLE alembic_version (version_num TEXT)")
        db.connection().exec_driver_sql("INSERT INTO alembic_version VALUES ('old')")
        with pytest.raises(RuntimeError):
            readiness.check_schema(db)
        for head in readiness.expected_heads():
            db.connection().exec_driver_sql("UPDATE alembic_version SET version_num = ?", (head,))
        readiness.check_schema(db)


@pytest.mark.parametrize("dependency", ["schema", "redis", "storage"])
def test_unavailable_service_does_not_expose_credentials_or_break_liveness(client, monkeypatch, dependency):
    def fail(*args):
        raise RuntimeError("private-credentials")
    monkeypatch.setenv("CHECK_MIGRATIONS", "1")
    monkeypatch.setenv("REDIS_URL", "redis://example.invalid")
    monkeypatch.setenv("STORAGE_PROVIDER", "vercel-blob")
    monkeypatch.setattr(readiness, "check_schema", lambda db: None)
    monkeypatch.setattr(readiness, "check_redis", lambda: None)
    monkeypatch.setattr(readiness, "check_storage", lambda: None)
    assert client.get("/api/v1/ready").status_code == 200
    monkeypatch.setattr(readiness, f"check_{dependency}", fail)
    response = client.get("/api/v1/ready")
    assert response.status_code == 503
    assert "private-credentials" not in response.text
    assert client.get("/api/v1/health").json() == {"status": "alive"}


def test_storage_probe_and_empty_private_store(monkeypatch):
    calls = []
    blob = SimpleNamespace(query_blobs=lambda **kwargs: iter(()),
                           put_blob=lambda *args, **kwargs: calls.append(kwargs),
                           delete_blob=calls.append)
    monkeypatch.setattr(storage, "_blob", lambda: blob)
    monkeypatch.setenv("STORAGE_PROVIDER", "vercel-blob")
    storage.check_storage()
    storage.store_evidence_object(key="test", body=b"fixture", content_type="image/png", sha256="")
    storage.delete_evidence_object("test")
    assert calls == [{"access": "private", "content_type": "image/png"}, "test"]


def test_serverless_trust_preserves_host_validation_and_custom_roots(monkeypatch):
    import certifi
    from app.core.db import serverless_tls_options

    base = "postgresql+psycopg://example/db?sslmode=verify-full"
    monkeypatch.delenv("VERCEL", raising=False)
    assert serverless_tls_options(base) == {}
    monkeypatch.setenv("VERCEL", "1")
    assert serverless_tls_options(base + "&sslrootcert=system") == {"sslrootcert": certifi.where()}
    assert serverless_tls_options(base + "&sslrootcert=/private/cert") == {}


def test_driver_errors_have_fixed_categories():
    assert readiness.failure_category(ValueError("certificate verify failed for private-host")) == "tls"
    assert readiness.failure_category(ValueError("unexpected private data")) == "other"
