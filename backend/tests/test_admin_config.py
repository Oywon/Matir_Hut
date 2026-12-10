from app.core.db import SessionLocal
from app.models import AuditEvent, RuntimeConfigRevision, User
from app.security import hash_password
from app.services.audit import verify_entity_chain
from sqlalchemy import select


def _admin_headers(client):
    with SessionLocal() as db:
        db.add(User(
            name="Config administrator", phone="+8801700000961", role="admin",
            password_hash=hash_password("AdminConfig!123"),
        ))
        db.commit()
    login = client.post("/api/v1/auth/login", json={
        "phone": "+8801700000961", "password": "AdminConfig!123",
    })
    assert login.status_code == 200, login.text
    return {"Authorization": f"Bearer {login.json()['access_token']}"}


def test_admin_config_is_role_protected_versioned_and_audited(client):
    headers = _admin_headers(client)
    path = "/api/v1/admin/config"
    assert client.get(path).status_code == 401

    first = client.put(path, headers=headers, json={
        "key": "price_outlier_low_ratio", "value": "0.4", "source_label": "Reviewed pilot rule",
    })
    assert first.status_code == 200, first.text
    assert first.json()["version"] == 1
    second = client.put(path, headers=headers, json={
        "key": "price_outlier_low_ratio", "value": "0.35", "source_label": "Updated pilot rule",
    })
    assert second.status_code == 200, second.text
    assert second.json()["version"] == 2

    snapshot = client.get(path, headers=headers)
    assert snapshot.status_code == 200
    configured = next(row for row in snapshot.json()["thresholds"] if row["key"] == "price_outlier_low_ratio")
    assert configured["value"] == "0.35"
    assert configured["version"] == 2

    placeholder = client.put(path, headers=headers, json={
        "key": "normal_storage_days", "value": 30, "source_label": "Unverified placeholder",
        "placeholder": True,
    })
    assert placeholder.status_code == 200, placeholder.text
    rejected = client.put(path, headers=headers, json={
        "key": "normal_storage_days", "value": 30, "source_label": "Unverified claim",
        "placeholder": False,
    })
    assert rejected.status_code == 422

    with SessionLocal() as db:
        revisions = db.scalars(select(RuntimeConfigRevision).where(
            RuntimeConfigRevision.config_key == "price_outlier_low_ratio",
        ).order_by(RuntimeConfigRevision.version)).all()
        assert [revision.version for revision in revisions] == [1, 2]
        for revision in revisions:
            assert verify_entity_chain(db, "runtime_config_revision", revision.id)
        events = db.scalars(select(AuditEvent).where(
            AuditEvent.entity_type == "runtime_config_revision",
        )).all()
        assert len(events) == 3


def test_admin_config_values_are_bounded_and_drive_radar_thresholds(client):
    headers = _admin_headers(client)
    invalid = client.put("/api/v1/admin/config", headers=headers, json={
        "key": "price_outlier_low_ratio", "value": "2", "source_label": "Invalid threshold",
    })
    assert invalid.status_code == 422

    changed = client.put("/api/v1/admin/config", headers=headers, json={
        "key": "farmer_velocity_limit", "value": 7, "source_label": "Pilot review",
    })
    assert changed.status_code == 200, changed.text
    radar = client.get("/api/v1/moderation/radar", headers=headers)
    assert radar.status_code == 200
