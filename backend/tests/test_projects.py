"""Projects API tests (Milestone 3, T-030)."""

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


def _tenant_for(client: TestClient, user_id: uuid.UUID, email: str) -> uuid.UUID:
    r = client.get("/api/tenants/current", headers=_auth(user_id, email))
    assert r.status_code == 200, r.text
    return uuid.UUID(r.json()["id"])


def test_projects_require_auth() -> None:
    with _make_client(database_url="") as client:
        r = client.get("/api/projects")
    assert r.status_code == 401
    assert r.json()["error"]["code"] == "UNAUTHORIZED"


def test_projects_without_database_are_unavailable() -> None:
    user_id = uuid.uuid4()
    with _make_client(database_url="") as client:
        r = client.get("/api/projects", headers=_auth(user_id, "nodb@example.test"))
    assert r.status_code == 503
    assert r.json()["error"]["code"] == "SERVICE_UNAVAILABLE"


@pytest.mark.skipif(not TEST_DB, reason="needs REPORX_TEST_DATABASE_URL")
def test_project_crud_lifecycle() -> None:
    owner = uuid.uuid4()
    tenant_ids: list[uuid.UUID] = []
    try:
        with _make_client(database_url=TEST_DB) as client:
            tenant_ids.append(_tenant_for(client, owner, "proj-owner@example.test"))
            headers = _auth(owner, "proj-owner@example.test")

            created = client.post(
                "/api/projects",
                headers=headers,
                json={
                    "name": "Clinic Booking",
                    "template": "saas",
                    "stack": {"frontend": "next", "db": "postgres"},
                    "deadline": "2027-01-15",
                    "team_size": 3,
                },
            )
            assert created.status_code == 201, created.text
            body = created.json()
            project_id = body["id"]
            assert body["name"] == "Clinic Booking"
            assert body["stack"]["frontend"] == "next"
            assert body["deadline"] == "2027-01-15"
            assert body["created_at"]

            listed = client.get("/api/projects", headers=headers)
            assert listed.status_code == 200
            assert isinstance(listed.json(), list)
            assert {p["id"] for p in listed.json()} == {project_id}

            fetched = client.get(f"/api/projects/{project_id}", headers=headers)
            assert fetched.status_code == 200
            assert fetched.json()["name"] == "Clinic Booking"

            patched = client.patch(
                f"/api/projects/{project_id}",
                headers=headers,
                json={"name": "Clinic Booking v2", "team_size": 4},
            )
            assert patched.status_code == 200
            assert patched.json()["name"] == "Clinic Booking v2"
            assert patched.json()["team_size"] == 4

            cleared = client.patch(
                f"/api/projects/{project_id}",
                headers=headers,
                json={"deadline": None, "team_size": None},
            )
            assert cleared.status_code == 200
            assert cleared.json()["deadline"] is None
            assert cleared.json()["team_size"] is None

            deleted = client.delete(f"/api/projects/{project_id}", headers=headers)
            assert deleted.status_code == 200
            assert deleted.json() == {"deleted": True}

            missing = client.get(f"/api/projects/{project_id}", headers=headers)
            assert missing.status_code == 404
            assert missing.json()["error"]["code"] == "NOT_FOUND"
    finally:
        _cleanup(tenant_ids=tenant_ids, user_ids=[owner])


@pytest.mark.skipif(not TEST_DB, reason="needs REPORX_TEST_DATABASE_URL")
def test_project_validation() -> None:
    owner = uuid.uuid4()
    tenant_ids: list[uuid.UUID] = []
    try:
        with _make_client(database_url=TEST_DB) as client:
            tenant_ids.append(_tenant_for(client, owner, "valid-owner@example.test"))
            headers = _auth(owner, "valid-owner@example.test")

            blank = client.post("/api/projects", headers=headers, json={"name": "   "})
            assert blank.status_code == 422
            assert blank.json()["error"]["code"] == "VALIDATION"

            bad_size = client.post(
                "/api/projects",
                headers=headers,
                json={"name": "Too Big", "team_size": 500},
            )
            assert bad_size.status_code == 422
            assert bad_size.json()["error"]["code"] == "VALIDATION"
    finally:
        _cleanup(tenant_ids=tenant_ids, user_ids=[owner])


@pytest.mark.skipif(not TEST_DB, reason="needs REPORX_TEST_DATABASE_URL")
def test_project_rbac_and_tenant_isolation() -> None:
    owner = uuid.uuid4()
    viewer = uuid.uuid4()
    other_owner = uuid.uuid4()
    tenant_ids: list[uuid.UUID] = []
    try:
        with _make_client(database_url=TEST_DB) as client:
            tenant = _tenant_for(client, owner, "rbac-owner@example.test")
            tenant_ids.append(tenant)
            other_tenant = _tenant_for(client, other_owner, "other-owner@example.test")
            tenant_ids.append(other_tenant)

            added = client.post(
                "/api/tenants/current/members",
                headers=_auth(owner, "rbac-owner@example.test", tenant_id=tenant),
                json={
                    "email": "rbac-viewer@example.test",
                    "role": "viewer",
                    "user_id": str(viewer),
                },
            )
            assert added.status_code == 201

            created = client.post(
                "/api/projects",
                headers=_auth(owner, "rbac-owner@example.test", tenant_id=tenant),
                json={"name": "Private Project"},
            )
            assert created.status_code == 201
            project_id = created.json()["id"]

            # Viewer may read...
            read = client.get(
                f"/api/projects/{project_id}",
                headers=_auth(viewer, "rbac-viewer@example.test", tenant_id=tenant),
            )
            assert read.status_code == 200

            # ...but not write or delete.
            denied_create = client.post(
                "/api/projects",
                headers=_auth(viewer, "rbac-viewer@example.test", tenant_id=tenant),
                json={"name": "Nope"},
            )
            assert denied_create.status_code == 403
            denied_delete = client.delete(
                f"/api/projects/{project_id}",
                headers=_auth(viewer, "rbac-viewer@example.test", tenant_id=tenant),
            )
            assert denied_delete.status_code == 403

            # Other tenant cannot see the project.
            cross = client.get(
                f"/api/projects/{project_id}",
                headers=_auth(other_owner, "other-owner@example.test", tenant_id=other_tenant),
            )
            assert cross.status_code == 404

            # Editor can update but only owner can delete.
            promoted = client.patch(
                f"/api/tenants/current/members/{viewer}",
                headers=_auth(owner, "rbac-owner@example.test", tenant_id=tenant),
                json={"role": "editor"},
            )
            assert promoted.status_code == 200
            updated = client.patch(
                f"/api/projects/{project_id}",
                headers=_auth(viewer, "rbac-viewer@example.test", tenant_id=tenant),
                json={"name": "Renamed by editor"},
            )
            assert updated.status_code == 200
            denied_editor_delete = client.delete(
                f"/api/projects/{project_id}",
                headers=_auth(viewer, "rbac-viewer@example.test", tenant_id=tenant),
            )
            assert denied_editor_delete.status_code == 403
    finally:
        _cleanup(tenant_ids=tenant_ids, user_ids=[owner, viewer, other_owner])
