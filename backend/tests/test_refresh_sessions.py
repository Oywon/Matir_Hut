import hashlib
from datetime import datetime, timedelta, timezone

from app.core.db import SessionLocal
from app.models import RefreshSession


def test_refresh_token_is_hashed_rotated_and_replay_revokes_family(client):
    registration = client.post("/api/v1/auth/register", json={
        "name": "Refresh farmer", "phone": "+8801700000511",
        "password": "RefreshToken!123", "role": "farmer",
    }).json()
    original_refresh = registration["refresh_token"]
    with SessionLocal() as db:
        stored = db.query(RefreshSession).one()
        assert stored.token_hash == hashlib.sha256(original_refresh.encode()).hexdigest()
        assert stored.token_hash != original_refresh

    rotated = client.post("/api/v1/auth/refresh", json={"refresh_token": original_refresh})
    assert rotated.status_code == 200, rotated.text
    assert rotated.json()["refresh_token"] != original_refresh
    assert rotated.json()["expires_in"] > 0
    with SessionLocal() as db:
        sessions = db.query(RefreshSession).order_by(RefreshSession.created_at).all()
        assert sessions[0].family_id == sessions[1].family_id
        assert sessions[0].family_expires_at == sessions[1].family_expires_at
    rotated_headers = {"Authorization": f"Bearer {rotated.json()['access_token']}"}

    replay = client.post("/api/v1/auth/refresh", json={"refresh_token": original_refresh})
    assert replay.status_code == 401
    assert client.get("/api/v1/users/me", headers=rotated_headers).status_code == 401
    denied = client.post("/api/v1/auth/refresh", json={
        "refresh_token": rotated.json()["refresh_token"],
    })
    assert denied.status_code == 401


def test_logout_revokes_refresh_sessions(client):
    registration = client.post("/api/v1/auth/register", json={
        "name": "Logout buyer", "phone": "+8801700000512",
        "password": "RefreshToken!123", "role": "buyer",
    }).json()
    headers = {"Authorization": f"Bearer {registration['access_token']}"}
    logout = client.post("/api/v1/auth/logout", headers=headers)
    assert logout.status_code == 204
    refreshed = client.post("/api/v1/auth/refresh", json={
        "refresh_token": registration["refresh_token"],
    })
    assert refreshed.status_code == 401


def test_expired_refresh_token_is_rejected(client):
    registration = client.post("/api/v1/auth/register", json={
        "name": "Expired refresh", "phone": "+8801700000513",
        "password": "RefreshToken!123", "role": "buyer",
    }).json()
    with SessionLocal() as db:
        stored = db.query(RefreshSession).one()
        stored.expires_at = datetime.now(timezone.utc) - timedelta(seconds=1)
        db.commit()
    response = client.post("/api/v1/auth/refresh", json={
        "refresh_token": registration["refresh_token"],
    })
    assert response.status_code == 401


def test_refresh_family_has_an_absolute_expiry(client):
    registration = client.post("/api/v1/auth/register", json={
        "name": "Expired family", "phone": "+8801700000514",
        "password": "RefreshToken!123", "role": "buyer",
    }).json()
    with SessionLocal() as db:
        stored = db.query(RefreshSession).one()
        stored.expires_at = datetime.now(timezone.utc) + timedelta(days=1)
        stored.family_expires_at = datetime.now(timezone.utc) - timedelta(seconds=1)
        db.commit()
    response = client.post("/api/v1/auth/refresh", json={
        "refresh_token": registration["refresh_token"],
    })
    assert response.status_code == 401
