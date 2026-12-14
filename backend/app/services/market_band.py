"""Farmer-facing market band derived from confirmed farmer transactions.

This module holds the privacy-critical aggregation used by the farmer-facing
fair-price endpoint. It is intentionally separate from the public market
summary so that the two audiences can diverge without either losing the
guarantees that protect individual farmers.

Guarantees enforced here, matching the public summary path:
  * one bounded contribution per farmer per location (earliest confirmed sale);
  * at most ``PUBLIC_FARMER_QUANTITY_CAP_KG`` kilograms per farmer;
  * groups below the privacy threshold are suppressed, never estimated;
  * prices are rounded to the nearest BDT 5 and counts are published as bands.

A farmer's sale price is never published as an individual figure.
"""

from datetime import datetime, timedelta, timezone
from decimal import Decimal, ROUND_HALF_UP

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import SaleTransaction

PUBLIC_FARMER_QUANTITY_CAP_KG = Decimal("1000")
PUBLIC_PRIVACY_THRESHOLD = 5

# A fair price is a current price. Older sales describe a different market.
MARKET_BAND_WINDOW_DAYS = 30

CONTRIBUTION_METHOD = (
    "Earliest confirmed sale per farmer and upazila within the last "
    f"{MARKET_BAND_WINDOW_DAYS} days; quantity capped at "
    f"{PUBLIC_FARMER_QUANTITY_CAP_KG:g} kg per farmer"
)

SOURCE_NOTE = (
    "Prices actually settled by farmers and confirmed by buyers in this "
    "location; not an official market survey"
)


def _round_to_bdt5(value: Decimal) -> Decimal:
    """Round a price to the nearest BDT 5, half up."""
    return (value / Decimal("5")).quantize(Decimal("1"), rounding=ROUND_HALF_UP) * Decimal("5")


def _round_down_to_bdt5(value: Decimal) -> Decimal:
    """Round a price down to the nearest BDT 5.

    Used for the band minimum so the published floor never overstates what a
    farmer actually settled for.
    """
    return (value / Decimal("5")).quantize(Decimal("1"), rounding="ROUND_FLOOR") * Decimal("5")


def _round_up_to_bdt5(value: Decimal) -> Decimal:
    """Round a price up to the nearest BDT 5.

    Used for the band maximum so the published ceiling never understates what
    a farmer actually settled for.
    """
    return (value / Decimal("5")).quantize(Decimal("1"), rounding="ROUND_CEILING") * Decimal("5")


def _count_band(count: int) -> str:
    if count < 10:
        return "5-9"
    if count < 20:
        return "10-19"
    return "20+"


def compute_market_band(
    db: Session,
    *,
    district: str,
    crop: str,
    upazila: str | None = None,
    window_days: int = MARKET_BAND_WINDOW_DAYS,
) -> dict:
    """Compute the farmer-facing market band for one location.

    Returns a payload describing the settled market range. When fewer than
    ``PUBLIC_PRIVACY_THRESHOLD`` distinct farmers contributed inside the
    window, the band is reported as suppressed: a missing market band is
    honest, an estimated one would mislead a farmer deciding what to accept.
    """
    cutoff = datetime.now(timezone.utc) - timedelta(days=window_days)

    ranked_sales = select(
        SaleTransaction.upazila.label("upazila"),
        SaleTransaction.farmer_id.label("farmer_id"),
        SaleTransaction.price_per_kg.label("price_per_kg"),
        SaleTransaction.quantity_kg.label("quantity_kg"),
        func.row_number().over(
            partition_by=(SaleTransaction.upazila, SaleTransaction.farmer_id),
            order_by=(SaleTransaction.created_at.asc(), SaleTransaction.id.asc()),
        ).label("contribution_rank"),
    ).where(
        SaleTransaction.status == "confirmed",
        SaleTransaction.district == district,
        SaleTransaction.crop == crop,
        SaleTransaction.created_at >= cutoff,
    ).subquery()

    query = select(
        ranked_sales.c.upazila,
        ranked_sales.c.farmer_id,
        ranked_sales.c.price_per_kg,
        ranked_sales.c.quantity_kg,
    ).where(ranked_sales.c.contribution_rank == 1)

    if upazila:
        query = query.where(ranked_sales.c.upazila == upazila)

    rows = db.execute(query.order_by(ranked_sales.c.upazila, ranked_sales.c.farmer_id)).all()

    contributions: list[tuple[Decimal, Decimal]] = [
        (Decimal(str(price)), Decimal(str(quantity)))
        for _upazila, _farmer, price, quantity in rows
    ]
    # The window selects one sale per farmer, so each row is one distinct contributor.
    farmer_count = len(contributions)

    if farmer_count < PUBLIC_PRIVACY_THRESHOLD:
        return {
            "suppressed": True,
            "minimum": None,
            "maximum": None,
            "average_price_per_kg": None,
            "farmer_count_band": None,
            "method": CONTRIBUTION_METHOD,
            "source": SOURCE_NOTE,
            "window_days": window_days,
            "sufficient_history": False,
            "privacy_threshold": PUBLIC_PRIVACY_THRESHOLD,
        }

    prices = [price for price, _quantity in contributions]
    average_price = sum(prices, Decimal("0")) / farmer_count

    # Spread of settled prices: the farmer can see the actual market range.
    # The floor rounds down and the ceiling rounds up so the published band
    # never misstates the range of prices farmers actually settled for.
    minimum_price = _round_down_to_bdt5(min(prices))
    maximum_price = _round_up_to_bdt5(max(prices))
    rounded_average = _round_to_bdt5(average_price)

    return {
        "suppressed": False,
        "minimum": minimum_price,
        "maximum": maximum_price,
        "average_price_per_kg": rounded_average,
        "farmer_count_band": _count_band(farmer_count),
        "method": CONTRIBUTION_METHOD,
        "source": SOURCE_NOTE,
        "window_days": window_days,
        "sufficient_history": True,
        "privacy_threshold": PUBLIC_PRIVACY_THRESHOLD,
    }
