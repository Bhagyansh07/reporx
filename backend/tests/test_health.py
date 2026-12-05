from __future__ import annotations

from fastapi.testclient import TestClient


def test_health_is_ok_without_database(client: TestClient) -> None:
    response = client.get("/api/health")
    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "ok"
    assert body["service"] == "reporx"
    assert body["demo_mode"] is True
    assert body["database"] == "not_configured"


def test_health_returns_request_id(client: TestClient) -> None:
    response = client.get("/api/health")
    assert response.headers.get("x-request-id")


def test_request_id_is_echoed_when_valid(client: TestClient) -> None:
    response = client.get("/api/health", headers={"X-Request-ID": "abc123"})
    assert response.headers["x-request-id"] == "abc123"


def test_root_points_at_docs_and_health(client: TestClient) -> None:
    response = client.get("/")
    assert response.status_code == 200
    body = response.json()
    assert body["name"] == "RepoRx API"
    assert body["docs"] == "/api/docs"
