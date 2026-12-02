def test_readiness_probe_confirms_database_connectivity(client):
    response = client.get("/api/v1/ready")
    assert response.status_code == 200
    assert response.json() == {"status": "ready"}


def test_liveness_probe_does_not_claim_database_readiness(client):
    response = client.get("/api/v1/health")
    assert response.status_code == 200
    assert response.json() == {"status": "alive"}


def test_openapi_includes_frontend_request_examples(client):
    response = client.get("/api/openapi.json")
    assert response.status_code == 200
    schemas = response.json()["components"]["schemas"]
    assert schemas["SaleCreate"]["examples"][0]["quantity_kg"] == "120.500"
    assert schemas["ConfirmationRequest"]["examples"][1]["confirm"] is False
    assert schemas["CaseCreate"]["examples"][0]["source"] == "radar"
    assert schemas["KnowledgeDocumentCreate"]["examples"][0]["synthetic"] is True
