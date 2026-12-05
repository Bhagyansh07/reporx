"""Public demo sign-in, run history, and static-UI wiring for deployment."""

from __future__ import annotations

import os
import uuid

import psycopg
import pytest
from fastapi.testclient import TestClient

from app.core.config import Settings, clear_settings_cache, get_settings
from app.core.security import mint_demo_token, verify_bearer_token
from app.db.session import reset_database_state
from app.main import create_app, frontend_directory

TEST_DB = os.environ.get("REPORX_TEST_DATABASE_URL")


def _make_client(*, database_url: str | None = None) -> TestClient:
    os.environ["APP_ENV"] = "test"
    os.environ["DEMO_MODE"] = "true"
    os.environ["SUPABASE_JWT_SECRET"] = ""
    if database_url is not None:
        os.environ["DATABASE_URL"] = database_url
    clear_settings_cache()
    reset_database_state()
    get_settings()
    return TestClient(create_app())


def _auth(user_id: uuid.UUID, email: str, *, tenant_id: uuid.UUID | None = None) -> dict[str, str]:
    token = mint_demo_token(user_id=user_id, email=email, tenant_id=tenant_id)
    return {"Authorization": f"Bearer {token}"}


def _db_url() -> str:
    assert TEST_DB
    return TEST_DB.replace("postgresql+psycopg://", "postgresql://")


def _cleanup(*, tenant_ids: list[uuid.UUID], user_ids: list[uuid.UUID]) -> None:
    if not TEST_DB:
        return
    with psycopg.connect(_db_url()) as conn, conn.cursor() as cur:
        cur.execute(
            "delete from memberships where tenant_id = any(%s) or user_id = any(%s)",
            (tenant_ids, user_ids),
        )
        cur.execute("delete from approvals where tenant_id = any(%s)", (tenant_ids,))
        cur.execute("delete from run_events where tenant_id = any(%s)", (tenant_ids,))
        cur.execute("delete from run_nodes where tenant_id = any(%s)", (tenant_ids,))
        cur.execute("delete from runs where tenant_id = any(%s)", (tenant_ids,))
        cur.execute("delete from projects where tenant_id = any(%s)", (tenant_ids,))
        cur.execute("delete from tenants where id = any(%s)", (tenant_ids,))
        cur.execute("delete from profiles where id = any(%s)", (user_ids,))
        conn.commit()


def test_demo_token_is_stable_and_verifiable(client: TestClient) -> None:
    first = client.post("/api/auth/demo-token", json={"client_id": "browser-abc-123"})
    assert first.status_code == 200, first.text
    body = first.json()
    assert body["demo"] is True
    assert body["expires_in"] >= 300
    assert body["user"]["role"] == "owner"
    assert "access_token" in body
    assert "secret" not in first.text.lower()

    claims = verify_bearer_token(body["access_token"])
    assert claims["sub"] == body["user"]["id"]
    assert claims["tenant_id"] == body["user"]["tenant_id"]
    assert claims["app_role"] == "owner"

    second = client.post("/api/auth/demo-token", json={"client_id": "browser-abc-123"})
    assert second.json()["user"]["id"] == body["user"]["id"]
    assert second.json()["user"]["tenant_id"] == body["user"]["tenant_id"]


def test_demo_token_validates_client_id(client: TestClient) -> None:
    bad = client.post("/api/auth/demo-token", json={"client_id": "x"})
    assert bad.status_code == 422
    assert bad.json()["error"]["code"] == "VALIDATION"


def test_auth_me_returns_the_demo_principal(client: TestClient) -> None:
    token = client.post("/api/auth/demo-token", json={"client_id": "browser-me-123"}).json()
    me = client.get(
        "/api/auth/me",
        headers={"Authorization": f"Bearer {token['access_token']}"},
    )
    assert me.status_code == 200, me.text
    assert me.json()["email"] == token["user"]["email"]
    assert me.json()["demo"] is True


def test_demo_sign_in_is_disabled_outside_demo_mode(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    from app.api.routes import auth as auth_route

    class _Settings:
        demo_mode = False
        demo_token_ttl_seconds = 3600

    monkeypatch.setattr(auth_route, "get_settings", lambda: _Settings())
    response = client.post("/api/auth/demo-token", json={"client_id": "browser-prod-123"})
    assert response.status_code == 403
    assert response.json()["error"]["code"] == "FORBIDDEN"


def test_frontend_directory_returns_none_without_a_build(
    monkeypatch: pytest.MonkeyPatch, tmp_path
) -> None:
    from app import main as main_module

    class _Settings:
        frontend_dir = str(tmp_path / "missing-ui")

    monkeypatch.setattr(main_module, "get_settings", lambda: _Settings())
    assert frontend_directory() is None


def test_frontend_directory_finds_a_build(monkeypatch: pytest.MonkeyPatch, tmp_path) -> None:
    from app import main as main_module

    ui = tmp_path / "ui"
    ui.mkdir()
    (ui / "index.html").write_text("<!doctype html><title>RepoRx</title>", encoding="utf-8")

    class _Settings:
        frontend_dir = str(ui)

    monkeypatch.setattr(main_module, "get_settings", lambda: _Settings())
    assert frontend_directory() == ui


def test_ollama_is_not_configured_by_the_localhost_default(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.delenv("OLLAMA_BASE_URL", raising=False)
    settings = Settings(_env_file=None)
    assert settings.ollama_base_url  # the dev default still exists
    assert settings.ollama_configured is False


def test_ollama_is_configured_when_the_operator_sets_it(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("OLLAMA_BASE_URL", "http://127.0.0.1:11434")
    settings = Settings(_env_file=None)
    assert settings.ollama_configured is True


@pytest.mark.skipif(not TEST_DB, reason="needs REPORX_TEST_DATABASE_URL")
def test_run_history_is_scoped_and_newest_first() -> None:
    owner = uuid.uuid4()
    tenant_ids: list[uuid.UUID] = []
    try:
        with _make_client(database_url=TEST_DB) as client:
            headers = _auth(owner, "history-owner@example.test")
            tenant = uuid.UUID(client.get("/api/tenants/current", headers=headers).json()["id"])
            tenant_ids.append(tenant)
            headers = _auth(owner, "history-owner@example.test", tenant_id=tenant)
            project = client.post("/api/projects", headers=headers, json={"name": "History Target"})
            project_id = project.json()["id"]

            for _ in range(2):
                created = client.post(
                    "/api/runs",
                    headers=headers,
                    json={"project_id": project_id, "brief": "Build a small inventory app"},
                )
                assert created.status_code == 202, created.text

            history = client.get("/api/runs", headers=headers, params={"project_id": project_id})
            assert history.status_code == 200, history.text
            items = history.json()
            assert len(items) == 2
            assert all(item["project_id"] == project_id for item in items)
            assert len({item["id"] for item in items}) == 2
            assert all(item["node_count"] == 12 for item in items)
            assert items[0]["status"] in {"passed", "failed", "blocked"}
    finally:
        _cleanup(tenant_ids=tenant_ids, user_ids=[owner])
