"""Replay completed DAM months and simulated stock with a one-month warning horizon."""

import csv
from collections import defaultdict
from datetime import date, timedelta
from decimal import Decimal
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.dates as mdates
import matplotlib.pyplot as plt

from app.radar.config import SETTINGS
from app.radar.indicators import alert_level, buyer_concentration, lot_age, price_velocity, release_gap, spread_index
from app.radar.synthetic import generate

DIRECTORY = Path(__file__).resolve().parent
SPIKE_THRESHOLD = Decimal("0.40")
DATA_BASIS = "DAM public price series + simulated lots"


def month_end(day: date) -> date:
    return (day.replace(day=28) + timedelta(days=4)).replace(day=1) - timedelta(days=1)


def replay() -> list[dict]:
    with (DIRECTORY / "dam_onion_monthly.csv").open(newline="") as source:
        prices = [
            (date.fromisoformat(row["date"]), Decimal(row["farm_gate_tk_per_quintal"]) / 100,
             Decimal(row["retail_tk_per_quintal"]) / 100)
            for row in csv.DictReader(source)
        ]
    last_day = month_end(prices[-1][0])
    _, lots = generate(last_day)
    oldest_day = last_day - timedelta(days=729)
    output = []
    for previous, observed, target in zip(prices, prices[1:], prices[2:]):
        issued, farm_gate, retail = observed
        as_of = month_end(issued)
        market = [
            spread_index(farm_gate, retail, Decimal(SETTINGS["spread_ratio_limit"].default)),
            price_velocity(retail, previous[2], Decimal(SETTINGS["price_velocity_limit"].default)),
        ]
        stock_score = None
        if as_of - timedelta(days=29) >= oldest_day:
            # All simulated records are replayed as of the month end. Future sales,
            # the outcome of future releases and future point values are excluded.
            active_rules = []
            buyer_volumes = defaultdict(Decimal)
            for lot in lots:
                if lot.sale_day > as_of:
                    continue
                if lot.sale_day >= as_of - timedelta(days=29):
                    buyer_volumes[lot.buyer] += lot.quantity_kg
                if lot.released and lot.released <= as_of:
                    continue
                active_rules.append(max(
                    lot_age(lot.sale_day, as_of, 30, lot.purpose, 15).fired,
                    release_gap(lot.expected, None, as_of, lot.quantity_kg, 7).fired,
                ))
            hhi = buyer_concentration(buyer_volumes.values(), Decimal(SETTINGS["buyer_hhi_limit"].default))
            stock_score = int(any(active_rules)) + int(hhi.fired)
        change = (target[2] - retail) / retail
        market_warning = alert_level(market) != "green"
        hybrid_warning = (market_warning or stock_score > 0) if stock_score is not None else None
        output.append({
            "data_basis": DATA_BASIS, "issued_month": issued.isoformat()[:7],
            "target_month": target[0].isoformat()[:7], "retail_bdt_per_kg": str(target[2]),
            "retail_change_pct": f"{change * 100:.2f}", "price_spike": change >= SPIKE_THRESHOLD,
            "price_only_warning": market_warning, "hybrid_warning": hybrid_warning,
            "simulated_stock_trigger_count": stock_score,
            "hybrid_lead_months": 1 if hybrid_warning and change >= SPIKE_THRESHOLD else None,
        })
    return output


def score(rows: list[dict], key: str) -> dict:
    covered = [row for row in rows if row[key] is not None]
    spikes = sum(row["price_spike"] for row in covered)
    true_warnings = sum(bool(row[key]) and row["price_spike"] for row in covered)
    non_spikes = len(covered) - spikes
    false_warnings = sum(bool(row[key]) and not row["price_spike"] for row in covered)
    return {
        "scenario": key, "months": len(covered), "spikes": spikes, "warnings_before_spike": true_warnings,
        "non_spike_months": non_spikes, "false_warnings": false_warnings,
        "false_alarm_rate": round(false_warnings / non_spikes, 4) if non_spikes else None,
        "lead_observation_months": 1 if true_warnings else None,
    }


def chart(rows: list[dict]) -> None:
    dates = [date.fromisoformat(row["target_month"] + "-01") for row in rows]
    prices = [float(row["retail_bdt_per_kg"]) for row in rows]
    hybrid_x = [day for day, row in zip(dates, rows) if row["hybrid_warning"]]
    hybrid_y = [price for price, row in zip(prices, rows) if row["hybrid_warning"]]
    spikes_x = [day for day, row in zip(dates, rows) if row["price_spike"]]
    spikes_y = [price for price, row in zip(prices, rows) if row["price_spike"]]
    fig, ax = plt.subplots(figsize=(9.2, 4.7))
    fig.patch.set_facecolor("#f8faf9")
    ax.set_facecolor("#f8faf9")
    fig.text(.115, .93, "Bangladesh onion price replay", weight="bold", size=17, color="#153327")
    fig.text(.115, .88, "DAM public price series + simulated lots  ·  markers shown in the target month", size=9.5)
    ax.plot(dates, prices, color="#12654c", linewidth=2, label="Published monthly retail price")
    ax.scatter(hybrid_x, hybrid_y, s=45, facecolors="#f8faf9", edgecolors="#355998", linewidths=1.4,
               zorder=3, label="Hybrid warning in previous month")
    ax.scatter(spikes_x, spikes_y, marker="^", s=43, color="#a65422", zorder=4,
               label="Retail increase ≥ 40%")
    hybrid_start = next(day for day, row in zip(dates, rows) if row["hybrid_warning"] is not None)
    ax.axvspan(hybrid_start, dates[-1], color="#e1eee9", alpha=.60, linewidth=0)
    ax.text(hybrid_start + timedelta(days=23), .97, "Hybrid coverage", transform=ax.get_xaxis_transform(),
            va="top", size=8, color="#364e43")
    ax.grid(axis="y", color="#c6d9cf", linewidth=.55)
    ax.set_axisbelow(True)
    ax.set_ylabel("BDT per kg")
    ax.xaxis.set_major_locator(mdates.YearLocator())
    ax.xaxis.set_major_formatter(mdates.DateFormatter("%Y"))
    for spine in ax.spines.values():
        spine.set_visible(False)
    ax.tick_params(length=0, colors="#364e43")
    fig.legend(loc="lower left", bbox_to_anchor=(.105, .04), ncol=3, frameon=False, fontsize=8)
    fig.subplots_adjust(left=.115, right=.97, top=.815, bottom=.19)
    fig.savefig(DIRECTORY / "warning-replay.png", dpi=180)
    plt.close(fig)


def write_csv(path: Path, rows: list[dict]) -> None:
    with path.open("w", newline="") as output:
        writer = csv.DictWriter(output, fieldnames=rows[0], lineterminator="\n")
        writer.writeheader()
        writer.writerows(rows)


if __name__ == "__main__":
    rows = replay()
    hybrid_period = [row for row in rows if row["hybrid_warning"] is not None]
    scores = [
        {**score(rows, "price_only_warning"), "period": "all observed months"},
        {**score(hybrid_period, "price_only_warning"), "period": "same months as hybrid"},
        {**score(rows, "hybrid_warning"), "period": "same months as hybrid"},
    ]
    write_csv(DIRECTORY / "results.csv", rows)
    write_csv(DIRECTORY / "summary.csv", scores)
    chart(rows)
