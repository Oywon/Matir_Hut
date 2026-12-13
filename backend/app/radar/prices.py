"""Source-separated daily price observations and fair-price guidance."""

from collections import defaultdict
import csv
from dataclasses import dataclass
from datetime import date, datetime, time, timedelta, timezone
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
import io
import json
from statistics import median
from uuid import NAMESPACE_URL, uuid5
from zoneinfo import ZoneInfo

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import MarketObservation, ProductionCost
from app.radar.config import parameters
from app.radar.calculations import offer_comparison, price_band
from app.schemas import OnionTrendPoint, OnionTrendResponse, PriceRangeResponse

MARKET_PREFIX = "[series]"
LEVELS = ("farm_gate", "wholesale", "retail")
COLUMNS = ("date", "crop", "district", "upazila", "market", "level", "price_low", "price_high", "unit", "source", "is_simulated")
UNITS_KG = {"kg": Decimal(1), "maund": Decimal("37.324"), "tonne": Decimal(1000), "quintal": Decimal(100)}
BN_DIGITS = str.maketrans("০১২৩৪৫৬৭৮৯", "0123456789")
CENT = Decimal("0.01")
DHAKA = ZoneInfo("Asia/Dhaka")


def market_day() -> date:
    return datetime.now(DHAKA).date()


def utc(value: datetime) -> datetime:
    return value if value.tzinfo else value.replace(tzinfo=timezone.utc)


def beginning(day: date) -> datetime:
    return datetime.combine(day, time.min, DHAKA).astimezone(timezone.utc)


def local_date(value: datetime) -> date:
    return utc(value).astimezone(DHAKA).date()


def stable_id(kind: str, *values) -> str:
    return str(uuid5(NAMESPACE_URL, "swachchhohat/" + kind + "/" + json.dumps(values, separators=(",", ":"))))


@dataclass(frozen=True)
class PricePoint:
    date: date
    crop: str
    district: str
    upazila: str
    market: str
    level: str
    price_low: Decimal
    price_high: Decimal
    source: str
    simulated: bool
    observed_at: datetime | None = None

    @property
    def midpoint(self) -> Decimal:
        return (self.price_low + self.price_high) / 2

    @property
    def key(self) -> tuple:
        return (self.date.isoformat(), self.crop, self.district, self.upazila, self.market, self.level, self.source, self.simulated)

    @property
    def group(self) -> tuple:
        return self.crop, self.district, self.upazila, self.simulated


def read_csv(raw: bytes, as_of: date) -> list[PricePoint]:
    points: dict[tuple, PricePoint] = {}
    reader = csv.DictReader(io.StringIO(raw.decode("utf-8-sig"), newline=""), strict=True)
    if reader.fieldnames is None or sorted(reader.fieldnames) != sorted(COLUMNS):
        raise ValueError("CSV must contain these columns: " + ", ".join(COLUMNS))
    for number, row in enumerate(reader, 2):
        try:
            if number > 10001:
                raise ValueError("CSV supports up to 10,000 rows")
            if None in row or any(value is None for value in row.values()):
                raise ValueError("unexpected number of columns")
            row = {key: value.strip() for key, value in row.items()}
            iso_day = row["date"].translate(BN_DIGITS)
            day = date.fromisoformat(iso_day)
            if day.isoformat() != iso_day:
                raise ValueError("date must use YYYY-MM-DD")
            if day > as_of or day.year < 1900:
                raise ValueError("date must be between 1900 and today")
            for key, limit in (("crop", 80), ("district", 80), ("upazila", 80), ("market", 92), ("source", 160)):
                value = row[key]
                if not 2 <= len(value) <= limit or not value.isprintable():
                    raise ValueError(f"{key} must contain 2–{limit} printable characters")
            level, unit, simulated = (row[key].lower() for key in ("level", "unit", "is_simulated"))
            if level not in LEVELS or unit not in UNITS_KG or simulated not in {"true", "false"}:
                raise ValueError("invalid level, unit or is_simulated value")
            low, high = (Decimal(row[key].translate(BN_DIGITS)) / UNITS_KG[unit] for key in ("price_low", "price_high"))
            if not low.is_finite() or not high.is_finite() or not 0 < low <= high < Decimal("10000000000"):
                raise ValueError("expected finite positive prices with low ≤ high")
            low, high = (amount.quantize(CENT, rounding=ROUND_HALF_UP) for amount in (low, high))
            if low == 0 or high >= Decimal("10000000000"):
                raise ValueError("normalized price is outside the storage range")
            point = PricePoint(day, row["crop"].lower(), row["district"], row["upazila"], row["market"],
                               level, low, high, row["source"], simulated == "true")
            if point.key in points and points[point.key] != point:
                raise ValueError("conflicting prices for the same source, market, day and level")
            points[point.key] = point
        except (ValueError, InvalidOperation, OverflowError) as exc:
            raise ValueError(f"Row {number}: {exc}") from None
    if not points:
        raise ValueError("CSV contains no price rows")
    return list(points.values())


def persist_points(db: Session, points: list[PricePoint]) -> int:
    # The current observation schema stores a single price per row. Keep both
    # endpoints in one transaction with stable IDs, so reimports are idempotent.
    entries = [
        (stable_id("price", *point.key, bound), point, bound, amount)
        for point in points
        for bound, amount in (("low", point.price_low), ("high", point.price_high))
    ]
    existing = {}
    for start in range(0, len(entries), 500):
        ids = [entry[0] for entry in entries[start:start + 500]]
        existing.update(db.execute(select(MarketObservation.id, MarketObservation.price_per_kg)
                                   .where(MarketObservation.id.in_(ids))).all())
    for row_id, point, bound, amount in entries:
        if row_id in existing:
            if existing[row_id] != amount:
                raise ValueError(f"Conflicting existing price for {point.market} on {point.date} ({point.level})")
            continue
        db.add(MarketObservation(
            id=row_id, crop=point.crop, district=point.district, upazila=point.upazila,
            market=f"{MARKET_PREFIX}{point.level}:{bound}:{point.market}", price_per_kg=amount,
            source_label=point.source, simulated=point.simulated, observed_at=beginning(point.date),
        ))
    return sum(low[0] not in existing or high[0] not in existing for low, high in zip(entries[::2], entries[1::2]))


def price_points(db: Session, start: date, end: date, **filters) -> list[PricePoint]:
    grouped = {}
    points = []
    query = select(MarketObservation).filter_by(**filters).where(
        MarketObservation.observed_at >= beginning(start),
        MarketObservation.observed_at < beginning(end + timedelta(days=1)),
    ).order_by(MarketObservation.observed_at, MarketObservation.id)
    for row in db.scalars(query):
        day = local_date(row.observed_at)
        fields = day, row.crop, row.district, row.upazila
        if row.market.startswith(MARKET_PREFIX):
            parts = row.market[len(MARKET_PREFIX):].split(":", 2)
            if len(parts) != 3 or parts[0] not in LEVELS or parts[1] not in {"low", "high"}:
                continue
            level, bound, market = parts
            key = (*fields, market, level, row.source_label, row.simulated)
            grouped.setdefault(key, {})[bound] = row.price_per_kg
        else:
            points.append(PricePoint(*fields, row.market, "market", row.price_per_kg, row.price_per_kg,
                                     row.source_label, row.simulated, utc(row.observed_at)))
    for key, bounds in grouped.items():
        if "low" in bounds and "high" in bounds:
            day, crop, district, upazila, market, level, source, simulated = key
            points.append(PricePoint(day, crop, district, upazila, market, level, bounds["low"], bounds["high"],
                                     source, simulated, beginning(day)))
    return sorted(points, key=lambda item: (item.date, item.observed_at, item.key), reverse=True)


def onion_trend(db: Session, as_of: date) -> OnionTrendResponse:
    start = as_of - timedelta(days=13)
    observations = [
        point for point in price_points(db, start, as_of, crop="onion", district="Faridpur")
        if point.level in {"farm_gate", "market"}
    ]
    if not observations:
        return OnionTrendResponse(start_date=start, end_date=as_of, points=[])

    simulated = all(point.simulated for point in observations)
    observations = [point for point in observations if point.simulated == simulated]
    level = "farm_gate" if any(point.level == "farm_gate" for point in observations) else "market"

    market_prices: dict[date, dict[tuple[str, str], list[Decimal]]] = defaultdict(lambda: defaultdict(list))
    for point in observations:
        if point.level == level:
            market_prices[point.date][point.upazila, point.market].append(point.midpoint)

    return OnionTrendResponse(
        start_date=start,
        end_date=as_of,
        price_level=level,
        simulated=simulated,
        points=[
            OnionTrendPoint(
                date=day,
                price_per_kg=median([median(prices) for prices in markets.values()]).quantize(CENT, rounding=ROUND_HALF_UP),
            )
            for day, markets in sorted(market_prices.items())
        ],
    )


def fair_price(
    db: Session, crop: str, district: str | None, upazila: str, as_of: date,
    offer: Decimal | None = None,
) -> PriceRangeResponse:
    query = select(ProductionCost).filter_by(crop=crop, upazila=upazila)
    if district is not None:
        query = query.filter_by(district=district)
    configs = db.scalars(query.limit(2)).all()
    if not configs:
        raise HTTPException(404, "No price calculation inputs are available for this location")
    if len(configs) > 1:
        raise HTTPException(422, "Provide a district to disambiguate this upazila")
    config = configs[0]
    config_values = parameters(db, "fair_price_cost_weight", "fair_price_amber_gap")
    weight = config_values["fair_price_cost_weight"]
    points = price_points(db, as_of - timedelta(days=29), as_of, crop=crop, district=config.district,
                          upazila=upazila, simulated=config.simulated)
    market_points = [point for point in points if point.level == "farm_gate"]
    if not market_points:
        market_points = [point for point in points if point.level == "market"]
    # Use one observation per market on the most recent available date.
    latest = market_points[0].date if market_points else None
    markets = {}
    for point in market_points:
        if point.date == latest:
            markets.setdefault(point.market, []).append(point)
    market_median = median([median([point.midpoint for point in rows]) for rows in markets.values()]) if markets else None
    cost_plus = config.cost_per_kg * (1 + config.margin_rate)
    cost_weight = weight.value if market_median is not None else Decimal(1)
    mid = cost_weight * cost_plus + (1 - cost_weight) * (market_median or Decimal(0))
    minimum, maximum = price_band(mid, config.range_rate)
    updates = [utc(config.updated_at), *(point.observed_at for rows in markets.values() for point in rows)]
    if weight.updated_at and market_median is not None:
        updates.append(utc(datetime.fromisoformat(weight.updated_at)))
    note = "Screening guidance based on available inputs. The cost configuration is the current version, including for historical requests."
    if market_median is None:
        note += " No matching local observation in the last 30 days. Range uses cost and margin only."
    if config.simulated:
        note += " All inputs are simulated."
    return PriceRangeResponse(
        crop=crop, district=config.district, upazila=upazila,
        minimum=minimum, maximum=maximum,
        components={
            "production_cost_per_kg": config.cost_per_kg,
            "transport_per_kg": None, "storage_loss_per_kg": None,
            "margin_per_kg": cost_plus - config.cost_per_kg,
            "local_reference_per_kg": market_median,
            "cost_weight": cost_weight, "reference_weight": 1 - cost_weight,
            "range_rate": config.range_rate, "unrounded_midpoint": mid,
        },
        provenance={"source": "rules", "formula_version": "v1", "data_date": latest or local_date(config.updated_at),
                    "simulated": config.simulated},
        weighted_contributions={
            "cost": config.cost_per_kg * cost_weight,
            "margin": (cost_plus - config.cost_per_kg) * cost_weight,
            "reference": (market_median or Decimal(0)) * (1 - cost_weight),
            "cost_plus_margin": cost_plus * cost_weight,
        },
        offer_comparison=offer_comparison(minimum, offer, config_values["fair_price_amber_gap"].value)
        if offer is not None else None,
        production_cost_per_kg=config.cost_per_kg,
        methodology=(
            "Blend cost plus margin with the latest local market median, then apply the configured range."
            if market_median is not None else "Apply the configured range to production cost plus margin."
        ),
        source_label=config.source_label, simulated=config.simulated,
        updated_at=max(updates),
        market_observations=[
            {"market": point.market, "price_per_kg": point.midpoint, "source": point.source,
             "observed_at": point.observed_at, "simulated": point.simulated, "level": point.level}
            for rows in markets.values() for point in rows
        ],
        midpoint=mid.quantize(CENT, rounding=ROUND_HALF_UP), as_of=as_of,
        uncertainty_note=note,
        inputs={
            "cost_per_kg": {"value": config.cost_per_kg, "source": config.source_label, "version": config.version},
            "margin": {"value": config.margin_rate, "source": config.source_label, "version": config.version},
            "band": {"value": config.range_rate, "source": config.source_label, "version": config.version},
            "cost_weight": {"value": cost_weight, "configured_value": weight.value, "source": weight.source,
                            "version": weight.version},
            "market_weight": {"value": 1 - cost_weight, "source": "Complement of the effective cost weight"},
            "local_market_median": {"value": market_median, "date": latest,
                                    "sources": sorted({point.source for rows in markets.values() for point in rows})},
        },
    )
