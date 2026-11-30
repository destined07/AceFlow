from fastapi.testclient import TestClient


def test_health_reports_real_database_status(client: TestClient) -> None:
    response = client.get("/api/health")
    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "ok"
    assert body["service"] == "aceflow-api"
    assert body["phase"] == "2"
    assert body["database"] == "ok"
    assert body["llm_provider"] == "fake"


def test_bare_health_alias_matches_canonical_route(client: TestClient) -> None:
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json() == client.get("/api/health").json()


def test_openapi_contract_is_served(client: TestClient) -> None:
    response = client.get("/openapi.json")
    assert response.status_code == 200
    spec = response.json()
    assert spec["info"]["title"] == "AceFlow API"
    assert "/api/health" in spec["paths"]
    assert "/health" in spec["paths"]
