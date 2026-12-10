import pytest
from sqlalchemy import text, update
from sqlalchemy.exc import IntegrityError

from app.core.db import SessionLocal
from app.models import AuditEvent, User
from app.security import hash_password
from app.services.audit import record_event


def _admin_token(client):
    with SessionLocal() as db:
        db.add(User(
            name="Audit admin", phone="+8801700000941", role="admin",
            password_hash=hash_password("AuditTest!123"),
        ))
        db.commit()
    response = client.post("/api/v1/auth/login", json={
        "phone": "+8801700000941", "password": "AuditTest!123",
    })
    assert response.status_code == 200, response.text
    return response.json()["access_token"]


def test_audit_rows_reject_update_and_delete(client):
    with SessionLocal() as db:
        event = record_event(
            db, entity_type="test", entity_id="append-only", actor_id=None,
            event_type="created", payload={"value": "original"},
        )
        db.commit()
        event_id = event.id

        try:
            db.execute(update(AuditEvent).where(AuditEvent.id == event_id).values(payload_json='{"value":"changed"}'))
            db.commit()
        except IntegrityError:
            db.rollback()
        else:
            pytest.fail("database allowed an audit row update")

        try:
            db.execute(text("DELETE FROM audit_events WHERE id = :event_id"), {"event_id": event_id})
            db.commit()
        except IntegrityError:
            db.rollback()
        else:
            pytest.fail("database allowed an audit row delete")


def test_admin_verifier_reports_first_tampered_audit_event(client, disable_audit_update_trigger):
    token = _admin_token(client)
    with SessionLocal() as db:
        event = record_event(
            db, entity_type="test", entity_id="tampered", actor_id=None,
            event_type="created", payload={"value": "original"},
        )
        db.commit()
        event_id = event.id
        disable_audit_update_trigger(db)
        db.execute(
            text("UPDATE audit_events SET payload_json = :payload WHERE id = :event_id"),
            {"payload": '{"value":"tampered"}', "event_id": event_id},
        )
        db.commit()

    response = client.get("/api/v1/admin/audit/verify", headers={"Authorization": f"Bearer {token}"})
    assert response.status_code == 200, response.text
    report = response.json()
    assert report["valid"] is False
    assert report["broken_chains"] == [{
        "entity_type": "test", "entity_id": "tampered", "event_id": event_id,
    }]


def test_audit_verifier_is_admin_only(client):
    farmer = client.post("/api/v1/auth/register", json={
        "name": "Audit farmer", "phone": "+8801700000942", "password": "AuditTest!123", "role": "farmer",
    }).json()
    response = client.get(
        "/api/v1/admin/audit/verify",
        headers={"Authorization": f"Bearer {farmer['access_token']}"},
    )
    assert response.status_code == 403
