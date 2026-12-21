"""Reserve the key in the same transaction as the domain write."""
from datetime import datetime, timedelta, timezone
from hashlib import sha256
import json
from uuid import UUID

from fastapi import Header, Request
from fastapi.encoders import jsonable_encoder
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from sqlalchemy import delete, select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.dialects.sqlite import insert as sqlite_insert
from sqlalchemy.orm import Session

from app.core.errors import Problem
from app.models import IdempotencyRecord as Record


def request_key(request: Request, idempotency_key: UUID | None = Header(None)) -> UUID | None:
    # Original v1 paths predate retry keys. New paths always require one.
    path = request.scope["route"].path.removeprefix("/api/v1")
    if idempotency_key is None and path.startswith(("/sales", "/lots/", "/posts")):
        raise Problem(422, "IDEMPOTENCY_REQUIRED")
    return idempotency_key


def reserve(db: Session, actor: str, key: UUID | None, operation: str, payload: BaseModel, *, offline: bool = False):
    if key is None:
        return None
    now = datetime.now(timezone.utc)
    canonical = json.dumps([operation, payload.model_dump(mode="json")], sort_keys=True)
    digest = sha256(canonical.encode()).hexdigest()
    identity = (Record.actor_id == actor, Record.key == str(key))
    db.execute(delete(Record).where(*identity, Record.expires_at <= now))
    insert = pg_insert if db.get_bind().dialect.name == "postgresql" else sqlite_insert
    stmt = insert(Record).values(actor_id=actor, key=str(key), digest=digest,
                                 expires_at=now + (timedelta(days=8) if offline or operation == "comment" else timedelta(hours=24))).on_conflict_do_nothing()
    db.execute(stmt)
    record = db.scalar(select(Record).where(*identity).with_for_update())
    if record.digest != digest:
        raise Problem(422, "IDEMPOTENCY_MISMATCH")
    if record.status is not None:
        return JSONResponse(record.response, status_code=record.status)
    return record


def finish(db: Session, record: Record | None, result, status=200):
    db.flush()
    response = jsonable_encoder(result)
    if record is not None:
        record.response = response
        record.status = status
    db.commit()
    return response
