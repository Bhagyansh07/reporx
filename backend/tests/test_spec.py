"""Spec system tests (Milestone 3, T-035..T-039)."""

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
from app.services.spec import build_spec, clarify, demo_project_id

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
        cur.execute("delete from constitution_rules where tenant_id = any(%s)", (tenant_ids,))
        cur.execute("delete from spec_documents where tenant_id = any(%s)", (tenant_ids,))
        cur.execute("delete from imports where tenant_id = any(%s)", (tenant_ids,))
        cur.execute("delete from projects where tenant_id = any(%s)", (tenant_ids,))
        cur.execute("delete from tenants where id = any(%s)", (tenant_ids,))
        cur.execute("delete from profiles where id = any(%s)", (user_ids,))
        conn.commit()


def _tenant_for(client: TestClient, user_id: uuid.UUID, email: str) -> uuid.UUID:
    r = client.get("/api/tenants/current", headers=_auth(user_id, email))
    assert r.status_code == 200, r.text
    return uuid.UUID(r.json()["id"])


def _project_for(client: TestClient, user_id: uuid.UUID, tenant_id: uuid.UUID) -> str:
    r = client.post(
        "/api/projects",
        headers=_auth(user_id, "spec-owner@example.test", tenant_id=tenant_id),
        json={"name": "Spec Target"},
    )
    assert r.status_code == 201, r.text
    return r.json()["id"]


BRIEF = "Build a clinic booking app where patients can book a doctor slot."


def test_clarify_is_deterministic_and_keyless() -> None:
    questions = clarify(BRIEF, "clinic")
    assert [question["id"] for question in questions][:2] == ["users", "auth"]
    assert any(question["id"] == "privacy" for question in questions)
    assert all(question["why"] and question["options"] for question in questions)

    with _make_client(database_url="") as client:
        r = client.post(
            "/api/spec/clarify",
            json={"brief": BRIEF, "template": "clinic"},
        )
    assert r.status_code == 200
    assert len(r.json()["questions"]) >= 6


def test_build_spec_is_real_content() -> None:
    project_id = uuid.uuid4()
    bundle = build_spec(
        brief=BRIEF,
        answers={"users": "Small clinic team", "auth": "Email magic link"},
        template="clinic",
        constraints="No real patient data.",
        project_id=project_id,
    )
    assert bundle["project_id"] == project_id
    assert "Clinic" in str(bundle["requirements_md"]) or "clinic" in str(bundle["requirements_md"])
    assert "No real patient data." in str(bundle["requirements_md"])
    entity_names = {entity["name"] for entity in bundle["entities"]}
    assert {"Doctor", "Patient", "Slot", "Appointment"} <= entity_names
    assert "Dashboard" in bundle["screens"]
    assert bundle["api_map"]
    assert 0 < int(bundle["readiness"]) <= 100
    open_ids = {question["id"] for question in bundle["open_questions"]}
    assert "users" not in open_ids
    assert "auth" not in open_ids


def test_generate_without_database_is_simulated_but_shaped() -> None:
    user_id = uuid.uuid4()
    with _make_client(database_url="") as client:
        r = client.post(
            "/api/spec/generate",
            headers=_auth(user_id, "demo-spec@example.test"),
            json={"brief": BRIEF, "template": "clinic", "answers": {"users": "Solo"}},
        )
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["simulated"] is True
    assert body["project_id"] == str(demo_project_id(BRIEF, "clinic"))
    assert body["version"] == 1
    assert body["requirements_md"].startswith("# Requirements")


@pytest.mark.skipif(not TEST_DB, reason="needs REPORX_TEST_DATABASE_URL")
def test_spec_lifecycle_patch_constitution_export_checks() -> None:
    owner = uuid.uuid4()
    tenant_ids: list[uuid.UUID] = []
    try:
        with _make_client(database_url=TEST_DB) as client:
            tenant = _tenant_for(client, owner, "spec-owner@example.test")
            tenant_ids.append(tenant)
            project_id = _project_for(client, owner, tenant)
            headers = _auth(owner, "spec-owner@example.test", tenant_id=tenant)

            generated = client.post(
                "/api/spec/generate",
                headers=headers,
                json={
                    "brief": BRIEF,
                    "template": "clinic",
                    "answers": {"users": "Clinic staff", "roles": "Owner, editor, viewer"},
                    "constraints": "Synthetic data only.",
                    "project_id": project_id,
                },
            )
            assert generated.status_code == 200, generated.text
            bundle = generated.json()
            assert bundle["project_id"] == project_id
            assert bundle["version"] == 1
            assert bundle["simulated"] is False
            assert isinstance(bundle["api_map"], list)

            fetched = client.get(f"/api/spec/{project_id}", headers=headers)
            assert fetched.status_code == 200
            assert fetched.json()["version"] == 1

            patched = client.patch(
                f"/api/spec/{project_id}",
                headers=headers,
                json={"design_md": "# Design\n\nCustom design text with enough detail."},
            )
            assert patched.status_code == 200
            assert patched.json()["version"] == 2
            assert "Custom design" in patched.json()["design_md"]

            saved = client.post(
                f"/api/spec/{project_id}/constitution",
                headers=headers,
                json={
                    "rules": [
                        "Never log secrets or provider keys.",
                        "Every tenant table needs an RLS test.",
                        "Run ruff and pytest before shipping.",
                    ]
                },
            )
            assert saved.status_code == 200, saved.text
            rules = saved.json()["rules"]
            assert len(rules) == 3
            categories = {rule["category"] for rule in rules}
            assert "security" in categories
            assert "testing" in categories

            read_rules = client.get(f"/api/spec/{project_id}/constitution", headers=headers)
            assert read_rules.status_code == 200
            assert len(read_rules.json()["rules"]) == 3

            # Replace is idempotent, not append.
            replaced = client.post(
                f"/api/spec/{project_id}/constitution",
                headers=headers,
                json={"rules": ["Keep it simple."]},
            )
            assert replaced.status_code == 200
            assert len(replaced.json()["rules"]) == 1

            for fmt, filename in (
                ("cursorrules", ".cursorrules"),
                ("agents", "AGENTS.md"),
                ("skill", "SKILL.md"),
                ("claude", "CLAUDE.md"),
                ("prompt", "PROMPT.md"),
            ):
                exported = client.post(
                    f"/api/spec/{project_id}/export",
                    headers=headers,
                    json={"format": fmt},
                )
                assert exported.status_code == 200, exported.text
                assert exported.json()["filename"] == filename
                assert "Keep it simple." in exported.json()["content"]

            checks = client.get(f"/api/spec/{project_id}/checks", headers=headers)
            assert checks.status_code == 200
            body = checks.json()
            assert body["project_id"] == project_id
            assert 0 < body["readiness"] <= 100
            by_id = {check["id"]: check for check in body["checks"]}
            assert by_id["requirements"]["status"] == "pass"
            assert by_id["entities"]["status"] == "pass"
            assert by_id["constitution"]["status"] == "warn"
            assert by_id["imports"]["status"] == "warn"
            assert by_id["requirements"]["evidence"]["version"] == 2

            # Unsupported export is a typed validation error.
            bad_export = client.post(
                f"/api/spec/{project_id}/export",
                headers=headers,
                json={"format": "pdf"},
            )
            assert bad_export.status_code == 422
            assert bad_export.json()["error"]["code"] == "VALIDATION"
    finally:
        _cleanup(tenant_ids=tenant_ids, user_ids=[owner])


@pytest.mark.skipif(not TEST_DB, reason="needs REPORX_TEST_DATABASE_URL")
def test_generate_without_project_id_creates_project() -> None:
    owner = uuid.uuid4()
    tenant_ids: list[uuid.UUID] = []
    try:
        with _make_client(database_url=TEST_DB) as client:
            tenant = _tenant_for(client, owner, "auto-owner@example.test")
            tenant_ids.append(tenant)
            headers = _auth(owner, "auto-owner@example.test", tenant_id=tenant)
            generated = client.post(
                "/api/spec/generate",
                headers=headers,
                json={"brief": "# Inventory tracker for a small shop", "template": "internal"},
            )
            assert generated.status_code == 200, generated.text
            project_id = generated.json()["project_id"]

            projects = client.get("/api/projects", headers=headers)
            assert projects.status_code == 200
            names = {project["name"] for project in projects.json()}
            assert "Inventory tracker for a small shop" in names
            assert project_id in {project["id"] for project in projects.json()}
    finally:
        _cleanup(tenant_ids=tenant_ids, user_ids=[owner])


@pytest.mark.skipif(not TEST_DB, reason="needs REPORX_TEST_DATABASE_URL")
def test_spec_cross_tenant_and_rbac() -> None:
    owner = uuid.uuid4()
    other = uuid.uuid4()
    viewer = uuid.uuid4()
    tenant_ids: list[uuid.UUID] = []
    try:
        with _make_client(database_url=TEST_DB) as client:
            tenant = _tenant_for(client, owner, "cross-owner@example.test")
            other_tenant = _tenant_for(client, other, "cross-other@example.test")
            tenant_ids.extend([tenant, other_tenant])
            project_id = _project_for(client, owner, tenant)
            headers = _auth(owner, "cross-owner@example.test", tenant_id=tenant)
            generated = client.post(
                "/api/spec/generate",
                headers=headers,
                json={"brief": BRIEF, "project_id": project_id},
            )
            assert generated.status_code == 200

            added = client.post(
                "/api/tenants/current/members",
                headers=headers,
                json={
                    "email": "cross-viewer@example.test",
                    "role": "viewer",
                    "user_id": str(viewer),
                },
            )
            assert added.status_code == 201
            viewer_headers = _auth(viewer, "cross-viewer@example.test", tenant_id=tenant)

            read = client.get(f"/api/spec/{project_id}", headers=viewer_headers)
            assert read.status_code == 200
            denied = client.patch(
                f"/api/spec/{project_id}",
                headers=viewer_headers,
                json={"tasks_md": "# Changed"},
            )
            assert denied.status_code == 403

            cross = client.get(
                f"/api/spec/{project_id}",
                headers=_auth(other, "cross-other@example.test", tenant_id=other_tenant),
            )
            assert cross.status_code == 404

            missing = client.get(
                f"/api/spec/{uuid.uuid4()}",
                headers=headers,
            )
            assert missing.status_code == 404
    finally:
        _cleanup(tenant_ids=tenant_ids, user_ids=[owner, other, viewer])
