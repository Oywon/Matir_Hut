import hashlib
import json
from datetime import datetime, timedelta, timezone
from itertools import groupby
from typing import Any

from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.models import AuditEvent


def _canonical_event(
    entity_type: str,
    entity_id: str,
    actor_id: str | None,
    event_type: str,
    occurred_at: str,
    payload: dict[str, Any],
    previous_hash: str,
) -> str:
    return json.dumps(
        {
            "actor_id": actor_id,
            "entity_id": entity_id,
            "entity_type": entity_type,
            "event_type": event_type,
            "occurred_at": occurred_at,
            "payload": payload,
            "previous_hash": previous_hash,
        },
        sort_keys=True,
        separators=(",", ":"),
        ensure_ascii=True,
    )


def record_event(
    db: Session,
    *,
    entity_type: str,
    entity_id: str,
    actor_id: str | None,
    event_type: str,
    payload: dict[str, Any],
) -> AuditEvent:
    # Serialize writers on the owning row before reading the chain head. The
    # transaction/lot is always created before its first event. SQLite obtains
    # a database write lock when the owning row is updated; PostgreSQL uses a
    # row lock. Keeping this lock until commit prevents two requests from
    # extending the same chain from the same head.
    from app.models import (
        InventoryLot,
        KnowledgeDocument,
        MarketObservation,
        ModerationCase,
        ProductionCost,
        SaleTransaction,
        User,
    )

    owner_models = {
        "transaction": SaleTransaction,
        "lot": InventoryLot,
        "user": User,
        "case": ModerationCase,
        "knowledge_document": KnowledgeDocument,
        "production_cost": ProductionCost,
        "market_observation": MarketObservation,
    }
    owner_model = owner_models.get(entity_type)
    if owner_model is not None:
        # A no-op UPDATE acquires a write lock on SQLite too; on PostgreSQL it
        # serializes writers for this entity until the enclosing transaction
        # commits.
        db.execute(
            update(owner_model)
            .where(owner_model.id == entity_id)
            .values(id=owner_model.id)
        )
    # SessionLocal disables autoflush; persist earlier events in this transaction
    # before selecting the chain head.
    db.flush()
    previous = db.scalar(
        select(AuditEvent)
        .where(AuditEvent.entity_type == entity_type, AuditEvent.entity_id == entity_id)
        .order_by(AuditEvent.occurred_at.desc(), AuditEvent.id.desc())
        .limit(1)
    )
    previous_hash = previous.event_hash if previous else ""
    occurred_at_dt = datetime.now(timezone.utc)
    if previous is not None:
        previous_dt = datetime.fromisoformat(previous.occurred_at)
        if occurred_at_dt <= previous_dt:
            occurred_at_dt = previous_dt + timedelta(microseconds=1)
    occurred_at = occurred_at_dt.isoformat(timespec="microseconds")
    payload_json = json.dumps(payload, sort_keys=True, separators=(",", ":"), ensure_ascii=True)
    digest = hashlib.sha256(
        _canonical_event(
            entity_type, entity_id, actor_id, event_type, occurred_at, payload, previous_hash
        ).encode("utf-8")
    ).hexdigest()
    event = AuditEvent(
        entity_type=entity_type,
        entity_id=entity_id,
        actor_id=actor_id,
        event_type=event_type,
        occurred_at=occurred_at,
        payload_json=payload_json,
        previous_hash=previous_hash,
        event_hash=digest,
    )
    db.add(event)
    return event


def first_broken_event(events) -> str | None:
    previous_hash = ""
    for event in events:
        try:
            payload = json.loads(event.payload_json)
        except (json.JSONDecodeError, TypeError):
            return event.id
        expected = hashlib.sha256(
            _canonical_event(
                event.entity_type,
                event.entity_id,
                event.actor_id,
                event.event_type,
                event.occurred_at,
                payload,
                previous_hash,
            ).encode("utf-8")
        ).hexdigest()
        if event.previous_hash != previous_hash or event.event_hash != expected:
            return event.id
        previous_hash = event.event_hash
    return None


def verify_entity_chain(db: Session, entity_type: str, entity_id: str) -> bool:
    events = db.scalars(
        select(AuditEvent)
        .where(AuditEvent.entity_type == entity_type, AuditEvent.entity_id == entity_id)
        .order_by(AuditEvent.occurred_at, AuditEvent.id)
    )
    return first_broken_event(events) is None


def verify_audit_log(db: Session) -> dict[str, Any]:
    """Verify every entity chain and report the first broken event per chain."""
    broken: list[dict[str, str]] = []
    count = 0
    events = db.scalars(select(AuditEvent)
                        .order_by(AuditEvent.entity_type, AuditEvent.entity_id, AuditEvent.occurred_at, AuditEvent.id)
                        .execution_options(yield_per=500))
    for (entity_type, entity_id), chain in groupby(events, key=lambda event: (event.entity_type, event.entity_id)):
        count += 1
        event_id = first_broken_event(chain)
        if event_id is not None:
            broken.append({"entity_type": entity_type, "entity_id": entity_id, "event_id": event_id})
    return {"valid": not broken, "entity_count": count, "broken_chains": broken}


def simulate_chain_tamper(db: Session) -> dict:
    from types import SimpleNamespace

    sample = db.scalars(select(AuditEvent).order_by(AuditEvent.occurred_at, AuditEvent.id).offset(22).limit(1)).first()
    if sample is None:
        return {"simulated": True, "available": False}
    chain = db.scalars(select(AuditEvent).filter_by(entity_type=sample.entity_type, entity_id=sample.entity_id)
                       .order_by(AuditEvent.occurred_at, AuditEvent.id))
    fields = ("id", "actor_id", "event_type", "occurred_at", "payload_json", "previous_hash",
              "event_hash", "entity_type", "entity_id")
    copied = [SimpleNamespace(**{name: getattr(event, name) for name in fields}) for event in chain]
    original_valid = first_broken_event(copied) is None
    next(event for event in copied if event.id == sample.id).payload_json = '{"simulation":"altered entry"}'
    return {"simulated": True, "available": True, "entry": 23,
            "detected": original_valid and first_broken_event(copied) == sample.id,
            "original_valid": original_valid}

