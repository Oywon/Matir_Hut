def test_request_id_is_returned_without_logging_credentials(client, caplog):
    caplog.set_level("INFO", logger="app.request")
    password = "SensitiveValue!123"
    response = client.post("/api/v1/auth/login", json={
        "phone": "+8801700000999", "password": password,
    })

    assert response.status_code == 401
    assert len(response.headers["X-Request-ID"]) == 32
    assert "request_completed" in caplog.text
    assert "SensitiveValue!123" not in caplog.text
    assert "+8801700000999" not in caplog.text
