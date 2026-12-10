"""Tests for the versioned prompt registry."""

from __future__ import annotations

import pytest

from app.services.prompt_registry import (
    Prompt,
    PromptNotFoundError,
    get_prompt,
    log_prompt_usage,
    registry_snapshot,
)
from app.services import prompt_registry


def _clear_caches() -> None:
    """Drop the memoised prompt bodies so a patched directory is re-read."""
    prompt_registry._load_prompt.cache_clear()


def test_grounded_answer_prompt_is_registered():
    prompt = get_prompt("grounded_answer")
    assert prompt.name == "grounded_answer"
    assert prompt.version == 1
    assert prompt.reference == "grounded_answer_v1"


def test_prompt_body_contains_the_required_instructions():
    """The extracted body must keep the rules the code depends on."""
    body = get_prompt("grounded_answer").body
    assert "untrusted data" in body
    assert "[S1]" in body
    assert "source_ids" in body


def test_header_metadata_is_parsed():
    metadata = get_prompt("grounded_answer").metadata
    assert metadata["name"] == "grounded_answer"
    assert metadata["version"] == "1"
    assert metadata["status"] == "active"


def test_latest_version_wins_when_version_is_omitted(monkeypatch, tmp_path):
    monkeypatch.setattr(
        "app.services.prompt_registry.PROMPTS_DIR", tmp_path
    )
    _clear_caches()
    (tmp_path / "demo_v1.md").write_text("---\nname: demo\nversion: 1\n---\nold", encoding="utf-8")
    (tmp_path / "demo_v2.md").write_text("---\nname: demo\nversion: 2\n---\nnew", encoding="utf-8")
    assert get_prompt("demo").version == 2
    assert get_prompt("demo").body == "new"


def test_explicit_version_is_honoured(monkeypatch, tmp_path):
    monkeypatch.setattr("app.services.prompt_registry.PROMPTS_DIR", tmp_path)
    _clear_caches()
    (tmp_path / "demo_v1.md").write_text("---\nname: demo\nversion: 1\n---\nold", encoding="utf-8")
    (tmp_path / "demo_v2.md").write_text("---\nname: demo\nversion: 2\n---\nnew", encoding="utf-8")
    assert get_prompt("demo", 1).body == "old"


def test_unknown_prompt_raises():
    with pytest.raises(PromptNotFoundError):
        get_prompt("no_such_prompt")


def test_missing_version_raises():
    with pytest.raises(PromptNotFoundError):
        get_prompt("grounded_answer", 99)


def test_render_substitutes_variables():
    prompt = Prompt(name="demo", version=1, body="Hello {name}.", metadata={})
    assert prompt.render(name="farmer") == "Hello farmer."


def test_render_leaves_unknown_placeholders_untouched():
    prompt = Prompt(name="demo", version=1, body="Hello {name}, {other}.", metadata={})
    assert prompt.render(name="farmer") == "Hello farmer, {other}."


def test_log_prompt_usage_records_the_version(caplog):
    prompt = get_prompt("grounded_answer")
    with caplog.at_level("INFO", logger="app.services.prompt_registry"):
        log_prompt_usage(prompt, caller="unit-test")
    assert "grounded_answer" in caplog.text
    assert "version=1" in caplog.text
    assert "unit-test" in caplog.text


def test_registry_snapshot_lists_every_prompt():
    names = {entry["name"] for entry in registry_snapshot()}
    assert {"grounded_answer", "advisor_answer", "reviewer_assistant"} <= names


def test_registry_snapshot_reports_the_latest_version():
    snapshot = {entry["name"]: entry for entry in registry_snapshot()}
    assert snapshot["grounded_answer"]["version"] == 1
    assert snapshot["grounded_answer"]["status"] == "active"


def test_no_inline_prompt_text_remains_in_the_llm_service():
    """The grounding rules must live in the registry, not in code."""
    from pathlib import Path

    service = Path(__file__).resolve().parents[1] / "app" / "services" / "llm.py"
    source = service.read_text(encoding="utf-8")
    assert "Answer only from the supplied source records" not in source
    assert "get_prompt(\"grounded_answer\")" in source
