from threading import Lock
from time import monotonic

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models import FeatureFlag

_lock = Lock()
_loaded_at = float("-inf")
_overrides: dict[str, bool] = {}


def get_flags(db: Session, *, now: float | None = None) -> dict[str, bool]:
    global _loaded_at, _overrides
    defaults = {
        "VOICE_SERVER_STT": settings.feature_voice_server_stt,
        "SMS_ENABLED": settings.feature_sms,
        "COMMUNITY_ENABLED": settings.feature_community,
        "BUYER_APPROVAL_REQUIRED": settings.buyer_approval_required,
    }
    with _lock:
        instant = monotonic() if now is None else now
        if not 0 <= instant - _loaded_at < 30:
            _overrides = {flag.key: flag.enabled for flag in db.scalars(select(FeatureFlag))
                          if flag.key in defaults}
            _loaded_at = instant
        return defaults | _overrides
