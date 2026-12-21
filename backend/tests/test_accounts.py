import io
from datetime import datetime, timedelta, timezone

from app.core.config import settings
from app.core.db import SessionLocal
from app.models import AuditEvent, User
from app.security import create_access_token
from app.services.audit import verify_entity_chain
from PIL import Image
from sqlalchemy import select

ROOT = "/api/v1"
P = "A-long-test-passphrase!"
ID = "+8801712345678"
WEB = {"X-Requested-With": "matirhat", "Origin": "http://localhost:5173"}


def auth(data):
    return {"Authorization": "Bearer " + data["access_token"]}


def register(client, role="consumer", identity=ID, **kw):
    return client.post(
        ROOT + "/auth/register",
        json=dict(name="Test person", identity=identity, password=P, role=role, district_id="Faridpur"),
        **kw,
    )


def staff(role):
    with SessionLocal() as db:
        u = User(name="Staff", phone=role + "-fixture", password_hash="!", role=role, phone_verified=True)
        db.add(u)
        db.commit()
        return {"Authorization": "Bearer " + create_access_token(u)}


def test_browser_rotation_and_independent_devices(client):
    first = register(client, headers=WEB)
    assert first.status_code == 201
    assert not first.json().get("refresh_token")
    assert "httponly" in first.headers["set-cookie"].lower()
    assert "samesite=strict" in first.headers["set-cookie"].lower()
    assert client.post(ROOT + "/auth/refresh").status_code == 403
    assert (
        client.post(ROOT + "/auth/refresh", headers=WEB | {"Origin": "https://invalid.example"}).status_code
        == 403
    )
    one = auth(client.post(ROOT + "/auth/refresh", headers=WEB).json())
    two = auth(client.post(ROOT + "/auth/login", json={"identity": "01712345678", "password": P}).json())
    devices = client.get(ROOT + "/auth/sessions", headers=two).json()
    assert len(devices) == 2
    (other,) = [row["id"] for row in devices if not row["current"]]
    assert client.delete(ROOT + "/auth/sessions/" + other, headers=two).status_code == 204
    assert client.get(ROOT + "/me", headers=one).status_code == 401
    assert client.post(ROOT + "/auth/logout-all", headers=two).status_code == 204
    assert client.get(ROOT + "/me", headers=two).status_code == 401


def test_profile_privacy_and_erasure(client):
    from app.accounts import erase_due

    data = register(client).json()
    headers = auth(data)
    uid = data["user"]["id"]
    for invalid in ({"role": "admin"}, {"handle": "a123456"}, {"handle": "hoarder"}):
        assert client.patch(ROOT + "/me", headers=headers, json=invalid).status_code == 422
    assert (
        client.patch(ROOT + "/me", headers=headers, json={"handle": "my-farm", "language": "en"}).status_code
        == 200
    )
    assert client.patch(ROOT + "/me", headers=headers, json={"handle": "next-farm"}).status_code == 429
    jpg = io.BytesIO()
    metadata = Image.Exif()
    metadata[270] = "private"
    Image.new("RGB", (700, 500)).save(jpg, format="JPEG", exif=metadata)
    for content, expected in [(b"garbage", 415), (jpg.getvalue(), 201)]:
        assert (
            client.post(
                ROOT + "/me/avatar", files={"file": ("image.jpg", content)}, headers=headers
            ).status_code
            == expected
        )
    image = client.get(ROOT + "/me/avatar", headers=headers)
    assert image.content.startswith(b"RIFF") and b"private" not in image.content
    assert not Image.open(io.BytesIO(image.content)).getexif()

    def request(password):
        return client.post(ROOT + "/me/delete-request", headers=headers, json={"password": password})

    assert request("wrong").status_code == 403
    assert request(P).status_code == 202
    with SessionLocal() as db:
        assert erase_due(db) == 0
    credentials = {"identity": ID, "password": P}
    headers = auth(client.post(ROOT + "/auth/login", json=credentials).json())
    assert not client.get(ROOT + "/me", headers=headers).json()["delete_after"]
    assert request(P).status_code == 202
    with SessionLocal() as db:
        assert erase_due(db, datetime.now(timezone.utc) + timedelta(days=8)) == 1
        user = db.get(User, uid)
        assert user.deleted_at and ID not in user.phone and user.name != "Test person"
        assert not user.handle and not user.avatar and not user.pseudonym
        assert not user.identity_hash and not user.identity_cipher
        assert verify_entity_chain(db, "user", uid)
        assert all(not row.actor_id and row.actor_pseudonym for row in db.scalars(select(AuditEvent)))
    assert client.get(ROOT + "/me", headers=headers).status_code == 401
    assert client.post(ROOT + "/auth/login", json=credentials).status_code == 401


def test_approval_is_enforced_at_writes_and_audited(client):
    buyer = register(client, "buyer").json()
    uid = buyer["user"]["id"]
    headers = auth(buyer)
    reviewer, admin = staff("moderator"), staff("admin")
    queue = ROOT + "/moderation/buyer-approvals"

    def decide(who, action):
        return client.post(
            queue + "/" + uid + "/decision", headers=who, json={"decision": action, "reason": "market_check"}
        )

    for path in ("/transactions/missing/confirm", "/lots/missing/confirm"):
        response = client.post(ROOT + path, json={"confirm": True}, headers=headers)
        assert response.status_code == 403 and response.json()["code"] == "BUYER_NOT_APPROVED"
    assert decide(headers, "approve").status_code == 403
    assert decide(reviewer, "reject").status_code == 200
    assert client.post(ROOT + "/me/buyer-appeal", headers=headers).status_code == 200
    assert decide(reviewer, "approve").json()["status"] == "pending"
    assert decide(reviewer, "approve").status_code == 409
    assert decide(admin, "approve").json()["status"] == "approved"
    assert (
        client.post(
            ROOT + "/transactions/missing/confirm", headers=headers, json={"confirm": True}
        ).status_code
        == 404
    )
    assert decide(admin, "suspend").status_code == 200
    assert client.post(ROOT + "/me/buyer-appeal", headers=headers).status_code == 409
    with SessionLocal() as db:
        assert verify_entity_chain(db, "user", uid)
        assert db.scalar(select(AuditEvent).where(AuditEvent.event_type == "buyer_approved"))


def test_staging_verification_and_encryption(client, monkeypatch):
    from app import api

    monkeypatch.setattr(settings, "app_env", "staging")
    sent = []
    monkeypatch.setattr(api, "deliver_phone_verification_code", lambda **kw: sent.append(kw))
    response = register(client)
    assert response.status_code == 202 and len(sent) == 1
    assert register(client).json() == response.json()
    assert client.post(ROOT + "/auth/otp/resend", json={"identity": ID}).status_code == 429
    data = {"identity": ID, "code": sent[0]["code"], "purpose": "register"}
    assert client.post(ROOT + "/auth/otp/verify", json=data).status_code == 200
    assert client.post(ROOT + "/auth/otp/verify", json=data).status_code == 400
    with SessionLocal() as db:
        user = db.scalar(select(User))
        assert user.phone != ID and user.identity_hash and ID not in user.identity_cipher
    assert client.post(ROOT + "/auth/login", json={"identity": ID, "password": P}).status_code == 200
    for role in ("authority", "admin", "moderator"):
        assert register(client, role).status_code == 422


def test_bootstrap_role_assignment_and_staff_timeout(client):
    import pytest
    from app.cli import create_admin
    from app.models import RefreshSession

    secret = "a-test-only-admin-password"
    with SessionLocal() as db:
        create_admin(db, "admin@example.test", secret)
        with pytest.raises(ValueError):
            create_admin(db, "other@example.test", secret)
        db.rollback()
    credentials = {"identity": "admin@example.test", "password": secret}
    owner = client.post(ROOT + "/auth/login", json=credentials).json()
    headers = auth(owner)
    consumer = register(client).json()
    uid = consumer["user"]["id"]
    change = ROOT + "/admin/users/" + uid + "/role"
    assert client.post(change, headers=auth(consumer), json={"role": "moderator"}).status_code == 403
    assert client.post(change, headers=headers, json={"role": "admin"}).status_code == 422
    assert client.post(change, headers=headers, json={"role": "moderator"}).status_code == 200
    assert client.get(ROOT + "/me", headers=auth(consumer)).status_code == 401
    assert (
        client.post(
            ROOT + "/admin/users/" + owner["user"]["id"] + "/role",
            headers=headers,
            json={"role": "authority"},
        ).status_code
        == 409
    )
    with SessionLocal() as db:
        assert db.scalar(select(AuditEvent).where(AuditEvent.event_type == "role_changed"))
        session = db.scalar(select(RefreshSession).where(RefreshSession.user_id == owner["user"]["id"]))
        session.last_seen_at = datetime.now(timezone.utc) - timedelta(minutes=31)
        db.commit()
    assert client.get(ROOT + "/admin/users", headers=headers).status_code == 401
    assert (
        client.post(ROOT + "/auth/refresh", json={"refresh_token": owner["refresh_token"]}).status_code == 401
    )


def test_sms_budget_and_expired_code(client, monkeypatch, caplog):
    import secrets

    from app import api
    from app.models import PhoneVerificationChallenge

    for attr, value in {
        "env": "staging",
        "app_env": "staging",
        "sms_daily_budget": 1,
        "field_encryption_key": secrets.token_hex(32),
        "pepper_key": secrets.token_hex(32),
    }.items():
        monkeypatch.setattr(settings, attr, value)
    sent = []
    monkeypatch.setattr(api, "deliver_phone_verification_code", lambda **kw: sent.append(kw))
    assert register(client).status_code == 202
    assert register(client, identity="01712345679").status_code == 429
    with SessionLocal() as db:
        db.scalar(select(PhoneVerificationChallenge)).expires_at = datetime.now(timezone.utc) - timedelta(
            seconds=1
        )
        db.commit()
    payload = {"identity": ID, "code": sent[0]["code"]}
    assert client.post(ROOT + "/auth/otp/verify", json=payload).status_code == 400
    assert "sms_budget_80_percent" in caplog.text
    assert ID not in caplog.text and P not in caplog.text


def test_replay_does_not_log_out_an_unrelated_session(client):
    first = register(client).json()
    second = auth(client.post(ROOT + "/auth/login", json={"identity": ID, "password": P}).json())
    old = {"refresh_token": first["refresh_token"]}
    renewed = auth(client.post(ROOT + "/auth/refresh", json=old).json())
    assert client.post(ROOT + "/auth/refresh", json=old).status_code == 401
    assert client.get(ROOT + "/me", headers=renewed).status_code == 401
    assert client.get(ROOT + "/me", headers=second).status_code == 200


def test_legacy_audit_bytes_survive_user_migration(client):
    import hashlib

    from app.security import hash_password
    from app.services.audit import _canonical_event

    with SessionLocal() as db:
        old = User(
            name="Legacy", phone=ID, password_hash=hash_password(P), role="farmer", phone_verified=True
        )
        db.add(old)
        db.flush()
        old.pseudonym = None
        uid = old.id
        when = "2026-01-01T00:00:00.000000+00:00"
        raw = _canonical_event("user", uid, uid, "registered", when, {}, "")
        assert "pseudonym" not in raw
        db.add(
            AuditEvent(
                entity_type="user",
                entity_id=uid,
                actor_id=uid,
                event_type="registered",
                occurred_at=when,
                payload_json="{}",
                previous_hash="",
                event_hash=hashlib.sha256(raw.encode()).hexdigest(),
            )
        )
        db.commit()
    login = client.post(ROOT + "/auth/login", json={"phone": ID, "password": P})
    assert login.status_code == 200
    assert client.post(ROOT + "/auth/logout", headers=auth(login.json())).status_code == 204
    with SessionLocal() as db:
        assert verify_entity_chain(db, "user", uid)
        event = db.scalar(select(AuditEvent).where(AuditEvent.actor_pseudonym.is_not(None)))
        event.actor_role = "admin"
        db.commit()
        assert not verify_entity_chain(db, "user", uid)


def test_otp_queue_retries_and_scrubs_sealed_contents(client, monkeypatch):
    import secrets

    from app.models import Outbox
    from app.services import otp

    monkeypatch.setattr(settings, "feature_sms", True)
    monkeypatch.setattr(settings, "otp_outbox", True)
    monkeypatch.setenv("SMS_WEBHOOK_URL", "https://sandbox.example.test/")
    monkeypatch.setenv("SMS_WEBHOOK_SECRET", secrets.token_hex(32))
    attempts = []

    def deliver(**kwargs):
        attempts.append(kwargs)
        if len(attempts) == 1:
            raise otp.SmsDeliveryUnavailable()

    monkeypatch.setattr(otp, "deliver_sms_code", deliver)
    assert register(client).status_code == 202
    with SessionLocal() as db:
        row = db.scalar(select(Outbox))
        assert "sealed" in row.payload and ID not in str(row.payload)
        assert otp.dispatch(db)
        assert row.status == "retry_wait"
        row.next_attempt_at = datetime.now(timezone.utc) - timedelta(seconds=1)
        db.commit()
        assert otp.dispatch(db)
        assert row.status == "sent" and set(row.payload) == {"purpose"}
        assert not otp.dispatch(db)
    assert len(attempts) == 2 and attempts[0] == attempts[1]
    assert (
        client.post(ROOT + "/auth/otp/verify", json={"identity": ID, "code": attempts[1]["code"]}).status_code
        == 200
    )
