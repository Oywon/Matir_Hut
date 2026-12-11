import os
import sys
from pathlib import Path

os.environ["DATABASE_URL"] = os.environ.get("TEST_DATABASE_URL", "sqlite:///./test_swachchhohat.db")
os.environ.setdefault("SECRET_KEY", "test-key-not-for-production-1234567890")

# The MCP server package lives at the repository root (masterplan Section 3),
# not under backend/. Put the root on sys.path so `import mcp_server` resolves
# whether pytest runs from the repository root or from backend/.
_REPO_ROOT = Path(__file__).resolve().parents[2]
if str(_REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(_REPO_ROOT))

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

