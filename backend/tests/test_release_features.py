import io
from uuid import uuid4

import httpx
import pytest
from app.core.config import settings
from app.services.sms import SmsDeliveryUnavailable, deliver_sms_code
from PIL import Image

from tests.test_accounts import ROOT, auth, register, staff


def test_direct_delivery(monkeypatch):
    import secrets

    monkeypatch.setenv("SMS_PROVIDER", "twilio")
    monkeypatch.setenv("TWILIO_ACCOUNT_SID", "AC" + secrets.token_hex(16))
    monkeypatch.setenv("TWILIO_AUTH_TOKEN", secrets.token_hex(20))
    monkeypatch.setenv("SMS_SENDER_ID", "Market")
    monkeypatch.setenv("EMAIL_PROVIDER", "resend")
    monkeypatch.setenv("RESEND_API_KEY", secrets.token_hex(16))
    monkeypatch.setenv("EMAIL_FROM", "sender@example.test")
    calls = []

    def fake(url, **kw):
        calls.append((url, kw))
        return httpx.Response(201, request=httpx.Request("POST", url), json={"sid": "ok", "id": "ok"})

    monkeypatch.setattr(httpx, "post", fake)
    for address in ("+8801712345678", "user@example.test"):
        deliver_sms_code(phone=address, code="132411", request_id="id", purpose="password_reset")
    assert calls[0][0].startswith("https://api.twilio.com/") and calls[0][1]["data"]["To"].startswith("+880")
    assert "132411" in calls[0][1]["data"]["Body"]
    assert (
        calls[1][0] == "https://api.resend.com/emails" and calls[1][1]["headers"]["Idempotency-Key"] == "id"
    )
    assert "132411" in calls[1][1]["json"]["text"]
    monkeypatch.setenv("RESEND_API_KEY", "")
    with pytest.raises(SmsDeliveryUnavailable):
        deliver_sms_code(phone=address, code="132411", request_id="id", purpose="password_reset")


def test_community_lifecycle(client, monkeypatch):
    monkeypatch.setattr(settings, "feature_community", True)
    account = register(client).json()
    author = auth(account)
    mod = staff("moderator")
    others = [auth(register(client, identity=f"tester{n}@example.test").json()) for n in range(3)]

    def call(method, path, headers=None, data=None):
        return client.request(method, ROOT + path, headers=headers, json=data)

    raw = io.BytesIO()
    exif = Image.Exif()
    exif[270] = "private-coordinate"
    Image.new("RGB", (80, 100)).save(raw, format="JPEG", exif=exif)

    def upload(blob):
        return client.post(ROOT + "/media/photos", files={"file": ("a.jpg", blob)}, headers=author)

    assert upload(b"no").status_code == 415
    assert upload(b"x" * 5300000).status_code == 413
    photo = upload(raw.getvalue()).json()["id"]
    headers = author | {"Idempotency-Key": str(uuid4())}
    post = {
        "category": "farming",
        "title": "My <b>garden</b>",
        "body": "Keep the field dry.",
        "photos": [photo],
    }
    result = call("POST", "/posts", headers, post)
    assert result.status_code == 201, result.text
    pid = result.json()["id"]
    assert call("POST", "/posts", headers, post).json()["id"] == pid
    assert result.json()["state"] == "held"
    assert call("GET", "/media/photos/" + photo).status_code == 404
    assert call("GET", "/share/blog/" + pid).status_code == 404

    def decide(action):
        return call(
            "POST", "/moderation/community/" + pid + "/decision", mod, {"action": action, "reason": "policy"}
        )

    assert decide("approve").is_success
    page = call("GET", "/posts/" + pid)
    assert account["user"]["id"] not in page.text and "Test person" not in page.text
    assert "private-coordinate" not in call("GET", "/media/photos/" + photo).content.decode("latin1")
    html = call("GET", "/share/blog/" + pid).text
    assert "og:title" in html and "&lt;b&gt;" in html and "<b>garden" not in html
    for method in ("PUT", "PUT", "DELETE", "DELETE", "PUT"):
        assert call(method, "/posts/" + pid + "/like", others[0]).is_success
    assert call("GET", "/posts/" + pid).json()["likes"] == 1
    comment = "/posts/" + pid + "/comments"
    ch = others[0] | {"Idempotency-Key": str(uuid4())}
    comment_id = call("POST", comment, ch, {"body": "Good advice"}).json()["id"]
    assert call("POST", comment, ch, {"body": "Good advice"}).json()["id"] == comment_id
    assert len(call("GET", comment).json()) == 1
    for who in [others[0], others[0], others[1], others[2]]:
        assert call("POST", "/reports", who, {"id": pid, "reason": "spam"}).is_success
    assert call("GET", "/posts/" + pid).status_code == 404
    assert decide("remove").is_success
    assert call("POST", "/posts/" + pid + "/appeal", author).is_success
    assert call("POST", "/posts/" + pid + "/appeal", author).status_code == 409
    assert decide("approve").is_success
    assert call("DELETE", "/posts/" + pid, author).is_success
    assert call("GET", "/media/photos/" + photo).status_code == 404


def test_first_posts_and_scanner(client, monkeypatch):
    monkeypatch.setattr(settings, "feature_community", True)
    author = auth(register(client).json())
    for body, state in [
        ("Hello everyone", "held"),
        ("New here", "held"),
        ("চাষের অভিজ্ঞতা", "published"),
        ("Call ০১৭১২৩৪৫৬৭৮", "held"),
        ("He is a hoarder", "held"),
    ]:
        r = client.post(
            ROOT + "/posts",
            headers=author | {"Idempotency-Key": str(uuid4())},
            json={"category": "tips", "title": "My notes", "body": body},
        )
        assert r.json()["state"] == state
    assert (
        client.post(
            ROOT + "/posts",
            headers=author | {"Idempotency-Key": str(uuid4())},
            json={"category": "tips", "title": "My notes", "body": "another"},
        ).status_code
        == 429
    )
    assert len(client.get(ROOT + "/posts").json()["items"]) == 1


def test_voice_restricted(client):
    for path in ("/auth/logout", "/lots/id/confirm", "/moderation/community/id/decision"):
        r = client.post(ROOT + path, headers={"X-Input-Mode": "voice"})
        assert r.status_code == 403 and r.json()["code"] == "VOICE_NOT_ALLOWED"


def test_staff_requires_factor_and_rejects_replay(client, monkeypatch):
    import secrets

    import pyotp
    from app.cli import create_admin
    from app.core.db import SessionLocal
    from app.identity import keys, lookup
    from app.mfa import recovery_hash

    payload = dict(identity="admin@example.test", password=secrets.token_urlsafe(20))
    monkeypatch.setattr(settings, "staff_2fa_required", True)
    with SessionLocal() as db:
        create_admin(db, **payload)

    def login(code=None):
        return client.post(ROOT + "/auth/login", json={**payload, "second_factor": code}).status_code

    assert login() == 401
    secret = pyotp.random_base32()
    recovery = secrets.token_hex(10)
    with SessionLocal() as db:
        user = lookup(db, payload["identity"])
        user.staff_totp = keys()[0].encrypt(secret.encode()).decode()
        user.recovery_hashes = [recovery_hash(recovery)]
        db.commit()
    assert login() == 401
    code = pyotp.TOTP(secret).now()
    assert login(code) == 200
    assert login(code) == 401
    assert login(recovery) == 200
    assert login(recovery) == 401


def test_photo_quarantine_and_comment_depth(client, monkeypatch):
    monkeypatch.setattr(settings, "feature_community", True)
    author = auth(register(client).json())
    reviewer = staff("moderator")
    post = client.post(
        ROOT + "/posts",
        headers=author | {"Idempotency-Key": str(uuid4())},
        json={"title": "Dry storage", "body": "Keep dry", "category": "storage"},
    ).json()
    pid = post["id"]
    url = ROOT + "/moderation/community/" + pid + "/decision"
    assert client.post(url, headers=author, json={"action": "approve", "reason": "policy"}).status_code == 403
    assert (
        client.post(url, headers=reviewer, json={"action": "approve", "reason": "policy"}).status_code == 200
    )

    def reply(parent):
        return client.post(
            ROOT + "/posts/" + pid + "/comments",
            headers=author | {"Idempotency-Key": str(uuid4())},
            json={"body": "Agreed", "parent": parent},
        )

    root = reply(None).json()
    child = reply(root["id"]).json()
    assert reply(child["id"]).status_code == 422
    assert (
        client.patch(
            ROOT + "/posts/" + pid,
            headers=author,
            json={"title": "Private details", "body": "০১৭১২৩৪৫৬৭৮", "category": "tips"},
        ).json()["state"]
        == "held"
    )
    assert (
        client.post(url, headers=reviewer, json={"action": "approve", "reason": "cleared"}).status_code == 422
    )
    assert client.get(ROOT + "/posts/" + pid + "/comments").status_code == 404


def test_preflight_requires_independent_secrets_and_providers(monkeypatch):
    import secrets

    from app.release_check import missing

    monkeypatch.setattr(settings, "env", "production")
    monkeypatch.setattr(settings, "database_url", "postgresql://example.test/synthetic")
    monkeypatch.setattr(settings, "field_encryption_key", secrets.token_hex(32))
    monkeypatch.setattr(settings, "pepper_key", secrets.token_hex(32))
    monkeypatch.setattr(settings, "cors_origins", "https://example.test")
    monkeypatch.setattr(settings, "support_email", "help@example.test")
    monkeypatch.setattr(settings, "buyer_approval_required", True)
    monkeypatch.setattr(settings, "sms_daily_budget", 10)
    monkeypatch.setenv("PUBLIC_BASE_URL", "https://example.test")
    monkeypatch.setenv("STORAGE_PROVIDER", "s3")
    monkeypatch.setenv("S3_BUCKET_PRIVATE", "synthetic")
    monkeypatch.setenv("REDIS_URL", "rediss://example.test")
    for channel in ("SMS", "EMAIL"):
        monkeypatch.setenv(channel + "_PROVIDER", "webhook")
        monkeypatch.setenv(channel + "_WEBHOOK_URL", "https://example.test")
        monkeypatch.setenv(channel + "_WEBHOOK_SECRET", secrets.token_hex(32))
    assert missing() == []
    monkeypatch.setattr(settings, "pepper_key", settings.secret_key)
    monkeypatch.setenv("EMAIL_WEBHOOK_SECRET", "")
    monkeypatch.setattr(settings, "sms_daily_budget", 0)
    assert len(missing()) == 3
