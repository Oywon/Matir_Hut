import pytest
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal

from sqlalchemy import select

from app.core.db import SessionLocal
from app.models import InventoryLot, ProductionCost, SaleTransaction, User
from app.security import hash_password


pytestmark = pytest.mark.usefixtures("preapproved_buyers")


def _register(client, name, phone, role):
    response = client.post("/api/v1/auth/register", json={
        "name": name, "phone": phone, "password": "SecureDemo!123", "role": role,
    })
    assert response.status_code == 201, response.text
    return response.json()


def _auth(account):
    return {"Authorization": f"Bearer {account['access_token']}"}


def test_public_market_summary_suppresses_small_groups(client):
    hidden = client.get("/api/v1/public/market-summary?district=Faridpur")
    assert hidden.status_code == 200
    assert hidden.json()["suppressed"] is True
    assert hidden.json()["groups"] == []

    buyer = _register(client, "Buyer", "+8801700000990", "buyer")
    for index in range(5):
        farmer = _register(client, f"Farmer {index}", f"+88017000009{index:02d}", "farmer")
        sale = client.post("/api/v1/transactions", headers=_auth(farmer), json={
            "buyer_id": buyer["user"]["id"], "quantity_kg": "10", "price_per_kg": str(41 + index),
            "district": "Faridpur", "upazila": "Sadar", "sale_date": date.today().isoformat(),
        })
        assert sale.status_code == 201, sale.text
        confirmed = client.post(f"/api/v1/transactions/{sale.json()['id']}/confirm",
                                headers=_auth(buyer), json={"confirm": True})
        assert confirmed.status_code == 200

    visible = client.get("/api/v1/public/market-summary?district=Faridpur")
    assert visible.status_code == 200
    group = visible.json()["groups"][0]
    assert group["transaction_count_band"] == "5-9"
    assert group["average_price_per_kg"] == 45.0
    assert group["total_quantity_band"] == "0-99 kg"
    assert "transaction_count" not in group
    assert "total_quantity_kg" not in group


def test_public_summary_suppresses_five_sales_from_fewer_than_five_farmers(client):
    buyer = _register(client, "Buyer", "+8801700000980", "buyer")
    farmer = _register(client, "Single farmer", "+8801700000981", "farmer")
    for _ in range(5):
        sale = client.post("/api/v1/transactions", headers=_auth(farmer), json={
            "buyer_id": buyer["user"]["id"], "quantity_kg": "10", "price_per_kg": "43",
            "district": "Faridpur", "upazila": "Sadar", "sale_date": date.today().isoformat(),
        })
        assert sale.status_code == 201
        confirmed = client.post(f"/api/v1/transactions/{sale.json()['id']}/confirm",
                                headers=_auth(buyer), json={"confirm": True})
        assert confirmed.status_code == 200

    summary = client.get("/api/v1/public/market-summary?district=Faridpur")
    assert summary.status_code == 200
    assert summary.json()["suppressed"] is True
    assert summary.json()["groups"] == []


def test_public_summary_bounds_each_farmer_to_one_stable_contribution(client):
    buyer = _register(client, "Bounded buyer", "+8801700000970", "buyer")
    farmers = [
        _register(client, f"Bounded farmer {index}", f"+880170000097{index + 1}", "farmer")
        for index in range(5)
    ]
    start = datetime(2026, 1, 1, tzinfo=timezone.utc)
    with SessionLocal() as db:
        for index, farmer in enumerate(farmers):
            db.add(SaleTransaction(
                farmer_id=farmer["user"]["id"], buyer_id=buyer["user"]["id"], crop="onion",
                quantity_kg=Decimal("10"), price_per_kg=Decimal(40 + index),
                district="Faridpur", upazila="Sadar", sale_date=start,
                status="confirmed", created_at=start + timedelta(minutes=index),
            ))
        db.commit()

    path = "/api/v1/public/market-summary?district=Faridpur"
    baseline = client.get(path).json()
    assert baseline["groups"][0]["average_price_per_kg"] == 40
    with SessionLocal() as db:
        for index in range(30):
            db.add(SaleTransaction(
                farmer_id=farmers[0]["user"]["id"], buyer_id=buyer["user"]["id"], crop="onion",
                quantity_kg=Decimal("5000"), price_per_kg=Decimal("500"),
                district="Faridpur", upazila="Sadar", sale_date=start + timedelta(days=index + 1),
                status="confirmed", created_at=start + timedelta(days=index + 1),
            ))
        db.commit()
    after_repeats = client.get(path).json()
    assert after_repeats["groups"] == baseline["groups"]
    assert after_repeats["groups"][0]["transaction_count_band"] == "5-9"
    assert after_repeats["groups"][0]["total_quantity_band"] == "0-99 kg"
    assert "earliest confirmed sale per farmer" in after_repeats["contribution_method"].lower()


def test_radar_requires_privileged_role_and_explains_flags(client):
    assert client.get("/api/v1/moderation/radar").status_code == 401
    farmer = _register(client, "Farmer", "+8801700000881", "farmer")
    buyer = _register(client, "Buyer", "+8801700000882", "buyer")
    with SessionLocal() as db:
        moderator_user = User(name="Moderator", phone="+8801700000883", role="moderator",
                              password_hash=hash_password("SecureDemo!123"))
        db.add(moderator_user)
        db.add(ProductionCost(crop="onion", district="Faridpur", upazila="Sadar",
                              cost_per_kg=Decimal("40"), margin_rate=Decimal("0.10"),
                              range_rate=Decimal("0.05"), source_label="Synthetic test fixture",
                              simulated=True))
        db.commit()
    login = client.post("/api/v1/auth/login", json={"phone": "+8801700000883", "password": "SecureDemo!123"})
    moderator = {"access_token": login.json()["access_token"]}
    sale = client.post("/api/v1/transactions", headers=_auth(farmer), json={
        "buyer_id": buyer["user"]["id"], "quantity_kg": "10", "price_per_kg": "100",
        "district": "Faridpur", "upazila": "Sadar", "sale_date": date.today().isoformat(),
    })
    assert sale.status_code == 201
    assert client.get("/api/v1/moderation/radar", headers=_auth(farmer)).status_code == 403
    response = client.get("/api/v1/moderation/radar", headers=_auth(moderator))
    assert response.status_code == 200
    flag = response.json()["flags"][0]
    assert flag["entity_id"] == sale.json()["id"]
    assert flag["requires_human_review"] is True
    assert flag["threshold"] == {"lower_ratio_exclusive": 0.5, "upper_ratio_exclusive": 2.0}
    assert response.json()["automated_decision"] is False
    assert response.json()["calibration_status"] == "heuristic thresholds; not statistically validated"
    opened = client.post("/api/v1/moderation/cases", headers=_auth(moderator), json={
        "transaction_id": sale.json()["id"], "source": "radar",
        "title": "Price review", "summary": "The reported sale price needs contextual review.",
    })
    assert opened.status_code == 201
    assert opened.json()["source"] == "radar"
    updated_flags = client.get("/api/v1/moderation/radar", headers=_auth(moderator)).json()["flags"]
    linked_flag = next(item for item in updated_flags if item["entity_id"] == sale.json()["id"])
    assert linked_flag["moderation_case_id"] == opened.json()["id"]


def test_dispute_case_evidence_decision_and_appeal_lifecycle(client):
    farmer = _register(client, "Farmer", "+8801700000771", "farmer")
    buyer = _register(client, "Buyer", "+8801700000772", "buyer")
    with SessionLocal() as db:
        db.add(User(name="Moderator", phone="+8801700000773", role="moderator",
                    password_hash=hash_password("SecureDemo!123")))
        db.commit()
    moderator_login = client.post("/api/v1/auth/login", json={
        "phone": "+8801700000773", "password": "SecureDemo!123",
    })
    moderator = {"access_token": moderator_login.json()["access_token"]}
    sale = client.post("/api/v1/transactions", headers=_auth(farmer), json={
        "buyer_id": buyer["user"]["id"], "quantity_kg": "10", "price_per_kg": "40",
        "district": "Faridpur", "upazila": "Sadar", "sale_date": date.today().isoformat(),
    }).json()
    dispute = client.post(f"/api/v1/transactions/{sale['id']}/confirm", headers=_auth(buyer),
                          json={"confirm": False, "reason": "Weight is disputed"})
    assert dispute.status_code == 200

    opened = client.post("/api/v1/moderation/cases", headers=_auth(moderator), json={
        "transaction_id": sale["id"], "title": "Weight review", "summary": "Buyer disputes the reported sale weight.",
    })
    assert opened.status_code == 201, opened.text
    case_id = opened.json()["id"]
    evidence = client.post(f"/api/v1/moderation/cases/{case_id}/evidence", headers=_auth(farmer), json={
        "evidence_type": "text", "description": "Weighing slip reference: demo-001",
    })
    assert evidence.status_code == 201
    followup = client.post(f"/api/v1/moderation/cases/{case_id}/decision", headers=_auth(moderator), json={
        "decision": "needs_more_information", "reason": "Please provide the weighing slip reference.",
    })
    assert followup.status_code == 200
    assert followup.json()["status"] == "reviewing"
    extra_evidence = client.post(f"/api/v1/moderation/cases/{case_id}/evidence", headers=_auth(buyer), json={
        "evidence_type": "reference", "description": "Buyer-side scale calibration record reference.",
    })
    assert extra_evidence.status_code == 201
    decision = client.post(f"/api/v1/moderation/cases/{case_id}/decision", headers=_auth(moderator), json={
        "decision": "upheld", "reason": "The submitted record supports the reported quantity.",
    })
    assert decision.status_code == 200
    assert decision.json()["status"] == "resolved"
    appeal = client.post(f"/api/v1/moderation/cases/{case_id}/appeal", headers=_auth(farmer), json={
        "reason": "Please review the weighing record again with the buyer present.",
    })
    assert appeal.status_code == 201
    appeal_decision = client.post(f"/api/v1/moderation/cases/{case_id}/appeal/decision",
                                  headers=_auth(moderator), json={
        "upheld": False, "reason": "The appeal adds no new evidence to change the decision.",
    })
    assert appeal_decision.status_code == 200
    assert appeal_decision.json()["status"] == "rejected"


def test_logout_revokes_all_previously_issued_access_tokens(client):
    account = _register(client, "Farmer", "+8801700000661", "farmer")
    original_token = _auth(account)
    assert client.get("/api/v1/users/me", headers=original_token).status_code == 200
    logout = client.post("/api/v1/auth/logout", headers=original_token)
    assert logout.status_code == 204
    assert client.get("/api/v1/users/me", headers=original_token).status_code == 401

    login = client.post("/api/v1/auth/login", json={
        "phone": "+8801700000661", "password": "SecureDemo!123",
    })
    assert login.status_code == 200
    assert client.get("/api/v1/users/me", headers=_auth(login.json())).status_code == 200


def test_login_throttles_repeated_bad_credentials(client):
    for _ in range(10):
        response = client.post("/api/v1/auth/login", json={
            "phone": "+8801700000551", "password": "incorrect-password",
        })
        assert response.status_code == 401
        assert response.json()["detail"] == "Phone number or password is incorrect"
    blocked = client.post("/api/v1/auth/login", json={
        "phone": "+8801700000551", "password": "incorrect-password",
    })
    assert blocked.status_code == 429
    assert blocked.headers["retry-after"] == "900"


def test_radar_flags_transaction_bursts_and_overdue_declared_stock(client):
    farmer = _register(client, "Farmer", "+8801700000441", "farmer")
    buyer = _register(client, "Buyer", "+8801700000442", "buyer")
    with SessionLocal() as db:
        db.add(User(name="Moderator", phone="+8801700000443", role="moderator",
                    password_hash=hash_password("SecureDemo!123")))
        db.commit()
    moderator_login = client.post("/api/v1/auth/login", json={
        "phone": "+8801700000443", "password": "SecureDemo!123",
    })
    moderator = {"access_token": moderator_login.json()["access_token"]}

    for _ in range(6):
        response = client.post("/api/v1/transactions", headers=_auth(farmer), json={
            "buyer_id": buyer["user"]["id"], "quantity_kg": "10", "price_per_kg": "40",
            "district": "Faridpur", "upazila": "Sadar", "sale_date": date.today().isoformat(),
        })
        assert response.status_code == 201

    confirmed_sale = client.post("/api/v1/transactions", headers=_auth(farmer), json={
        "buyer_id": buyer["user"]["id"], "quantity_kg": "15", "price_per_kg": "40",
        "district": "Faridpur", "upazila": "Sadar", "sale_date": date.today().isoformat(),
    }).json()
    assert client.post(f"/api/v1/transactions/{confirmed_sale['id']}/confirm", headers=_auth(buyer),
                       json={"confirm": True}).status_code == 200
    with SessionLocal() as db:
        lot = db.scalar(select(InventoryLot))
        lot.purpose = "storage"
        lot.expected_release_date = datetime.now(timezone.utc) - timedelta(days=1)
        db.commit()

    response = client.get("/api/v1/moderation/radar", headers=_auth(moderator))
    assert response.status_code == 200
    flag_types = {flag["type"] for flag in response.json()["flags"]}
    assert "high_transaction_velocity" in flag_types
    assert "repeated_sale_terms" in flag_types
    assert "declared_stock_past_release_date" in flag_types
    velocity_flag = next(flag for flag in response.json()["flags"]
                         if flag["type"] == "high_transaction_velocity")
    assert velocity_flag["threshold_exclusive"] == 5


def test_retrieval_only_answers_cite_published_source_passages(client, monkeypatch):
    from app.services.llm import _local_model_settings

    monkeypatch.setenv("OLLAMA_BASE_URL", "")
    monkeypatch.setenv("OLLAMA_MODEL", "")
    _local_model_settings.cache_clear()
    farmer = _register(client, "Farmer", "+8801700000221", "farmer")
    with SessionLocal() as db:
        db.add(User(name="Administrator", phone="+8801700000222", role="admin",
                    password_hash=hash_password("SecureDemo!123")))
        db.commit()
    admin_login = client.post("/api/v1/auth/login", json={
        "phone": "+8801700000222", "password": "SecureDemo!123",
    })
    admin = {"access_token": admin_login.json()["access_token"]}

    created = client.post("/api/v1/knowledge/documents", headers=_auth(admin), json={
        "title": "Example onion handling guidance", "language": "en",
        "content": "Onion storage requires dry, ventilated space. Keep harvested onions away from moisture.",
        "source_label": "Synthetic test source", "source_uri": "https://example.org/onion-storage",
        "synthetic": True,
    })
    assert created.status_code == 201, created.text
    document_id = created.json()["id"]
    draft_answer = client.get("/api/v1/assistant/answer?question=onion%20storage")
    assert draft_answer.status_code == 200
    assert draft_answer.json()["citations"] == []

    assert client.post(f"/api/v1/knowledge/documents/{document_id}/publish", headers=_auth(farmer)).status_code == 403
    published = client.post(f"/api/v1/knowledge/documents/{document_id}/publish", headers=_auth(admin))
    assert published.status_code == 200
    answer = client.get("/api/v1/assistant/answer?question=onion%20storage")
    body = answer.json()
    assert body["mode"] == "retrieval_only"
    assert body["answer"] is None
    assert body["evidence_count"] == 1
    assert body["citations"][0]["source_uri"] == "https://example.org/onion-storage"
    assert body["citations"][0]["synthetic"] is True
    assert "Onion storage requires dry" in body["citations"][0]["passage"]

    bangla_document = client.post("/api/v1/knowledge/documents", headers=_auth(admin), json={
        "title": "বাংলা সংরক্ষণ নির্দেশনা", "language": "bn",
        "content": "পেঁয়াজ শুকনো ও বাতাস চলাচল করে এমন স্থানে সংরক্ষণ করুন। ভেজা জায়গা এড়িয়ে চলুন।",
        "source_label": "কৃত্রিম পরীক্ষার উৎস", "source_uri": "https://example.org/bn/onion-storage",
        "synthetic": True,
    })
    assert bangla_document.status_code == 201
    assert client.post(f"/api/v1/knowledge/documents/{bangla_document.json()['id']}/publish",
                       headers=_auth(admin)).status_code == 200
    bangla_answer = client.get("/api/v1/assistant/answer?question=%E0%A6%AA%E0%A7%87%E0%A6%81%E0%A6%AF%E0%A6%BC%E0%A6%BE%E0%A6%9C%20%E0%A6%B8%E0%A6%82%E0%A6%B0%E0%A6%95%E0%A7%8D%E0%A6%B7%E0%A6%A3")
    assert bangla_answer.status_code == 200
    assert bangla_answer.json()["citations"][0]["language"] == "bn"
