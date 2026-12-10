import os
from pathlib import Path

os.environ["DATABASE_URL"] = os.environ.get("TEST_DATABASE_URL", "sqlite:///./test_swachchhohat.db")
os.environ.setdefault("SECRET_KEY", "test-key-not-for-production-1234567890")

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text

from app.core.db import Base, engine
from app.main import app


@pytest.fixture()
def disable_audit_update_trigger():
    """Remove the database guard only in tests that simulate privileged tampering."""
    def disable(db):
        if db.bind.dialect.name == "postgresql":
            db.execute(text("DROP TRIGGER audit_events_no_update ON audit_events"))
        elif db.bind.dialect.name == "sqlite":
            db.execute(text("DROP TRIGGER audit_events_no_update"))

    return disable


@pytest.fixture()
def client():
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    with TestClient(app) as test_client:
        yield test_client
    Base.metadata.drop_all(bind=engine)
    engine.dispose()
    if engine.dialect.name == "sqlite":
        test_db = Path("test_swachchhohat.db")
        if test_db.exists():
            test_db.unlink()

