"""Auth and tenancy API tests (Milestone 2)."""

from __future__ import annotations

import os
import uuid

import psycopg
import pytest
from fastapi.testclient import TestClient

from app.core.config import clear_settings_cache, get_settings
from app.core.security import mint_demo_token
from app.db.session import reset_database_state
from app.main import create_app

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
    app = create_app()
    return TestClient(app)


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
        cur.execute("delete from projects where tenant_id = any(%s)", (tenant_ids,))
        cur.execute("delete from tenants where id = any(%s)", (tenant_ids,))
        cur.execute("delete from profiles where id = any(%s)", (user_ids,))
        conn.commit()


def test_auth_missing_token_returns_401() -> None:
    with _make_client(database_url="") as client:
        r = client.get("/api/tenants/current")
    assert r.status_code == 401
    assert r.json()["error"]["code"] == "UNAUTHORIZED"
    assert r.json()["error"]["request_id"]


def test_auth_forged_token_returns_401() -> None:
    with _make_client(database_url="") as client:
        r = client.get("/api/tenants/current", headers={"Authorization": "Bearer nope.nope.nope"})
    assert r.status_code == 401
    assert r.json()["error"]["code"] == "UNAUTHORIZED"


def test_auth_expired_token_returns_401() -> None:
    token = mint_demo_token(
        user_id=uuid.uuid4(),
        email="expired@example.test",
        expires_in_seconds=-10,
    )
    with _make_client(database_url="") as client:
        r = client.get("/api/tenants/current", headers={"Authorization": f"Bearer {token}"})
    assert r.status_code == 401
    assert "expired" in r.json()["error"]["message"].lower()


def test_demo_mode_no_db_bootstraps_principal() -> None:
    user_id = uuid.uuid4()
    with _make_client(database_url="") as client:
        r = client.get("/api/tenants/current", headers=_auth(user_id, "demo@example.test"))
    assert r.status_code == 200
    body = r.json()
    assert body["plan"] == "demo"
    assert body["role"] == "owner"
    assert body["name"] == "Demo Workspace"


@pytest.mark.skipif(not TEST_DB, reason="needs REPORX_TEST_DATABASE_URL")
def test_bootstrap_first_login_creates_tenant_and_owner() -> None:
    user_id = uuid.uuid4()
    tenant_ids: list[uuid.UUID] = []
    try:
        with _make_client(database_url=TEST_DB) as client:
            r1 = client.get("/api/tenants/current", headers=_auth(user_id, "owner@example.test"))
            r2 = client.get("/api/tenants/current", headers=_auth(user_id, "owner@example.test"))
        assert r1.status_code == 200
        assert r2.status_code == 200
        b1 = r1.json()
        b2 = r2.json()
        assert b1["role"] == "owner"
        assert b1["id"] == b2["id"]
        tenant_ids.append(uuid.UUID(b1["id"]))
    finally:
        _cleanup(tenant_ids=tenant_ids, user_ids=[user_id])


@pytest.mark.skipif(not TEST_DB, reason="needs REPORX_TEST_DATABASE_URL")
def test_jwt_tenant_claim_must_match_membership() -> None:
    user_id = uuid.uuid4()
    other_tenant = uuid.uuid4()
    tenant_ids: list[uuid.UUID] = []
    try:
        with _make_client(database_url=TEST_DB) as client:
            # bootstrap real tenant
            r = client.get("/api/tenants/current", headers=_auth(user_id, "claim@example.test"))
            assert r.status_code == 200
            tenant_ids.append(uuid.UUID(r.json()["id"]))
            # claim a tenant the user does not belong to
            r2 = client.get(
                "/api/tenants/current",
                headers=_auth(user_id, "claim@example.test", tenant_id=other_tenant),
            )
        assert r2.status_code == 403
        assert r2.json()["error"]["code"] == "FORBIDDEN"
    finally:
        _cleanup(tenant_ids=tenant_ids, user_ids=[user_id])


@pytest.mark.skipif(not TEST_DB, reason="needs REPORX_TEST_DATABASE_URL")
def test_first_request_with_persisted_token_bootstraps_under_rls(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """A saved token hitting /auth/me first must bootstrap the profile under RLS.

    Regression: the profile lookup ran before the per-request user context was
    set, so the row was invisible under row-level security and the fallback
    INSERT failed `profile_scope` -- a 500 on reload (or any second tab) that
    only appeared once the API ran as a non-bypass database role.
    """
    monkeypatch.setenv("DATABASE_APP_ROLE", "reporx_app")
    user_id = uuid.uuid4()
    tenant_ids: list[uuid.UUID] = []
    try:
        with _make_client(database_url=TEST_DB) as client:
            # No prior /auth/demo-token call: this is the reload path.
            me = client.get("/api/auth/me", headers=_auth(user_id, "reload@example.test"))
            assert me.status_code == 200, me.text
            assert me.json()["role"] == "owner"
            tenant_ids.append(uuid.UUID(me.json()["tenant_id"]))

            # The same context can then read its own tenant.
            tenant = client.get(
                "/api/tenants/current",
                headers=_auth(user_id, "reload@example.test"),
            )
            assert tenant.status_code == 200, tenant.text
    finally:
        _cleanup(tenant_ids=tenant_ids, user_ids=[user_id])


@pytest.mark.skipif(not TEST_DB, reason="needs REPORX_TEST_DATABASE_URL")
def test_cross_tenant_read_is_blocked_by_rls() -> None:
    owner_a = uuid.uuid4()
    owner_b = uuid.uuid4()
    tenant_ids: list[uuid.UUID] = []
    try:
        with _make_client(database_url=TEST_DB) as client:
            ra = client.get("/api/tenants/current", headers=_auth(owner_a, "a@example.test"))
            rb = client.get("/api/tenants/current", headers=_auth(owner_b, "b@example.test"))
            assert ra.status_code == 200 and rb.status_code == 200
            tenant_a = uuid.UUID(ra.json()["id"])
            tenant_b = uuid.UUID(rb.json()["id"])
            tenant_ids.extend([tenant_a, tenant_b])

            # A tries to use B's tenant id in token claim -> forbidden by membership check.
            cross = client.get(
                "/api/tenants/current",
                headers=_auth(owner_a, "a@example.test", tenant_id=tenant_b),
            )
            assert cross.status_code == 403

            # Also verify actual DB isolation under RLS context for tenant A.
            with psycopg.connect(_db_url()) as conn, conn.cursor() as cur:
                cur.execute("set role reporx_app")
                cur.execute("select set_config('app.tenant_id', %s, true)", (str(tenant_a),))
                cur.execute("select set_config('app.user_id', %s, true)", (str(owner_a),))
                cur.execute("select count(*) from tenants where id = %s", (tenant_b,))
                assert cur.fetchone() == (0,)
                conn.rollback()
    finally:
        _cleanup(tenant_ids=tenant_ids, user_ids=[owner_a, owner_b])


@pytest.mark.skipif(not TEST_DB, reason="needs REPORX_TEST_DATABASE_URL")
def test_member_crud_and_rbac_matrix() -> None:
    owner = uuid.uuid4()
    viewer = uuid.uuid4()
    editor = uuid.uuid4()
    tenant_ids: list[uuid.UUID] = []
    try:
        with _make_client(database_url=TEST_DB) as client:
            # owner bootstraps tenant
            r = client.get("/api/tenants/current", headers=_auth(owner, "owner2@example.test"))
            assert r.status_code == 200
            tenant_id = uuid.UUID(r.json()["id"])
            tenant_ids.append(tenant_id)

            # viewer cannot list members? viewer is not a member yet -> forbidden
            r_forbidden = client.get(
                "/api/tenants/current/members",
                headers=_auth(viewer, "viewer@example.test", tenant_id=tenant_id),
            )
            assert r_forbidden.status_code == 403

            # owner adds viewer
            add_viewer = client.post(
                "/api/tenants/current/members",
                headers=_auth(owner, "owner2@example.test", tenant_id=tenant_id),
                json={"email": "viewer@example.test", "role": "viewer", "user_id": str(viewer)},
            )
            assert add_viewer.status_code == 201
            assert add_viewer.json()["role"] == "viewer"

            # viewer can list but cannot add
            list_ok = client.get(
                "/api/tenants/current/members",
                headers=_auth(viewer, "viewer@example.test", tenant_id=tenant_id),
            )
            assert list_ok.status_code == 200
            assert list_ok.json()["total"] >= 2

            add_denied = client.post(
                "/api/tenants/current/members",
                headers=_auth(viewer, "viewer@example.test", tenant_id=tenant_id),
                json={"email": "new@example.test", "role": "viewer", "user_id": str(uuid.uuid4())},
            )
            assert add_denied.status_code == 403

            # owner promotes viewer -> editor (patch)
            patch = client.patch(
                f"/api/tenants/current/members/{viewer}",
                headers=_auth(owner, "owner2@example.test", tenant_id=tenant_id),
                json={"role": "editor"},
            )
            assert patch.status_code == 200
            assert patch.json()["role"] == "editor"

            # add editor as member then remove
            add_editor = client.post(
                "/api/tenants/current/members",
                headers=_auth(owner, "owner2@example.test", tenant_id=tenant_id),
                json={"email": "editor@example.test", "role": "editor", "user_id": str(editor)},
            )
            assert add_editor.status_code == 201
            delete = client.delete(
                f"/api/tenants/current/members/{editor}",
                headers=_auth(owner, "owner2@example.test", tenant_id=tenant_id),
            )
            assert delete.status_code == 204

            # missing member -> 404
            missing = client.patch(
                f"/api/tenants/current/members/{uuid.uuid4()}",
                headers=_auth(owner, "owner2@example.test", tenant_id=tenant_id),
                json={"role": "viewer"},
            )
            assert missing.status_code == 404

            # duplicate add -> 409
            dup = client.post(
                "/api/tenants/current/members",
                headers=_auth(owner, "owner2@example.test", tenant_id=tenant_id),
                json={"email": "viewer@example.test", "role": "viewer", "user_id": str(viewer)},
            )
            assert dup.status_code == 409
    finally:
        _cleanup(tenant_ids=tenant_ids, user_ids=[owner, viewer, editor])
