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

from app.core.db import Base, engine
from app.main import app


def _sqlite_test_db_path() -> Path | None:
    """Return the SQLite file backing the engine, if it is a local file."""
    url = engine.url
    if engine.dialect.name != "sqlite" or not url.database or url.database == ":memory:":
        return None
    return Path(url.database)


@pytest.fixture()
def client():
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    with TestClient(app) as test_client:
        yield test_client
    Base.metadata.drop_all(bind=engine)
    engine.dispose()

    # Windows keeps the SQLite file locked until every connection closes, so
    # removal is best effort. A leftover file is harmless: the next test run
    # recreates the schema from scratch.
    test_db = _sqlite_test_db_path()
    if test_db is not None and test_db.exists():
        try:
            test_db.unlink()
        except OSError:
            pass

