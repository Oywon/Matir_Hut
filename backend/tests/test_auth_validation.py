def test_registration_trims_phone_before_duplicate_lookup(client):
    payload = {
        "name": "Phone owner",
        "phone": "+8801700000901",
        "password": "LongEnough!123",
        "role": "farmer",
    }
    assert client.post("/api/v1/auth/register", json=payload).status_code == 201

    duplicate = {**payload, "phone": "  +8801700000901  "}
    response = client.post("/api/v1/auth/register", json=duplicate)
    assert response.status_code == 409
