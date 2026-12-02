from app import api
from app.core.db import SessionLocal
from app.models import User


def test_production_registration_requires_verified_phone_before_login(client, monkeypatch):
    monkeypatch.setattr(api.settings, "app_env", "production")
    delivered = []
    monkeypatch.setattr(api, "deliver_phone_verification_code",
                        lambda **kwargs: delivered.append(kwargs))
    codes = iter((123456,))
    monkeypatch.setattr(api.secrets, "randbelow", lambda _bound: next(codes))
    registration = client.post("/api/v1/auth/register", json={
        "name": "Verified farmer", "phone": "+8801700000611",
        "password": "VerifyPhone!123", "role": "farmer",
    })
    assert registration.status_code == 202, registration.text
    assert registration.json()["verification_required"] is True
    assert "access_token" not in registration.json()
    assert delivered[0]["code"] == "123456"
    login = client.post("/api/v1/auth/login", json={
        "phone": "+8801700000611", "password": "VerifyPhone!123",
    })
    assert login.status_code == 403
    verify = client.post("/api/v1/auth/phone-verification/confirm", json={
        "phone": "+8801700000611", "code": "123456",
    })
    assert verify.status_code == 200, verify.text
    login = client.post("/api/v1/auth/login", json={
        "phone": "+8801700000611", "password": "VerifyPhone!123",
    })
    assert login.status_code == 200
    assert login.json()["user"]["phone_verified"] is True
    assert client.post("/api/v1/auth/phone-verification/confirm", json={
        "phone": "+8801700000611", "code": "123456",
    }).status_code == 400


def test_openapi_documents_registration_201_and_202_contracts(client):
    schema = client.get("/api/openapi.json").json()
    register = schema["paths"]["/api/v1/auth/register"]["post"]["responses"]
    assert register["201"]["content"]["application/json"]["schema"]["$ref"].endswith("AuthResponse")
    assert register["202"]["content"]["application/json"]["schema"]["$ref"].endswith(
        "RegistrationPendingResponse"
    )


def test_failed_verification_delivery_does_not_create_account(client, monkeypatch):
    monkeypatch.setattr(api.settings, "app_env", "production")

    def fail_delivery(**kwargs):
        raise api.SmsDeliveryUnavailable("provider unavailable")

    monkeypatch.setattr(api, "deliver_phone_verification_code", fail_delivery)
    response = client.post("/api/v1/auth/register", json={
        "name": "No delivery farmer", "phone": "+8801700000612",
        "password": "VerifyPhone!123", "role": "farmer",
    })
    assert response.status_code == 503
    with SessionLocal() as db:
        assert db.query(User).filter(User.phone == "+8801700000612").first() is None
