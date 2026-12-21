from datetime import datetime, timedelta, timezone
from types import SimpleNamespace

import pytest
from app.progress import next_action

at = datetime(2026, 12, 20, tzinfo=timezone.utc)
lot = SimpleNamespace(id="first", created_at=at - timedelta(hours=30))
recent = SimpleNamespace(id="new", created_at=at - timedelta(hours=24))


@pytest.mark.parametrize(
    "role,state,expected",
    [
        ("farmer", {}, "view_price"),
        ("farmer", dict(viewed=True), "record_sale"),
        ("farmer", dict(pending=lot), "nudge_buyer"),
        ("farmer", dict(viewed=True, pending=lot, below=True), "nudge_buyer"),
        ("farmer", dict(pending=recent), "view_price"),
        ("farmer", dict(below=True, viewed=True), "review_price"),
        ("farmer", dict(below=True), "review_price"),
        ("buyer", dict(approval="pending", pending=lot), "await_approval"),
        ("buyer", dict(approval="rejected"), "await_approval"),
        ("buyer", dict(pending=lot, undeclared=lot), "confirm_sale"),
        ("buyer", dict(pending=recent), "confirm_sale"),
        ("buyer", dict(undeclared=lot, due=lot), "declare_stock"),
        ("buyer", dict(undeclared=lot), "declare_stock"),
        ("buyer", dict(due=lot), "review_stock"),
        ("buyer", {}, "clear"),
        ("moderator", dict(cases=3, approvals=1), "review_cases"),
        ("moderator", dict(approvals=1, posts=1), "review_approvals"),
        ("moderator", dict(posts=2), "review_posts"),
        ("moderator", dict(cases=0), "clear"),
        ("admin", dict(cases=3), "review_cases"),
        ("admin", dict(approvals=2), "review_approvals"),
        ("admin", {}, "clear"),
        ("authority", dict(cases=3), "view_summary"),
        ("consumer", dict(viewed=True), "view_district_prices"),
        ("buyer", dict(expired=True, pending=lot), "sign_in"),
        ("farmer", dict(expired=True), "sign_in"),
    ],
)
def test_actions(role, state, expected):
    user = SimpleNamespace(role=role, buyer_status=state.get("approval", "approved"))
    result = next_action(user, state, at)
    assert result["key"] == expected
    if expected == "review_cases":
        assert result["params"]["count"] == 3
    if expected == "confirm_sale":
        assert result["params"]["id"] == state["pending"].id


def test_production_refuses_simulation(client, monkeypatch):
    from app.core.config import settings
    from app.core.db import SessionLocal
    from app.core.provenance import check_production_data
    from app.models import ProductionCost

    with SessionLocal() as db:
        db.add(
            ProductionCost(
                crop="onion",
                district="Test",
                upazila="Test",
                cost_per_kg=30,
                margin_rate=0.1,
                range_rate=0.1,
                source_label="test",
                simulated=True,
            )
        )
        db.commit()
    monkeypatch.setattr(settings, "app_env", "production")
    with pytest.raises(RuntimeError, match="Production blocked"):
        check_production_data()
