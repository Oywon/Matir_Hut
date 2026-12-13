from collections import defaultdict
from dataclasses import asdict
from datetime import date, datetime, timedelta
from decimal import Decimal
import json
import re
from statistics import median
import unicodedata

from fastapi.encoders import jsonable_encoder
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.models import AuditEvent, InventoryLot, ModerationCase, ProductionCost, SaleTransaction, StockMovement
from app.radar.config import SETTINGS, parameters
from app.radar.indicators import (
    alert_level, buyer_concentration, farmer_distress, holding_lens, holding_signals, lot_age,
    price_velocity, release_gap, spread_index,
)
from app.radar.prices import beginning, local_date, price_points, stable_id, utc
from app.services.audit import record_event

ALERT_ENTITY = "radar_alert"
NOTICE = "Unusual pattern, please review."
CALIBRATION = "Heuristic, not calibrated. Coverage depends on observations and confirmed lots."
REVIEW_CHECKS = [
    "Check whether transport delays, seasonality or a change in market coverage explain the pattern.",
    "Verify stock counts, storage purpose and whether release records are complete.",
]


def neutral_note(note: str) -> bool:
    normalized = unicodedata.normalize("NFKC", note).casefold()
    normalized = "".join(char for char in normalized if unicodedata.category(char) != "Cf")
    return not re.search(r"\b(?:guilt\w*|criminal\w*|hoarders?|fraud\w*|culprits?|offenders?)\b", normalized) and not any(
        word in normalized for word in ("অপরাধী", "দোষী", "মজুতদার", "দোষারোপকারী")
    )


def pack(indicator) -> dict:
    return jsonable_encoder({**asdict(indicator), "evaluated": indicator.evaluated},
                            custom_encoder={Decimal: str})


def market_indicators(points, as_of: date, config, quantities=()):
    current_start = as_of - timedelta(days=6)
    previous_start = current_start - timedelta(days=7)
    daily = defaultdict(list)
    for point in points:
        if previous_start <= point.date <= as_of:
            daily[(point.level, point.date)].append(point.midpoint)
    paired_dates = sorted(day for level, day in daily if level == "farm_gate" and day >= current_start
                          and ("retail", day) in daily)
    comparison_day = paired_dates[-1] if paired_dates else None
    farm = median(daily[("farm_gate", comparison_day)]) if comparison_day else None
    retail = median(daily[("retail", comparison_day)]) if comparison_day else None
    current_retail = [median(values) for (level, day), values in daily.items()
                      if level == "retail" and day >= current_start]
    previous_retail = [median(values) for (level, day), values in daily.items()
                       if level == "retail" and day < current_start]
    return [
        spread_index(farm, retail, config["spread_ratio_limit"].value),
        price_velocity(median(current_retail) if current_retail else None,
                       median(previous_retail) if previous_retail else None, config["price_velocity_limit"].value),
        buyer_concentration(quantities, config["buyer_hhi_limit"].value),
    ], comparison_day


def build_signals(db: Session, as_of: date) -> list[dict]:
    config = parameters(db, *(key for key in SETTINGS if not key.startswith("fair_price_")))
    config_used = {key: asdict(value) for key, value in config.items()}
    end = beginning(as_of + timedelta(days=1))
    fortnight = as_of - timedelta(days=13)
    recent_start = beginning(as_of - timedelta(days=29))
    groups = defaultdict(list)
    for point in price_points(db, fortnight, as_of):
        groups[point.group].append(point)
    released = select(
        StockMovement.lot_id, func.max(StockMovement.created_at).label("last_release"),
        func.sum(StockMovement.quantity_kg).label("released_kg"),
    ).where(StockMovement.movement_type == "release", StockMovement.created_at < end).group_by(StockMovement.lot_id).subquery()
    lots = db.execute(
        select(InventoryLot, SaleTransaction, released.c.last_release, released.c.released_kg)
        .join(SaleTransaction, SaleTransaction.id == InventoryLot.transaction_id)
        .outerjoin(released, released.c.lot_id == InventoryLot.id)
        .where(
            SaleTransaction.status == "confirmed", InventoryLot.created_at < end, SaleTransaction.sale_date < end,
            or_(InventoryLot.remaining_quantity_kg > 0, released.c.last_release >= recent_start,
                SaleTransaction.sale_date >= recent_start),
        )
    ).all()
    costs = {
        (item.crop, item.district, item.upazila, item.simulated): item
        for item in db.scalars(select(ProductionCost))
    }
    volumes = defaultdict(lambda: defaultdict(Decimal))
    farmers = defaultdict(set)
    signals = []
    stock = defaultdict(lambda: defaultdict(Decimal))
    histories = defaultdict(list)
    for lot, sale, last_release, released_kg in lots:
        simulated = sale.source == "simulated"
        if lot.remaining_quantity_kg > 0:
            stock[(sale.crop, sale.district, simulated)][sale.buyer_id] += lot.remaining_quantity_kg
    # Compare with completed releases from prior occurrences of the same season.
    historic = db.execute(
        select(SaleTransaction.crop, SaleTransaction.district, SaleTransaction.upazila, SaleTransaction.source,
               SaleTransaction.sale_date, released.c.last_release)
        .join(InventoryLot, InventoryLot.transaction_id == SaleTransaction.id)
        .join(released, released.c.lot_id == InventoryLot.id)
        .where(SaleTransaction.status == "confirmed", SaleTransaction.sale_date < beginning(date(as_of.year, 1, 1)),
               released.c.released_kg == InventoryLot.original_quantity_kg)
    )
    for crop, district, upazila, source, sale_date, last_release in historic:
        acquired = local_date(sale_date)
        histories[(crop, district, upazila, source == "simulated", (acquired.month - 1) // 3)].append(
            (local_date(last_release) - acquired).days
        )
    ratios = {}
    for group, points in groups.items():
        market_rules, _ = market_indicators(points, as_of, config)
        spread = market_rules[0].value
        ratios[group] = spread + 1 if spread is not None else None

    def add_signal(group, subject, rules, priority=None, **details):
        level = ("orange" if priority == "high" else "yellow") if priority else alert_level(rules)
        if level == "green":
            return
        crop, district, upazila, simulated = group
        signals.append(jsonable_encoder({
            "id": stable_id("alert", *group, subject), "level": level, "crop": crop,
            "district": district, "upazila": upazila, "simulated": simulated, "as_of": as_of,
            "scope": "lot" if subject != "market" else "market",
            "explanation": NOTICE, "requires_human_review": True, "uncertainty_note": CALIBRATION,
            "calibrated": False, "priority": priority,
            "checks": REVIEW_CHECKS, "configuration": config_used, "indicators": [pack(rule) for rule in rules],
            **details,
        }, custom_encoder={Decimal: str}))

    for lot, sale, last_release, released_kg in lots:
        group = sale.crop, sale.district, sale.upazila, sale.source == "simulated"
        if sale.sale_date and local_date(sale.sale_date) >= local_date(recent_start):
            volumes[group][sale.buyer_id] += sale.quantity_kg
            farmers[group].add(sale.farmer_id)
        normal = config["normal_storage_days"].value
        cost = costs.get(group)
        complete_release = last_release is not None and released_kg == lot.original_quantity_kg
        expected = local_date(lot.expected_release_date) if lot.expected_release_date else None
        acquired = local_date(sale.sale_date)
        release = local_date(last_release) if complete_release else None
        rules = [
            lot_age(acquired, as_of, int(normal) if normal is not None else None, lot.purpose,
                    int(config["declared_storage_extra_days"].value))
            if lot.remaining_quantity_kg > 0 else lot_age(acquired, release or as_of, None, lot.purpose, 0),
            release_gap(expected, release, as_of, lot.remaining_quantity_kg, int(config["release_gap_days"].value)),
            farmer_distress(sale.price_per_kg if local_date(sale.sale_date) >= local_date(recent_start) else None,
                            cost.cost_per_kg if cost else None),
        ]
        if lot.remaining_quantity_kg > 0:
            days = (as_of - acquired).days
            buyer_stock = stock[(sale.crop, sale.district, group[3])]
            holding = holding_signals(
                days, sum(buyer_stock.values()), buyer_stock[sale.buyer_id], ratios.get(group),
                normal * config["holding_age_multiplier"].value if normal is not None else None,
                config["holding_buyer_share"].value, config["holding_retail_ratio"].value,
            )
            count = sum(rule.fired for rule in holding)
            if count >= 2:
                baseline = histories[(*group, (acquired.month - 1) // 3)]
                add_signal(group, lot.id, holding, priority="high" if count == 3 else "normal",
                           lot_id=lot.id, transaction_id=sale.id, holding_lens=holding_lens(days, baseline),
                           sources=["Buyer-confirmed lot ledger", "Paired retail and farm-gate observations"],
                           cost_version=None)
                continue
            # Preserve operational alerts for overdue releases and below-cost
            # sales without creating an alert for holding time alone.
            if not any(rule.fired for rule in rules[1:]):
                continue
        add_signal(group, lot.id, rules, lot_id=lot.id, transaction_id=sale.id,
                   sources=sorted({"Buyer-confirmed lot ledger", *([cost.source_label] if cost else [])}),
                   cost_version=cost.version if cost is not None else None)
    for group in groups.keys() | volumes.keys():
        points = groups[group]
        rules, day = market_indicators(
            points, as_of, config,
            volumes[group].values() if len(farmers[group]) >= 5 else (),
        )
        add_signal(group, "market", rules, matched_spread_date=day, distinct_farmers=len(farmers[group]),
                   sources=sorted({point.source for point in points} |
                                  ({"Buyer-confirmed lot ledger"} if volumes[group] else set())))
    return sorted(signals, key=lambda item: item["id"])


def latest_events(db: Session, *, alert_id: str | None = None, snapshots_only: bool = False):
    query = select(
        AuditEvent.id,
        func.row_number().over(
            partition_by=AuditEvent.entity_id, order_by=(AuditEvent.occurred_at.desc(), AuditEvent.id.desc())
        ).label("position"),
    ).where(AuditEvent.entity_type == ALERT_ENTITY)
    if alert_id is not None:
        query = query.where(AuditEvent.entity_id == alert_id)
    if snapshots_only:
        query = query.where(AuditEvent.event_type.in_(("radar_detected", "radar_updated")))
    ranked = query.subquery()
    return db.scalars(select(AuditEvent).join(ranked, AuditEvent.id == ranked.c.id)
                      .where(ranked.c.position == 1).order_by(AuditEvent.occurred_at.desc(), AuditEvent.id.desc()))


def _signal_signature(alert: dict) -> tuple:
    return (
        tuple(rule["name"] for rule in alert["indicators"] if rule["fired"]),
        tuple((key, item["version"]) for key, item in sorted(alert["configuration"].items())),
        alert.get("cost_version"),
    )


def recompute(db: Session, as_of: date) -> dict:
    active = {item["id"]: item for item in build_signals(db, as_of)}
    previous = {event.entity_id: event for event in latest_events(db)}
    snapshots = {event.entity_id: json.loads(event.payload_json) for event in latest_events(db, snapshots_only=True)}
    created = updated = 0
    for key, item in active.items():
        old = previous.get(key)
        if old is None or old.event_type == "radar_cleared":
            kind = "radar_detected"
            created += 1
        elif _signal_signature(snapshots[key]) != _signal_signature(item):
            kind = "radar_updated"
            updated += 1
        else:
            continue
        record_event(db, entity_type=ALERT_ENTITY, entity_id=key, actor_id=None, event_type=kind, payload=item)
    for key in previous.keys() - active.keys():
        if previous[key].event_type != "radar_cleared":
            record_event(db, entity_type=ALERT_ENTITY, entity_id=key, actor_id=None,
                         event_type="radar_cleared", payload={"as_of": as_of.isoformat()})
    return {
        "evaluated_on": as_of, "created": created, "updated": updated, "active": len(active),
        "active_by_screening_level": {level: sum(item["level"] == level for item in active.values())
                                      for level in ("yellow", "orange")},
    }


def stored_alerts(db: Session, alert_id: str | None = None, include_cleared: bool = False) -> list[dict]:
    states = {event.entity_id: event for event in latest_events(db, alert_id=alert_id)
              if include_cleared or event.event_type != "radar_cleared"}
    snapshots = [(event, json.loads(event.payload_json))
                 for event in latest_events(db, alert_id=alert_id, snapshots_only=True)
                 if event.entity_id in states]
    transactions = [alert["transaction_id"] for _, alert in snapshots if alert["scope"] == "lot"]
    cases = {}
    for start in range(0, len(transactions), 500):
        for case in db.scalars(select(ModerationCase).where(
            ModerationCase.transaction_id.in_(transactions[start:start + 500]),
            ModerationCase.source == "radar", ModerationCase.reviewed_at.is_not(None),
        )):
            cases[case.transaction_id] = case
    case_decisions = {"dismissed": "explained", "needs_more_information": "watch", "upheld": "escalate"}
    alerts = []
    for event, alert in snapshots:
        state = states[event.entity_id]
        decision = json.loads(state.payload_json) if state.event_type == "radar_decided" else None
        case = cases.get(alert.get("transaction_id"))
        if (case and case.decision in case_decisions and state.event_type != "radar_cleared"
                and utc(case.reviewed_at) > datetime.fromisoformat(state.occurred_at)):
            decision = {"decision": case_decisions[case.decision], "note": case.decision_reason, "case_id": case.id}
        status = decision["decision"] if decision else "open"
        if status == "escalate":
            alert["level"] = "red"
        if state.event_type == "radar_cleared":
            status = "cleared"
        alerts.append({**alert, "created_at": event.occurred_at, "decision": decision, "status": status})
    return sorted(alerts, key=lambda alert: (alert["level"] != "red", alert.get("priority") != "high"))


def lot_alert(db: Session, lot: InventoryLot, sale: SaleTransaction) -> dict | None:
    alert_id = stable_id("alert", sale.crop, sale.district, sale.upazila, sale.source == "simulated", lot.id)
    return next(iter(stored_alerts(db, alert_id, include_cleared=True)), None)


def queue_flags(db: Session) -> list[dict]:
    alerts = [alert for alert in stored_alerts(db) if alert["status"] != "explained"]
    transactions = [alert["transaction_id"] for alert in alerts if alert["scope"] == "lot"]
    cases = {}
    for start in range(0, len(transactions), 500):
        cases.update(db.execute(select(ModerationCase.transaction_id, ModerationCase.id).where(
            ModerationCase.transaction_id.in_(transactions[start:start + 500])
        )).all())
    return [{
        "type": "radar_signal",
        "entity_type": "transaction" if alert["scope"] == "lot" else "market",
        "entity_id": alert.get("transaction_id", alert["id"]),
        "moderation_case_id": cases.get(alert.get("transaction_id")),
        "alert_id": alert["id"], "level": alert["level"], "district": alert["district"],
        "created_at": alert["created_at"], "status": alert["status"], "sources": alert["sources"],
        "upazila": alert["upazila"], "simulated": alert["simulated"],
        "priority": alert.get("priority"), "holding_lens": alert.get("holding_lens"), "calibrated": False,
        "explanation": NOTICE, "indicators": alert["indicators"], "requires_human_review": True,
    } for alert in alerts]
