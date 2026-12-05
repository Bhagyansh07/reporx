"""Platform-admin tenant view (Milestone 9: /admin behind role check)."""

from __future__ import annotations

import os
import uuid

import psycopg
import pytest
from fastapi.testclient import TestClient

from app.core.config import clear_settings_cache
from app.core.security import mint_demo_token
from app.db.session import reset_database_state
from app.main import create_app

TEST_DB = os.environ.get("REPORX_TEST_DATABASE_URL")


def _auth(
    user_id: uuid.UUID,
    email: str,
    *,
    tenant_id: uuid.UUID | None = None,
    app_role: str | None = None,
) -> dict[str, str]:
    token = mint_demo_token(
        user_id=user_id,
        email=email,
        tenant_id=tenant_id,
        app_role=app_role,
    )
    return {"Authorization": f"Bearer {token}"}


def test_admin_tenants_keyless_demo_owner(client: TestClient) -> None:
    user = uuid.uuid4()
    response = client.get(
        "/api/admin/tenants",
        headers=_auth(user, "admin-demo@example.test"),
    )
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["total"] == 1
    assert body["simulated"] is True
    assert body["items"][0]["name"] == "Demo Workspace"


def test_admin_tenants_rejects_non_owner_in_demo(client: TestClient) -> None:
    user = uuid.uuid4()
    response = client.get(
        "/api/admin/tenants",
        headers=_auth(user, "viewer-demo@example.test", app_role="viewer"),
    )
    assert response.status_code == 403, response.text
    assert response.json()["error"]["code"] == "FORBIDDEN"


def test_admin_tenants_accepts_configured_admin_email(client: TestClient) -> None:
    user = uuid.uuid4()
    os.environ["ADMIN_EMAILS"] = "platform-admin@example.test"
    clear_settings_cache()
    try:
        response = client.get(
            "/api/admin/tenants",
            headers=_auth(user, "platform-admin@example.test", app_role="viewer"),
        )
        assert response.status_code == 200, response.text
        assert response.json()["total"] >= 1
    finally:
        os.environ["ADMIN_EMAILS"] = ""
        clear_settings_cache()


@pytest.mark.skipif(not TEST_DB, reason="needs REPORX_TEST_DATABASE_URL")
def test_admin_tenants_lists_all_tenants_for_platform_admin() -> None:
    admin = uuid.uuid4()
    other = uuid.uuid4()
    tenant_ids: list[uuid.UUID] = []
    db_url = TEST_DB.replace("postgresql+psycopg://", "postgresql://")
    os.environ["DEMO_MODE"] = "true"
    os.environ["SUPABASE_JWT_SECRET"] = ""
    os.environ["RATE_LIMIT_ENABLED"] = "false"
    os.environ["DATABASE_URL"] = TEST_DB
    os.environ["ADMIN_EMAILS"] = "platform-admin-db@example.test"
    clear_settings_cache()
    reset_database_state()
    try:
        with TestClient(create_app()) as client:
            for user, email in (
                (admin, "platform-admin-db@example.test"),
                (other, "other-tenant-db@example.test"),
            ):
                current = client.get("/api/tenants/current", headers=_auth(user, email))
                assert current.status_code == 200, current.text
                tenant_ids.append(uuid.UUID(current.json()["id"]))

            response = client.get(
                "/api/admin/tenants",
                headers=_auth(admin, "platform-admin-db@example.test", app_role="viewer"),
            )
            assert response.status_code == 200, response.text
            body = response.json()
            assert body["scoped"] is False
            returned = {uuid.UUID(item["id"]) for item in body["items"]}
            assert set(tenant_ids).issubset(returned)
            assert all(item["members"] >= 1 for item in body["items"])
    finally:
        os.environ["ADMIN_EMAILS"] = ""
        os.environ["DATABASE_URL"] = ""
        clear_settings_cache()
        reset_database_state()
        if TEST_DB:
            with psycopg.connect(db_url) as conn, conn.cursor() as cur:
                cur.execute("delete from memberships where tenant_id = any(%s)", (tenant_ids,))
                cur.execute("delete from tenants where id = any(%s)", (tenant_ids,))
                cur.execute("delete from profiles where id = any(%s)", ([admin, other],))
                conn.commit()
