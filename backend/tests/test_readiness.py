def test_readiness_probe_confirms_database_connectivity(client):
    response = client.get("/api/v1/ready")
    assert response.status_code == 200
    assert response.json() == {"status": "ready"}


def test_liveness_probe_does_not_claim_database_readiness(client):
    response = client.get("/api/v1/health")
    assert response.status_code == 200
    assert response.json() == {"status": "alive"}
