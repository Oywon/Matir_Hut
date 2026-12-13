from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")


def price_band(midpoint: Decimal, range_rate: Decimal) -> tuple[Decimal, Decimal]:
    minimum = (midpoint * (1 - range_rate)).quantize(CENT, rounding=ROUND_HALF_UP)
    maximum = (midpoint * (1 + range_rate)).quantize(CENT, rounding=ROUND_HALF_UP)
    return minimum, maximum


def offer_comparison(minimum: Decimal, offer: Decimal, amber_limit: Decimal) -> dict:
    gap = max(Decimal(0), minimum - offer)
    return {
        "status": "green" if gap == 0 else "amber" if gap <= amber_limit else "red",
        "gap_bdt_per_ton": gap * 1000,
        "amber_limit_bdt_per_kg": amber_limit,
    }
