import csv
from datetime import date, timedelta
from decimal import Decimal
import hmac
import json
from statistics import median
from typing import Literal

from fastapi import APIRouter, Depends, File, Header, HTTPException, Query, UploadFile
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.db import get_db
from app.models import AuditEvent, User
from app.radar.config import lock_job, parameters
from app.radar.engine import ALERT_ENTITY, CALIBRATION, latest_events, market_indicators, neutral_note, pack, recompute, stored_alerts
from app.radar.indicators import alert_level
from app.radar.prices import fair_price, market_day, persist_points, price_points, read_csv
from app.schemas import PriceRangeResponse
from app.security import require_roles
from app.services.audit import record_event, verify_entity_chain

router = APIRouter()
MAX_CSV_BYTES = 2 * 1024 * 1024


def require_internal_key(key: str = Header(default="", alias="X-Internal-API-Key")) -> None:
    if not settings.internal_api_key:
        raise HTTPException(503, "Internal job key is not configured")
    if not hmac.compare_digest(key.encode(), settings.internal_api_key.encode()):
        raise HTTPException(401, "Valid internal API key is required")


@router.get("/prices/fair", response_model=PriceRangeResponse)
def fair(
    upazila: str = Query(min_length=2, max_length=80),
    district: str | None = Query(default=None, min_length=2, max_length=80),
    crop: str = Query(default="onion", min_length=2, max_length=80),
    as_of: date | None = Query(default=None, alias="date"),
    offer: Decimal | None = Query(default=None, ge=0, max_digits=12, decimal_places=2),
    db: Session = Depends(get_db),
):
    today = market_day()
    if as_of and not date(1900, 1, 1) <= as_of <= today:
        raise HTTPException(422, "Date must be between 1900 and today")
    return fair_price(db, crop, district, upazila, as_of or today, offer)


def _series_window(start: date | None, end: date | None) -> tuple[date, date]:
    today = market_day()
    end = end or today
    if start is None and date(1900, 1, 1) <= end <= today:
        start = max(date(1900, 1, 1), end - timedelta(days=29))
    if start is None or not date(1900, 1, 1) <= start <= end <= today or (end - start).days > 730:
        raise HTTPException(422, "Use an ordered date range of up to 731 days, ending today or earlier")
    return start, end


@router.get("/prices/series")
def series(
    district: str = Query(min_length=2, max_length=80),
    upazila: str | None = Query(default=None, min_length=2, max_length=80),
    crop: str = Query(default="onion", min_length=2, max_length=80),
    simulated: bool = False,
    start: date | None = None,
    end: date | None = None,
    level: Literal["farm_gate", "wholesale", "retail", "market"] | None = None,
    db: Session = Depends(get_db),
):
    start, end = _series_window(start, end)
    filters = dict(crop=crop, district=district, simulated=simulated)
    if upazila is not None:
        filters["upazila"] = upazila
    points = [point for point in price_points(db, start, end, **filters) if level is None or point.level == level]
    # Group prices by date, level, location and source. Public responses omit individual market labels.
    grouped = {}
    for point in points:
        grouped.setdefault((point.date, point.level, point.upazila, point.source), []).append(point)
    return {
        "crop": crop, "district": district, "simulated": simulated, "currency": "BDT", "unit": "kg",
        "updated_at": max((point.observed_at for point in points), default=None),
        "series": [{
            "date": day, "upazila": location, "level": item_level, "source": source,
            "price_low": str(median([point.price_low for point in rows])),
            "price_high": str(median([point.price_high for point in rows])),
            "price_per_kg": str(median([point.midpoint for point in rows])),
            "last_observed_at": max(point.observed_at for point in rows),
        } for (day, item_level, location, source), rows in sorted(grouped.items())],
    }


@router.post("/internal/ingest/run", dependencies=[Depends(require_internal_key)])
def ingest(file: UploadFile = File(), db: Session = Depends(get_db)):
    raw = file.file.read(MAX_CSV_BYTES + 1)
    if len(raw) > MAX_CSV_BYTES:
        raise HTTPException(413, "CSV is larger than 2 MiB")
    try:
        points = read_csv(raw, market_day())
        lock_job(db)
        inserted = persist_points(db, points)
        db.commit()
    except (ValueError, UnicodeError) as exc:
        db.rollback()
        raise HTTPException(422, str(exc)) from None
    except csv.Error:
        db.rollback()
        raise HTTPException(422, "Malformed CSV") from None
    return {"validated": len(points), "inserted": inserted, "unchanged": len(points) - inserted,
            "simulated": sum(point.simulated for point in points)}


@router.post("/internal/radar/run", dependencies=[Depends(require_internal_key)])
def run_radar(db: Session = Depends(get_db)):
    lock_job(db)
    response = recompute(db, market_day())
    db.commit()
    return response


@router.get("/alerts")
def alerts(
    simulated: bool | None = None,
    district: str | None = Query(default=None, max_length=80),
    level: Literal["yellow", "orange", "red"] | None = None,
    limit: int = Query(default=100, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
    _user: User = Depends(require_roles("moderator", "admin")),
):
    matches = [
        alert for alert in stored_alerts(db)
        if (simulated is None or alert["simulated"] == simulated)
        and (district is None or alert["district"] == district)
        and (level is None or alert["level"] == level)
    ]
    return {"alerts": matches[offset:offset + limit], "total": len(matches), "automated_decision": False}


@router.get("/alerts/{alert_id}/evidence")
def evidence(
    alert_id: str, db: Session = Depends(get_db), _user: User = Depends(require_roles("moderator", "admin")),
):
    results = stored_alerts(db, alert_id, include_cleared=True)
    if not results:
        raise HTTPException(404, "Alert not found")
    history = [
        {"id": event.id, "event": event.event_type, "recorded_at": event.occurred_at,
         "payload": json.loads(event.payload_json), "actor_id": event.actor_id,
         "previous_hash": event.previous_hash, "event_hash": event.event_hash}
        for event in db.scalars(select_alert_history(alert_id))
    ]
    return {**results[0], "history": history, "chain_valid": verify_entity_chain(db, ALERT_ENTITY, alert_id)}


def select_alert_history(alert_id: str):
    return select(AuditEvent).where(AuditEvent.entity_type == ALERT_ENTITY, AuditEvent.entity_id == alert_id).order_by(
        AuditEvent.occurred_at, AuditEvent.id,
    )


class Decision(BaseModel):
    decision: Literal["explained", "watch", "escalate"]
    note: str = Field(min_length=3, max_length=2000)


@router.post("/alerts/{alert_id}/decision")
def decide(
    alert_id: str, payload: Decision, db: Session = Depends(get_db),
    user: User = Depends(require_roles("moderator", "admin")),
):
    note = payload.note.strip()
    if len(note) < 3 or not neutral_note(note):
        raise HTTPException(422, "Use a neutral review note with at least three characters")
    lock_job(db)
    event = latest_events(db, alert_id=alert_id).first()
    if event is None:
        raise HTTPException(404, "Alert not found")
    if event.event_type == "radar_cleared":
        raise HTTPException(409, "This signal is no longer active")
    record_event(db, entity_type=ALERT_ENTITY, entity_id=alert_id, actor_id=user.id,
                 event_type="radar_decided", payload={"decision": payload.decision, "note": note})
    db.commit()
    return stored_alerts(db, alert_id)[0]


@router.get("/public/indicators")
def public_indicators(
    district: str = Query(min_length=2, max_length=80),
    upazila: str = Query(min_length=2, max_length=80),
    crop: str = Query(default="onion", min_length=2, max_length=80),
    simulated: bool = False,
    db: Session = Depends(get_db),
):
    today = market_day()
    points = price_points(db, today - timedelta(days=13), today, crop=crop, district=district,
                          upazila=upazila, simulated=simulated)
    config = parameters(db, "spread_ratio_limit", "price_velocity_limit", "buyer_hhi_limit")
    rules, matched = market_indicators(points, today, config)
    price_rules = rules[:2]
    return {
        "district": district, "upazila": upazila, "crop": crop, "simulated": simulated,
        "as_of": today, "matched_spread_date": matched, "updated_at": max((p.observed_at for p in points), default=None),
        "sources": sorted({point.source for point in points}), "uncertainty_note": CALIBRATION,
        "level": alert_level(price_rules) if any(rule.evaluated for rule in price_rules) else None,
        "indicators": [pack(rule) for rule in price_rules],
    }
