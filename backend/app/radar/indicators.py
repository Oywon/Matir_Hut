"""Deterministic screening rules. Missing evidence leaves a rule unevaluated."""

from collections.abc import Iterable
from dataclasses import dataclass
from datetime import date
from decimal import Decimal


@dataclass(frozen=True)
class Indicator:
    name: str
    value: Decimal | int | None
    threshold: Decimal | int | None
    fired: bool
    inputs: dict

    @property
    def evaluated(self) -> bool:
        return self.value is not None and self.threshold is not None


def _above(name, value, threshold, **inputs) -> Indicator:
    return Indicator(name, value, threshold, value is not None and threshold is not None and value > threshold, inputs)


def spread_index(farm_gate: Decimal | None, retail: Decimal | None, threshold: Decimal) -> Indicator:
    value = (retail - farm_gate) / farm_gate if farm_gate and retail is not None else None
    return _above("spread_index", value, threshold, farm_gate_per_kg=farm_gate, retail_per_kg=retail)


def lot_age(
    acquired: date, as_of: date, normal_days: int | None, purpose: str | None, storage_extra_days: int,
) -> Indicator:
    extra = storage_extra_days if purpose == "storage" else 0
    threshold = normal_days + extra if normal_days is not None else None
    return _above(
        "lot_age", (as_of - acquired).days, threshold, acquired_on=acquired,
        as_of=as_of, purpose=purpose, normal_storage_days=normal_days, storage_extra_days=extra,
    )


def release_gap(
    expected: date | None, released: date | None, as_of: date, remaining_kg: Decimal, threshold: int,
) -> Indicator:
    ending = released if remaining_kg == 0 else as_of
    gap = max(0, (ending - expected).days) if expected and ending else None
    return _above(
        "release_gap", gap, threshold, expected_release_date=expected, fully_released_on=released,
        as_of=as_of, remaining_kg=remaining_kg,
    )


def buyer_concentration(quantities: Iterable[Decimal], threshold: Decimal) -> Indicator:
    volumes = sorted(quantities)
    total = sum(volumes, Decimal(0))
    value = sum((volume * volume for volume in volumes), Decimal(0)) / (total * total) if total else None
    return _above("buyer_concentration", value, threshold, buyer_quantities_kg=volumes, total_kg=total)


def price_velocity(current: Decimal | None, previous: Decimal | None, threshold: Decimal) -> Indicator:
    value = (current - previous) / previous if previous and current is not None else None
    return _above("price_velocity", value, threshold, current_per_kg=current, previous_per_kg=previous)


def farmer_distress(price: Decimal | None, cost: Decimal | None) -> Indicator:
    return Indicator(
        "farmer_distress", price, cost, price is not None and cost is not None and price < cost,
        {"sale_price_per_kg": price, "cost_per_kg": cost},
    )


def alert_level(indicators: Iterable[Indicator]) -> str:
    return ("green", "yellow", "orange")[min(2, sum(indicator.fired for indicator in indicators))]


def holding_signals(days, total, buyer_volume, retail_ratio, age_limit, share_limit, ratio_limit):
    return [
        _above("lot_age", days, age_limit),
        _above("buyer_share", buyer_volume / total if total else None, share_limit),
        _above("retail_farm_ratio", retail_ratio, ratio_limit),
    ]


def holding_lens(days: int, released_days: list[int]) -> dict:
    from statistics import median

    if len(released_days) < 20:
        return {"available": False, "sample_size": len(released_days), "holding_days": days}
    middle = median(released_days)
    mad = median(abs(value - middle) for value in released_days)
    return {"available": True, "sample_size": len(released_days), "holding_days": days,
            "median": middle, "mad": mad, "robust_score": 0.6745 * (days - middle) / mad if mad else None,
            "distribution": sorted(released_days)}
