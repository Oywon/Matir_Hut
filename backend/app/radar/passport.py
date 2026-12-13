from datetime import date, datetime
import hashlib
import hmac
import json
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Response
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.db import get_db
from app.models import AuditEvent, InventoryLot, SaleTransaction, User
from app.radar.prices import local_date
from app.security import current_user
from app.services.audit import first_broken_event, record_event

router = APIRouter()
SHARE_ENTITY = "public_passport"
STAGES = (
    ("harvested", "farmer", (), "transaction"),
    ("sold", "farmer", ("submitted", "sale_recorded"), "transaction"),
    ("confirmed", "buyer", ("buyer_confirmed",), "transaction"),
    ("declared", "buyer", ("inventory_declared",), "lot"),
    ("moved", "buyer", ("stock_release", "stock_released", "stock_sale", "stock_transfer", "stock_loss"), "lot"),
)


def _share_id(lot_id: str) -> str:
    digest = hmac.digest(settings.secret_key.encode(), f"public-passport:v1:{lot_id}".encode(), hashlib.sha256)
    return str(UUID(bytes=digest[:16]))


def _chain(db: Session, entity: str, entity_id: str) -> list[AuditEvent]:
    return list(db.scalars(select(AuditEvent).filter_by(entity_type=entity, entity_id=entity_id)
                           .order_by(AuditEvent.occurred_at, AuditEvent.id)))


def passport(db: Session, lot: InventoryLot, sale: SaleTransaction) -> dict:
    chains = {"transaction": _chain(db, "transaction", sale.id), "lot": _chain(db, "lot", lot.id)}
    verified = {key: bool(events) and first_broken_event(events) is None for key, events in chains.items()}
    simulated = sale.source == "simulated"
    stages = []
    for stage, role, kinds, chain in STAGES:
        event = next((event for event in chains[chain] if event.event_type in kinds), None)
        if event is None:
            stages.append({"stage": stage, "role": None, "time": None, "verified": None})
            continue
        timestamp = event.occurred_at
        if verified[chain]:
            payload = json.loads(event.payload_json)
            if simulated:
                timestamp = payload.get("fixture_date", timestamp)
            if stage == "sold":
                timestamp = payload.get("sale_date", timestamp)
        stages.append({"stage": stage, "role": role, "time": timestamp, "verified": verified[chain]})
    return {"simulated": simulated, "chain_verified": all(verified.values()), "stages": stages}


def _authorized(db: Session, lot: InventoryLot | None, user: User) -> tuple[InventoryLot, SaleTransaction]:
    if lot is None:
        raise HTTPException(404, "Lot passport not found")
    sale = db.get(SaleTransaction, lot.transaction_id)
    if user.role not in {"moderator", "admin"} and user.id not in {sale.farmer_id, sale.buyer_id}:
        raise HTTPException(404, "Lot passport not found")
    return lot, sale


def _private_passport(db: Session, lot: InventoryLot, sale: SaleTransaction) -> dict:
    code = _share_id(lot.id)
    shared = db.scalar(select(AuditEvent.id).filter_by(entity_type=SHARE_ENTITY, entity_id=code).limit(1))
    return {**passport(db, lot, sale), "lot_id": lot.id, "public_code": code if shared else None}


@router.get("/lots/{lot_id}/passport")
def get_passport(lot_id: str, db: Session = Depends(get_db), user: User = Depends(current_user)):
    return _private_passport(db, *_authorized(db, db.get(InventoryLot, lot_id), user))


@router.get("/transactions/{transaction_id}/passport")
def get_transaction_passport(transaction_id: str, db: Session = Depends(get_db),
                             user: User = Depends(current_user)):
    lot = db.scalar(select(InventoryLot).filter_by(transaction_id=transaction_id))
    return _private_passport(db, *_authorized(db, lot, user))


@router.post("/lots/{lot_id}/passport/share")
def share_passport(lot_id: str, db: Session = Depends(get_db), user: User = Depends(current_user)):
    lot, sale = _authorized(db, db.scalar(select(InventoryLot).filter_by(id=lot_id).with_for_update()), user)
    if user.id != lot.buyer_id:
        raise HTTPException(403, "Only the lot owner can publish its passport")
    # Acquire the owner write lock on SQLite as well as PostgreSQL.
    db.execute(update(InventoryLot).where(InventoryLot.id == lot.id).values(id=InventoryLot.id))
    code = _share_id(lot.id)
    if not _chain(db, SHARE_ENTITY, code):
        record_event(db, entity_type=SHARE_ENTITY, entity_id=code, actor_id=user.id,
                     event_type="passport_shared", payload={"lot_id": lot.id})
    db.commit()
    return {**passport(db, lot, sale), "lot_id": lot.id, "public_code": code}


@router.get("/public/passport/{code}")
def public_passport(code: UUID, response: Response, db: Session = Depends(get_db)):
    response.headers["Cache-Control"] = "private, no-store"
    response.headers["Referrer-Policy"] = "no-referrer"
    response.headers["X-Robots-Tag"] = "noindex, nofollow"
    chain = _chain(db, SHARE_ENTITY, str(code))
    if not chain or first_broken_event(chain):
        raise HTTPException(404, "Lot passport not found")
    lot_id = json.loads(chain[0].payload_json)["lot_id"]
    lot = db.get(InventoryLot, lot_id)
    if lot is None or not hmac.compare_digest(str(code), _share_id(lot.id)):
        raise HTTPException(404, "Lot passport not found")
    view = passport(db, lot, db.get(SaleTransaction, lot.transaction_id))
    stages = []
    previous = None
    for entry in view["stages"]:
        days = None
        if entry["time"] and entry["verified"]:
            stamp = entry["time"]
            current = local_date(datetime.fromisoformat(stamp)) if "T" in stamp else date.fromisoformat(stamp)
            days = max(0, (current - previous).days) if previous else None
            previous = current
        stages.append({"stage": entry["stage"], "verified": entry["verified"], "days_elapsed": days})
    return {"simulated": view["simulated"], "chain_verified": view["chain_verified"], "stages": stages}
