import pytest
from datetime import date

from app.core.db import SessionLocal
from app.models import User
from app.security import hash_password


pytestmark = pytest.mark.usefixtures("preapproved_buyers")


def _register(client, name, phone, role):
    response = client.post("/api/v1/auth/register", json={
        "name": name, "phone": phone, "password": "EvidenceTest!123", "role": role,
    })
    assert response.status_code == 201, response.text
    return response.json()


def _headers(account):
    return {"Authorization": f"Bearer {account['access_token']}"}


def test_private_evidence_upload_and_download_are_participant_scoped(client, monkeypatch):
    from app import api

    uploaded = {}
    monkeypatch.setattr(api, "store_evidence_object", lambda **kwargs: uploaded.update(kwargs))
    monkeypatch.setattr(api, "delete_evidence_object", lambda key: None)
    monkeypatch.setattr(api, "create_evidence_download_url", lambda **kwargs: "https://private.example/signed")
    farmer = _register(client, "File farmer", "+8801700000811", "farmer")
    buyer = _register(client, "File buyer", "+8801700000812", "buyer")
    outsider = _register(client, "File outsider", "+8801700000813", "buyer")
    sale = client.post("/api/v1/transactions", headers=_headers(farmer), json={
        "buyer_id": buyer["user"]["id"], "quantity_kg": "4", "price_per_kg": "40",
        "district": "Faridpur", "upazila": "Sadar", "sale_date": date.today().isoformat(),
    })
    assert sale.status_code == 201
    disputed = client.post(f"/api/v1/transactions/{sale.json()['id']}/confirm",
                           headers=_headers(buyer), json={"confirm": False, "reason": "Need receipt"})
    assert disputed.status_code == 200
    with SessionLocal() as db:
        moderator = User(name="File moderator", phone="+8801700000814", role="moderator",
                         password_hash=hash_password("EvidenceTest!123"))
        db.add(moderator)
        db.commit()
    moderator = client.post("/api/v1/auth/login", json={
        "phone": "+8801700000814", "password": "EvidenceTest!123",
    }).json()
    case = client.post("/api/v1/moderation/cases", headers=_headers(moderator), json={
        "transaction_id": sale.json()["id"], "title": "Receipt review", "summary": "Review receipt",
    }).json()

    uploaded_file = client.post(f"/api/v1/moderation/cases/{case['id']}/evidence-files",
        headers=_headers(farmer), files={"file": ("../receipt.pdf", b"%PDF-1.7 receipt", "application/pdf")})
    assert uploaded_file.status_code == 201, uploaded_file.text
    metadata = uploaded_file.json()
    assert metadata["filename"] == "receipt.pdf"
    assert uploaded["key"].startswith(f"case-evidence/{case['id']}/")
    assert uploaded["sha256"] == metadata["sha256"]
    denied = client.get(f"/api/v1/moderation/evidence-files/{metadata['id']}/download",
                        headers=_headers(outsider))
    assert denied.status_code == 403
    download = client.get(f"/api/v1/moderation/evidence-files/{metadata['id']}/download",
                          headers=_headers(buyer))
    assert download.status_code == 200
    assert download.json()["download_url"] == "https://private.example/signed"

    from types import SimpleNamespace
    from app.services import evidence_storage

    monkeypatch.setenv("STORAGE_PROVIDER", "vercel-blob")
    monkeypatch.setattr(evidence_storage, "_blob", lambda: SimpleNamespace(
        get_blob=lambda key, access: SimpleNamespace(body=uploaded["body"] if access == "private" else b"")
    ))
    link = client.get(f"/api/v1/moderation/evidence-files/{metadata['id']}/download",
                      headers=_headers(buyer)).json()
    assert link["requires_auth"]
    path = link["download_url"]
    assert client.get(path).status_code == 401
    assert client.get(path, headers=_headers(outsider)).status_code == 403
    authorized = client.get(path, headers=_headers(moderator))
    assert authorized.content == uploaded["body"]
    assert "no-store" in authorized.headers["Cache-Control"]
    uploaded["body"] = b"altered"
    assert client.get(path, headers=_headers(buyer)).status_code == 503
    invalid = client.post(f"/api/v1/moderation/cases/{case['id']}/evidence-files",
        headers=_headers(farmer), files={"file": ("fake.pdf", b"not a pdf", "application/pdf")})
    assert invalid.status_code == 415
    oversized_payload = b"%PDF-" + (b"0" * (api.MAX_CASE_EVIDENCE_BYTES - 3))
    oversized = client.post(f"/api/v1/moderation/cases/{case['id']}/evidence-files",
        headers=_headers(farmer), files={"file": ("large.pdf", oversized_payload, "application/pdf")})
    assert oversized.status_code == 413

