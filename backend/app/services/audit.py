import hashlib
import json
from datetime import datetime, timedelta, timezone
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
    actor_pseudonym: str | None = None,
    actor_role: str | None = None,
) -> str:
    return json.dumps(
        {
            "actor_id": actor_id,
            **({"actor_pseudonym": actor_pseudonym, "actor_role": actor_role}
               if actor_pseudonym or actor_role else {}),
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
        CommunityEntry,
        InventoryLot,
        KnowledgeDocument,
        MarketObservation,
        ModerationCase,
        ProductionCost,
        SaleTransaction,
        User,
    )

    owner_models = {
        "community": CommunityEntry,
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
    actor = db.get(User, actor_id) if actor_id else None
    pseudonym = actor.pseudonym if actor else None
    role = actor.role if actor else None
    if actor and not pseudonym and not actor.deleted_at:
        from app.models import new_id
        db.execute(update(User).where(User.id == actor.id, User.pseudonym.is_(None))
                   .values(pseudonym=new_id()))
        db.refresh(actor, ["pseudonym"])
        pseudonym = actor.pseudonym
    actor_id = None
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
            entity_type, entity_id, actor_id, event_type, occurred_at, payload, previous_hash, pseudonym, role
        ).encode("utf-8")
    ).hexdigest()
    event = AuditEvent(
        entity_type=entity_type,
        entity_id=entity_id,
        actor_id=actor_id, actor_pseudonym=pseudonym, actor_role=role,
        event_type=event_type,
        occurred_at=occurred_at,
        payload_json=payload_json,
        previous_hash=previous_hash,
        event_hash=digest,
    )
    db.add(event)
    return event


def verify_entity_chain(db: Session, entity_type: str, entity_id: str) -> bool:
    events = db.scalars(
        select(AuditEvent)
        .where(AuditEvent.entity_type == entity_type, AuditEvent.entity_id == entity_id)
        .order_by(AuditEvent.occurred_at, AuditEvent.id)
    ).all()
    previous_hash = ""
    for event in events:
        try:
            payload = json.loads(event.payload_json)
        except json.JSONDecodeError:
            return False
        expected = hashlib.sha256(
            _canonical_event(
                event.entity_type,
                event.entity_id,
                event.actor_id,
                event.event_type,
                event.occurred_at,
                payload,
                previous_hash, event.actor_pseudonym, event.actor_role,
            ).encode("utf-8")
        ).hexdigest()
        if event.previous_hash != previous_hash or event.event_hash != expected:
            return False
        previous_hash = event.event_hash
    return True

