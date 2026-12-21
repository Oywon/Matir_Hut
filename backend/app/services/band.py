from decimal import Decimal


def band(cost):
    base = cost.cost_per_kg * (Decimal("1") + cost.margin_rate)
    return tuple(
        (base * (Decimal("1") + direction * cost.range_rate)).quantize(Decimal("0.01"))
        for direction in (-1, 1)
    )
