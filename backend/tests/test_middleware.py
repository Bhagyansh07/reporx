"""Payload size guard tests (brain/07_API_CONTRACT.md §5)."""

from __future__ import annotations

from fastapi.testclient import TestClient

from app.core.middleware import MAX_JSON_BYTES, MAX_UPLOAD_BYTES


def _oversized(client: TestClient, path: str, content_type: str, size: int):
    return client.post(
        path,
        content=b"{}",
        headers={"Content-Type": content_type, "Content-Length": str(size)},
    )


def test_json_body_over_one_megabyte_is_rejected(client: TestClient) -> None:
    response = _oversized(client, "/api/analyze", "application/json", MAX_JSON_BYTES + 1)
    assert response.status_code == 413, response.text
    assert response.json()["error"]["code"] == "VALIDATION"


def test_upload_over_twenty_five_megabytes_is_rejected(client: TestClient) -> None:
    response = _oversized(
        client,
        "/api/analyze",
        "multipart/form-data; boundary=x",
        MAX_UPLOAD_BYTES + 1,
    )
    assert response.status_code == 413, response.text
    assert response.json()["error"]["code"] == "IMPORT_REJECTED"


def test_normal_sized_body_passes_the_guard(client: TestClient) -> None:
    response = client.post("/api/analyze", json={"prompt": "Build a booking app"})
    assert response.status_code == 200, response.text


def test_security_headers_are_present(client: TestClient) -> None:
    response = client.get("/api/health")
    assert response.status_code == 200
    assert response.headers["x-content-type-options"] == "nosniff"
    assert response.headers["x-frame-options"] == "DENY"
    assert response.headers["referrer-policy"] == "no-referrer"
    assert "camera=()" in response.headers["permissions-policy"]
    assert "strict-transport-security" not in response.headers


def test_rejections_keep_cors_headers(client: TestClient) -> None:
    response = client.post(
        "/api/analyze",
        content=b"{}",
        headers={
            "Origin": "http://localhost:3000",
            "Content-Type": "application/json",
            "Content-Length": str(MAX_JSON_BYTES + 1),
        },
    )
    assert response.status_code == 413, response.text
    assert response.headers["access-control-allow-origin"] == "http://localhost:3000"
    assert response.headers["x-request-id"]


def test_origin_lock_requires_the_edge_secret(monkeypatch) -> None:
    from app.core.config import clear_settings_cache
    from app.main import create_app

    monkeypatch.setenv("ORIGIN_SHARED_SECRET", "edge-test-secret")
    clear_settings_cache()
    try:
        with TestClient(create_app()) as locked:
            blocked = locked.get("/api/meta/config")
            assert blocked.status_code == 403, blocked.text
            assert blocked.json()["error"]["code"] == "FORBIDDEN"

            # Render's probe and the warm-up cron must never be locked out.
            assert locked.get("/api/health").status_code == 200

            assert (
                locked.get(
                    "/api/meta/config",
                    headers={"X-Origin-Secret": "edge-test-secret"},
                ).status_code
                == 200
            )
            assert (
                locked.get(
                    "/api/meta/config",
                    headers={"X-Origin-Secret": "wrong"},
                ).status_code
                == 403
            )
    finally:
        clear_settings_cache()
