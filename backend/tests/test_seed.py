import pytest

from app import seed as seed_module


def test_synthetic_demo_seed_is_rejected_outside_development(monkeypatch):
    monkeypatch.setattr(seed_module.settings, "app_env", "production")

    with pytest.raises(RuntimeError, match="only when APP_ENV=development"):
        seed_module.seed()
