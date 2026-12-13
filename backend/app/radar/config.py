from dataclasses import dataclass
from decimal import Decimal
import json

from sqlalchemy import select, text
from sqlalchemy.orm import Session

from app.models import RuntimeConfigRevision


@dataclass(frozen=True)
class Setting:
    minimum: str
    maximum: str
    whole: bool
    default: str | None


SETTINGS = {
    "fair_price_cost_weight": Setting("0", "1", False, "0.60"),
    "fair_price_amber_gap": Setting("0", "100", False, "3"),
    "spread_ratio_limit": Setting("0", "10", False, "0.50"),
    "normal_storage_days": Setting("1", "365", True, None),
    "declared_storage_extra_days": Setting("1", "365", True, "15"),
    "holding_age_multiplier": Setting("1", "10", False, "2"),
    "holding_buyer_share": Setting("0", "1", False, "0.25"),
    "holding_retail_ratio": Setting("1", "10", False, "2.2"),
    "release_gap_days": Setting("0", "365", True, "7"),
    "buyer_hhi_limit": Setting("0", "1", False, "0.40"),
    "price_velocity_limit": Setting("0", "10", False, "0.20"),
}


@dataclass(frozen=True)
class Parameter:
    value: Decimal | None
    version: int
    source: str
    placeholder: bool
    updated_at: str | None = None


def parameters(db: Session, *keys: str) -> dict[str, Parameter]:
    result = {
        key: Parameter(
            Decimal(SETTINGS[key].default) if SETTINGS[key].default is not None else None,
            0, "Pilot configuration" if SETTINGS[key].default is not None else "Awaiting DAE/BARI storage reference",
            key == "normal_storage_days",
        )
        for key in keys
    }
    rows = db.scalars(
        select(RuntimeConfigRevision).where(RuntimeConfigRevision.config_key.in_(keys))
        .order_by(RuntimeConfigRevision.config_key, RuntimeConfigRevision.version.desc())
    )
    seen = set()
    for row in rows:
        if row.config_key not in seen:
            result[row.config_key] = Parameter(
                Decimal(str(json.loads(row.value_json))), row.version, row.source_label,
                row.placeholder, row.created_at.isoformat(),
            )
            seen.add(row.config_key)
    return result


def lock_job(db: Session) -> None:
    """Serialize analytics writers, including retries against the same dataset."""
    if db.get_bind().dialect.name == "postgresql":
        db.execute(text("SELECT pg_advisory_xact_lock(728505109)"))
    else:
        db.execute(text("BEGIN IMMEDIATE"))
