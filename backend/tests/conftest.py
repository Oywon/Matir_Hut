import os
import sys
from pathlib import Path

os.environ.update(SMS_PROVIDER="webhook", EMAIL_PROVIDER="webhook", SMS_WEBHOOK_URL="", EMAIL_WEBHOOK_URL="")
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

from app.core.db import Base, engine
from app.main import app
from app.services import flags


@pytest.fixture()
def preapproved_buyers(monkeypatch):
    """Legacy sale fixtures represent buyers who already passed review."""
    from app.core.config import settings
    monkeypatch.setattr(settings, "buyer_approval_required", False)


@pytest.fixture()
def client(monkeypatch):
    # The schema is recreated per test. Cached flags from an earlier database
    # must not survive into this one, even when the test uses a synthetic clock.
    monkeypatch.setattr(flags, "_loaded_at", float("-inf"))
    monkeypatch.setattr(flags, "_overrides", {})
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

