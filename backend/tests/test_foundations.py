import ast
import json
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import insert

from app.core.config import Settings, settings
from app.core.db import SessionLocal, Base
from app.main import app
from app.models import ProductionCost

ROOT = Path(__file__).resolve().parents[2]


@pytest.mark.parametrize("bad", [
    {"debug": True}, {"demo_mode": True}, {"secret_key": "a" * 64},
    {"cors_origins": "https://*.example.org"}, {"cors_origins": "*"},
    {"cors_origins": "https://example.org/path"}, {"cors_origins": ""},
])
def test_production_fails_closed(bad):
    defaults = dict(env="production", database_url="postgresql://host/db",
                    secret_key="1234567890abcdefghijkLMNOPQRSTUVWXYZ",
                    cors_origins="https://market.example")
    with pytest.raises(ValueError):
        Settings(**(defaults | bad))


def test_environment_aliases(monkeypatch):
    monkeypatch.setenv("ENV", "dev")
    assert Settings().app_env == "development"
    monkeypatch.setenv("APP_ENV", "production")
    with pytest.raises(ValueError):
        Settings()


def test_production_refuses_demo_rows(client, monkeypatch):
    with SessionLocal() as db:
        db.execute(insert(ProductionCost).values(crop="onion", district="A", upazila="B",
                   cost_per_kg=10, margin_rate=.1, range_rate=.1, source_label="fixture", simulated=True))
        db.commit()
    monkeypatch.setattr(settings, "app_env", "production")
    with pytest.raises(RuntimeError, match="production_costs"):
        with TestClient(app):
            pytest.fail("Unsafe startup")


def test_problem_and_log_privacy(client, caplog):
    response = client.post("/api/v1/auth/login", headers={"X-Request-ID": "client-01"},
                           json={"phone": "01712345678", "password": {"secret": "hidden"}})
    assert response.status_code == 422
    assert response.headers["content-type"] == "application/problem+json"
    body = response.json()
    assert body["request_id"] == response.headers["X-Request-ID"] == "client-01"
    assert body["code"] == "VALIDATION_ERROR" and body["message_key"] == "errors.validation"
    assert body["errors"][0]["field"] == "password"
    assert "hidden" not in response.text
    missing = client.get("/01712345678", headers={"X-Request-ID": "01712345678"})
    assert missing.status_code == 404 and missing.headers["X-Request-ID"] != "01712345678"
    logs = [r.getMessage() for r in caplog.records if r.name == "app.request"]
    assert len(logs) == 2
    assert all("latency_ms" in json.loads(line) for line in logs)
    assert all("01712345678" not in line and "hidden" not in line for line in logs)


def test_metadata_excludes_private_config(client, monkeypatch):
    monkeypatch.setattr(settings, "demo_mode", True)
    result = client.get("/api/v1/config").json()
    assert set(result) == {"brand", "demo_mode", "flags"}
    assert result["demo_mode"] and "DEMO_MODE" not in result["flags"]
    assert result["flags"]["BUYER_APPROVAL_REQUIRED"]
    assert not result["flags"]["COMMUNITY_ENABLED"]
    assert settings.secret_key not in str(result)


def test_public_summary_contract(client):
    body = client.get("/api/v1/public/market-summary?district=Faridpur").json()
    assert set(body) == {"district", "crop", "privacy_threshold", "groups", "source",
                         "contribution_method", "suppressed"}
    assert body["groups"] == [] and body["suppressed"]


@pytest.mark.parametrize("text,category", [
    ("He is a hoarder", "accusation"), ("h o a r d e r", "accusation"),
    ("Hoooarder", "accusation"), ("মজুতদারদের", "accusation"),
    ("সে একজন মজুতদার", "accusation"), ("দো\u200bষী", "accusation"),
    ("ফোন ০১৭১২৩৪৫৬৭৮", "personal_data"), ("+880 1712 345678", "personal_data"),
    ("01700000000", "personal_data"), ("user@domain.test", "personal_data"),
    ("www.example.org", "personal_data"), ("Mr Rahman", "naming"),
    ("জনাব করিম", "naming"), ("মজুত করার সময় আর্দ্রতা কমিয়ে রাখুন", None),
    ("Experience: storage worked well in a dry shed", None), ("supercharged", None),
])
def test_lexicon(text, category):
    from app.safety import scan_text
    matches = scan_text(text)
    assert (matches[0]["category"] if matches else None) == category
    for item in matches:
        start, end = item["span"]
        assert text[start:end] == item["term"]


def test_architecture():
    root = ROOT / "backend/app"
    for path in root.rglob("*.py"):
        tree = ast.parse(path.read_text(encoding="utf-8"))
        modules = {alias.name for n in ast.walk(tree) if isinstance(n, ast.Import) for alias in n.names}
        modules.update(n.module or "" for n in ast.walk(tree) if isinstance(n, ast.ImportFrom))
        parts = {part for mod in modules for part in mod.split(".")}
        if path.stem in {"llm", "voice"}:
            assert parts.isdisjoint({"api", "radar", "signals", "prices", "workflows"})
        if path.stem == "voice":
            assert parts.isdisjoint({"llm", "openai"})
        if path.stem in {"api", "radar", "signals", "evidence", "workflows"}:
            assert parts.isdisjoint({"community", "posts", "comments", "likes"})
    for table in Base.metadata.tables.values():
        if table.name.startswith(("moderation", "case_", "signal", "radar")):
            assert all(fk.column.table.name not in {"posts", "comments", "post_likes"}
                       for fk in table.foreign_keys)
    for path in [root / "mcp_server.py", ROOT / "mcp_server/server.py"]:
        tree = ast.parse(path.read_text(encoding="utf-8"))
        tools = [n for n in ast.walk(tree) if isinstance(n, ast.Call)
                 and isinstance(n.func, ast.Attribute) and n.func.attr == "tool"]
        assert tools and all(any(k.arg == "annotations" and ast.unparse(k.value) == "_READ_ONLY"
                                 for k in call.keywords) for call in tools)
        assert "readOnlyHint=True" in ast.unparse(tree)
