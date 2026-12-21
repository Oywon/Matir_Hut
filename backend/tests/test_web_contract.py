import ast
import json
from pathlib import Path

from app.core.errors import CODES, message_key
from app.safety import scan_text

ROOT = Path(__file__).resolve().parents[2]


def test_contract_tracks_error_messages_and_safety():
    codes = set(CODES.values()) | {"REQUEST_FAILED"}
    for path in (ROOT / "backend/app").rglob("*.py"):
        tree = ast.parse(path.read_text(encoding="utf-8"))
        for node in ast.walk(tree):
            if isinstance(node, ast.Call) and isinstance(node.func, ast.Name) and node.func.id == "Problem":
                codes.add(node.args[1].value)
    expected = {message_key(code) for code in codes}
    exceptions = json.loads((ROOT / "backend/app/safety/allowlist.yml").read_text(encoding="utf-8"))
    for language in ["bn", "en"]:
        strings = json.loads((ROOT / f"src/i18n/{language}.json").read_text(encoding="utf-8"))
        assert expected == {key for key in strings if key.startswith("errors.")}
        for key, value in strings.items():
            if f"{language}:{key}" not in exceptions:
                assert not [m for m in scan_text(value) if m["category"] == "accusation"], key


def test_data_map_matches_metadata():
    from app.core.db import Base

    lines = (ROOT / "docs/privacy/DATA_MAP.md").read_text(encoding="utf-8").splitlines()
    mapped = {}
    for line in lines:
        if line.startswith("| ") and not line.startswith("| Table "):
            name, fields, purpose, retention = [column.strip() for column in line.strip("|").split("|")]
            assert purpose and retention
            mapped[name] = set(fields.split())
    assert mapped == {table.name: set(table.c.keys()) for table in Base.metadata.tables.values()}


def test_problem_and_retry_contract(client):
    schema = client.get("/api/openapi.json").json()
    for path in ("/sales", "/lots/{transaction_id}/confirm", "/lots/{lot_id}/declare", "/transactions"):
        operation = schema["paths"]["/api/v1" + path]["post"]
        key = next(p for p in operation["parameters"] if p["name"].lower() == "idempotency-key")
        assert key["required"] is (path != "/transactions")
        assert "application/problem+json" in operation["responses"]["422"]["content"]
    assert "PublicConfig" in schema["components"]["schemas"]
    for path in ("/me/avatar", "/media/photos", "/moderation/cases/{case_id}/evidence-files"):
        body = schema["paths"]["/api/v1" + path]["post"]["requestBody"]
        ref = body["content"]["multipart/form-data"]["schema"]["$ref"]
        upload = schema["components"]["schemas"][ref.rsplit("/", 1)[-1]]
        assert upload["properties"]["file"]["format"] == "binary"
