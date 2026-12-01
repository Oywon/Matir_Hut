from concurrent.futures import ThreadPoolExecutor
from threading import Barrier

import pytest
from sqlalchemy import select

from app.core.db import SessionLocal, engine
from app.models import AuditEvent, User
from app.security import hash_password
from app.services.audit import record_event, verify_entity_chain


@pytest.mark.skipif(engine.dialect.name != "postgresql", reason="requires PostgreSQL row-lock semantics")
def test_concurrent_audit_appends_serialize_on_entity_row(client):
    with SessionLocal() as db:
        user = User(name="Concurrency fixture", phone="+8801700000331", role="farmer",
                    password_hash=hash_password("ConcurrencyTest!123"))
        db.add(user)
        db.commit()
        user_id = user.id

    barrier = Barrier(2)

    def append_event(index: int):
        with SessionLocal() as db:
            barrier.wait(timeout=10)
            record_event(
                db,
                entity_type="user",
                entity_id=user_id,
                actor_id=user_id,
                event_type="concurrency_test",
                payload={"writer": index},
            )
            db.commit()

    with ThreadPoolExecutor(max_workers=2) as pool:
        list(pool.map(append_event, (1, 2)))

    with SessionLocal() as db:
        events = db.scalars(select(AuditEvent).where(
            AuditEvent.entity_type == "user", AuditEvent.entity_id == user_id,
        )).all()
        assert len(events) == 2
        assert verify_entity_chain(db, "user", user_id)
