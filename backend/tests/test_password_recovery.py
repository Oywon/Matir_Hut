from app import api


def test_password_recovery_uses_uniform_request_and_revokes_existing_tokens(client, monkeypatch):
    deliveries = []
    monkeypatch.setattr(api, "deliver_password_reset_code",
                        lambda **kwargs: deliveries.append(kwargs))
    codes = iter((1, 2))
    monkeypatch.setattr(api.secrets, "randbelow", lambda _bound: next(codes))
    registered = client.post("/api/v1/auth/register", json={
        "name": "Recovery farmer", "phone": "+8801700000711",
        "password": "OldPassword!123", "role": "farmer",
    }).json()
    old_refresh = registered["refresh_token"]
    old_headers = {"Authorization": f"Bearer {registered['access_token']}"}
    existing = client.post("/api/v1/auth/password-reset/request", json={"phone": "+8801700000711"})
    unknown = client.post("/api/v1/auth/password-reset/request", json={"phone": "+8801700000712"})
    assert existing.status_code == unknown.status_code == 202
    assert existing.json() == unknown.json()
    assert "code" in deliveries[0]
    client.post("/api/v1/auth/password-reset/request", json={"phone": "+8801700000711"})
    stale_code, active_code = deliveries[0]["code"], deliveries[1]["code"]
    stale = client.post("/api/v1/auth/password-reset/confirm", json={
        "phone": "+8801700000711", "code": stale_code,
        "new_password": "NewPassword!456",
    })
    assert stale.status_code == 400
    reset = client.post("/api/v1/auth/password-reset/confirm", json={
        "phone": "+8801700000711", "code": active_code,
        "new_password": "NewPassword!456",
    })
    assert reset.status_code == 200, reset.text
    assert client.get("/api/v1/users/me", headers=old_headers).status_code == 401
    assert client.post("/api/v1/auth/refresh", json={"refresh_token": old_refresh}).status_code == 401
    new_login = client.post("/api/v1/auth/login", json={
        "phone": "+8801700000711", "password": "NewPassword!456",
    })
    assert new_login.status_code == 200
    replay = client.post("/api/v1/auth/password-reset/confirm", json={
        "phone": "+8801700000711", "code": active_code,
        "new_password": "AnotherPassword!789",
    })
    assert replay.status_code == 400


def test_password_reset_wrong_code_is_limited(client, monkeypatch):
    delivered = {}
    monkeypatch.setattr(api, "deliver_password_reset_code", lambda **kwargs: delivered.update(kwargs))
    client.post("/api/v1/auth/register", json={
        "name": "Recovery buyer", "phone": "+8801700000713",
        "password": "OldPassword!123", "role": "buyer",
    })
    client.post("/api/v1/auth/password-reset/request", json={"phone": "+8801700000713"})
    for _ in range(5):
        response = client.post("/api/v1/auth/password-reset/confirm", json={
            "phone": "+8801700000713", "code": "999999" if delivered["code"] != "999999" else "000000",
            "new_password": "NewPassword!456",
        })
        assert response.status_code == 400
