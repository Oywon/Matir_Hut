import pytest
from datetime import date
import hashlib
import json
from sqlalchemy import select

from app.core.db import SessionLocal
from app.models import AuditEvent, User
from app.security import hash_password


pytestmark = pytest.mark.usefixtures("preapproved_buyers")


def _register(client, name: str, phone: str, role: str) -> dict:
    response = client.post("/api/v1/auth/register", json={
        "name": name, "phone": phone, "password": "ModerationTest!123", "role": role,
    })
    assert response.status_code == 201, response.text
    return response.json()


def test_evidence_package_is_staff_only_and_includes_audit_verification(client):
    farmer = _register(client, "Package farmer", "+8801700000911", "farmer")
    buyer = _register(client, "Package buyer", "+8801700000912", "buyer")
    sale = client.post("/api/v1/transactions", headers={
        "Authorization": f"Bearer {farmer['access_token']}",
    }, json={
        "buyer_id": buyer["user"]["id"], "quantity_kg": "12", "price_per_kg": "39",
        "district": "Faridpur", "upazila": "Sadar", "sale_date": date.today().isoformat(),
    })
    assert sale.status_code == 201
    disputed = client.post(f"/api/v1/transactions/{sale.json()['id']}/confirm", headers={
        "Authorization": f"Bearer {buyer['access_token']}",
    }, json={"confirm": False, "reason": "The quantity does not match the receipt."})
    assert disputed.status_code == 200

    with SessionLocal() as db:
        moderator = User(name="Review moderator", phone="+8801700000913", role="moderator",
                         password_hash=hash_password("ModerationTest!123"))
        db.add(moderator)
        db.commit()
    login = client.post("/api/v1/auth/login", json={
        "phone": "+8801700000913", "password": "ModerationTest!123",
    })
    assert login.status_code == 200
    staff_headers = {"Authorization": f"Bearer {login.json()['access_token']}"}
    case = client.post("/api/v1/moderation/cases", headers=staff_headers, json={
        "transaction_id": sale.json()["id"], "title": "Quantity dispute",
        "summary": "The reported quantity differs from the buyer's receipt.",
    })
    assert case.status_code == 201
    evidence = client.post(f"/api/v1/moderation/cases/{case.json()['id']}/evidence", headers={
        "Authorization": f"Bearer {farmer['access_token']}",
    }, json={"evidence_type": "reference", "description": "Receipt reference: receipt-2026-09"})
    assert evidence.status_code == 201

    path = f"/api/v1/moderation/cases/{case.json()['id']}/evidence-package"
    assert client.get(path, headers={"Authorization": f"Bearer {farmer['access_token']}"}).status_code == 403
    package = client.get(path, headers=staff_headers)
    assert package.status_code == 200
    body = package.json()
    assert body["transaction"]["id"] == sale.json()["id"]
    assert body["evidence"][0]["description"] == "Receipt reference: receipt-2026-09"
    assert body["audit"]["case_chain_valid"] is True
    assert body["audit"]["transaction_chain_valid"] is True
    checksum = body.pop("package_sha256")
    canonical = json.dumps(body, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
    assert hashlib.sha256(canonical.encode("utf-8")).hexdigest() == checksum

    with SessionLocal() as db:
        event = db.scalar(select(AuditEvent).where(
            AuditEvent.entity_type == "case", AuditEvent.entity_id == case.json()["id"],
        ))
        event.payload_json = "{malformed"
        db.commit()
    tampered = client.get(path, headers=staff_headers)
    assert tampered.status_code == 200
    tampered_body = tampered.json()
    assert tampered_body["audit"]["case_chain_valid"] is False
    assert tampered_body["audit"]["case_events"][0]["payload_valid_json"] is False
