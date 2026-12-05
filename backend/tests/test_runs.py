"""Run engine tests (Milestone 4, T-040..T-048)."""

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
from app.services.graph import NODE_KEYS

TEST_DB = os.environ.get("REPORX_TEST_DATABASE_URL")


def _make_client(*, database_url: str | None = None, worker_inline: bool = True) -> TestClient:
    os.environ["APP_ENV"] = "test"
    os.environ["DEMO_MODE"] = "true"
    os.environ["SUPABASE_JWT_SECRET"] = ""
    os.environ["WORKER_INLINE"] = "true" if worker_inline else "false"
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
        cur.execute("delete from approvals where tenant_id = any(%s)", (tenant_ids,))
        cur.execute("delete from run_events where tenant_id = any(%s)", (tenant_ids,))
        cur.execute("delete from run_nodes where tenant_id = any(%s)", (tenant_ids,))
        cur.execute("delete from runs where tenant_id = any(%s)", (tenant_ids,))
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
        headers=_auth(user_id, "run-owner@example.test", tenant_id=tenant_id),
        json={"name": "Run Target"},
    )
    assert r.status_code == 201, r.text
    return r.json()["id"]


BRIEF = "Build a clinic booking app where patients book a doctor slot."


def test_in_memory_queue_claim_ack_and_visibility_timeout() -> None:
    from app.services.queue import InMemoryRunQueue

    queue = InMemoryRunQueue(visibility_seconds=10)
    run_id = uuid.uuid4()
    tenant_id = uuid.uuid4()
    queue.enqueue(run_id=run_id, tenant_id=tenant_id)
    assert queue.depth == 1

    claimed = queue.claim(now=100.0)
    assert claimed is not None and claimed.run_id == run_id
    assert queue.depth == 0 and queue.in_flight == 1
    assert queue.claim(now=105.0) is None

    # The worker died: the claim expires and the run is visible again.
    assert queue.requeue_expired(now=111.0) == 1
    assert queue.depth == 1 and queue.in_flight == 0
    again = queue.claim(now=112.0)
    assert again is not None
    assert queue.ack(run_id) is True
    assert queue.depth == 0 and queue.in_flight == 0
    assert queue.ack(run_id) is False


def test_runs_without_database_are_unavailable() -> None:
    user_id = uuid.uuid4()
    with _make_client(database_url="") as client:
        r = client.post(
            "/api/runs",
            headers=_auth(user_id, "nodb-run@example.test"),
            json={"project_id": str(uuid.uuid4()), "brief": BRIEF},
        )
    assert r.status_code == 503
    assert r.json()["error"]["code"] == "SERVICE_UNAVAILABLE"


@pytest.mark.skipif(not TEST_DB, reason="needs REPORX_TEST_DATABASE_URL")
def test_run_completes_with_events_nodes_log_and_trace() -> None:
    owner = uuid.uuid4()
    tenant_ids: list[uuid.UUID] = []
    try:
        with _make_client(database_url=TEST_DB) as client:
            tenant = _tenant_for(client, owner, "run-owner@example.test")
            tenant_ids.append(tenant)
            project_id = _project_for(client, owner, tenant)
            headers = _auth(owner, "run-owner@example.test", tenant_id=tenant)

            created = client.post(
                "/api/runs",
                headers=headers,
                json={"project_id": project_id, "brief": BRIEF, "template": "clinic"},
            )
            assert created.status_code == 202, created.text
            run_id = created.json()["run_id"]

            run = client.get(f"/api/runs/{run_id}", headers=headers)
            assert run.status_code == 200, run.text
            body = run.json()
            assert body["status"] == "passed"
            assert body["node_count"] == 12
            assert body["passed_count"] == 12
            assert body["proof_score"] and body["proof_score"] > 0
            assert body["finished_at"]

            nodes = client.get(f"/api/runs/{run_id}/nodes", headers=headers)
            assert nodes.status_code == 200
            node_list = nodes.json()
            assert [node["key"] for node in node_list] == list(NODE_KEYS)
            assert all(node["status"] == "passed" for node in node_list)
            assert all(node["output"] for node in node_list)
            by_key = {node["key"]: node for node in node_list}
            assert by_key["security_gate"]["evidence"]

            by_id = client.get(f"/api/runs/{run_id}/nodes/{node_list[3]['id']}", headers=headers)
            assert by_id.status_code == 200
            assert by_id.json()["key"] == node_list[3]["key"]

            log = client.get(f"/api/runs/{run_id}/log", headers=headers)
            assert log.status_code == 200
            log_body = log.json()
            assert log_body["lines"]
            assert log_body["next_seq"] >= 24
            first_page = client.get(
                f"/api/runs/{run_id}/log",
                headers=headers,
                params={"after_seq": log_body["next_seq"]},
            )
            assert first_page.json() == {"lines": [], "next_seq": log_body["next_seq"]}

            trace = client.get(f"/api/runs/{run_id}/trace", headers=headers)
            assert trace.status_code == 200
            assert len(trace.json()["spans"]) == 12
            assert trace.json()["spans"][0]["key"] == "trigger"

            events = client.get(f"/api/runs/{run_id}/events", headers=headers)
            assert events.status_code == 200
            assert events.headers["content-type"].startswith("text/event-stream")
            text = events.text
            assert "event: run" in text
            assert "event: node" in text
            assert '"proof_score"' in text
            assert "id: 1" in text

            replay = client.get(
                f"/api/runs/{run_id}/events",
                headers=headers,
                params={"after_seq": 10},
            )
            assert "id: 10\n" not in replay.text
            assert "id: 11\n" in replay.text
    finally:
        _cleanup(tenant_ids=tenant_ids, user_ids=[owner])


@pytest.mark.skipif(not TEST_DB, reason="needs REPORX_TEST_DATABASE_URL")
def test_approval_gate_parks_then_approves_or_rejects() -> None:
    owner = uuid.uuid4()
    tenant_ids: list[uuid.UUID] = []
    try:
        with _make_client(database_url=TEST_DB) as client:
            tenant = _tenant_for(client, owner, "approval-owner@example.test")
            tenant_ids.append(tenant)
            project_id = _project_for(client, owner, tenant)
            headers = _auth(owner, "approval-owner@example.test", tenant_id=tenant)

            created = client.post(
                "/api/runs",
                headers=headers,
                json={
                    "project_id": project_id,
                    "brief": BRIEF,
                    "constraints": {"approval_required": True},
                },
            )
            assert created.status_code == 202
            run_id = created.json()["run_id"]

            blocked = client.get(f"/api/runs/{run_id}", headers=headers).json()
            assert blocked["status"] == "blocked"
            assert blocked["cursor"] == "build"

            nodes = client.get(f"/api/runs/{run_id}/nodes", headers=headers).json()
            by_key = {node["key"]: node for node in nodes}
            assert by_key["build"]["status"] == "blocked"
            assert by_key["test"]["status"] == "queued"

            early_resume = client.post(
                f"/api/runs/{run_id}/actions",
                headers=headers,
                json={"action": "resume"},
            )
            assert early_resume.status_code == 409

            approved = client.post(
                f"/api/runs/{run_id}/actions",
                headers=headers,
                json={"action": "approve", "reason": "Looks good."},
            )
            assert approved.status_code == 200, approved.text
            assert approved.json()["status"] == "passed"
            assert approved.json()["passed_count"] == 12

            # A second run can be rejected at the gate.
            second = client.post(
                "/api/runs",
                headers=headers,
                json={
                    "project_id": project_id,
                    "brief": BRIEF,
                    "constraints": {"approval_required": "yes"},
                },
            )
            second_id = second.json()["run_id"]
            rejected = client.post(
                f"/api/runs/{second_id}/actions",
                headers=headers,
                json={"action": "reject", "reason": "Scope is wrong."},
            )
            assert rejected.status_code == 200
            assert rejected.json()["status"] == "failed"

            retried = client.post(
                f"/api/runs/{second_id}/actions",
                headers=headers,
                json={"action": "retry"},
            )
            assert retried.status_code == 200
            assert retried.json()["status"] == "blocked"

            duplicate = client.post(
                f"/api/runs/{second_id}/actions",
                headers=headers,
                json={"action": "approve"},
            )
            assert duplicate.status_code == 200
            assert duplicate.json()["status"] == "passed"
    finally:
        _cleanup(tenant_ids=tenant_ids, user_ids=[owner])


@pytest.mark.skipif(not TEST_DB, reason="needs REPORX_TEST_DATABASE_URL")
def test_pause_resume_cancel_with_inline_worker_off() -> None:
    owner = uuid.uuid4()
    tenant_ids: list[uuid.UUID] = []
    try:
        with _make_client(database_url=TEST_DB, worker_inline=False) as client:
            tenant = _tenant_for(client, owner, "pause-owner@example.test")
            tenant_ids.append(tenant)
            project_id = _project_for(client, owner, tenant)
            headers = _auth(owner, "pause-owner@example.test", tenant_id=tenant)

            created = client.post(
                "/api/runs",
                headers=headers,
                json={"project_id": project_id, "brief": BRIEF},
            )
            run_id = created.json()["run_id"]
            assert client.get(f"/api/runs/{run_id}", headers=headers).json()["status"] == "queued"

            paused = client.post(
                f"/api/runs/{run_id}/actions",
                headers=headers,
                json={"action": "pause", "reason": "demo"},
            )
            assert paused.status_code == 200
            assert paused.json()["status"] == "blocked"

            resumed = client.post(
                f"/api/runs/{run_id}/actions",
                headers=headers,
                json={"action": "resume"},
            )
            assert resumed.status_code == 200
            assert resumed.json()["status"] == "passed"

            other = client.post(
                "/api/runs",
                headers=headers,
                json={"project_id": project_id, "brief": BRIEF},
            )
            other_id = other.json()["run_id"]
            cancelled = client.post(
                f"/api/runs/{other_id}/actions",
                headers=headers,
                json={"action": "cancel"},
            )
            assert cancelled.status_code == 200
            assert cancelled.json()["status"] == "cancelled"
            again = client.post(
                f"/api/runs/{other_id}/actions",
                headers=headers,
                json={"action": "cancel"},
            )
            assert again.status_code == 409
    finally:
        _cleanup(tenant_ids=tenant_ids, user_ids=[owner])


@pytest.mark.skipif(not TEST_DB, reason="needs REPORX_TEST_DATABASE_URL")
def test_fork_copies_passed_nodes_and_links_parent() -> None:
    owner = uuid.uuid4()
    tenant_ids: list[uuid.UUID] = []
    try:
        with _make_client(database_url=TEST_DB) as client:
            tenant = _tenant_for(client, owner, "fork-owner@example.test")
            tenant_ids.append(tenant)
            project_id = _project_for(client, owner, tenant)
            headers = _auth(owner, "fork-owner@example.test", tenant_id=tenant)

            created = client.post(
                "/api/runs",
                headers=headers,
                json={"project_id": project_id, "brief": BRIEF},
            )
            run_id = created.json()["run_id"]

            forked = client.post(
                f"/api/runs/{run_id}/actions",
                headers=headers,
                json={"action": "fork", "from_seq": 6},
            )
            assert forked.status_code == 200, forked.text
            body = forked.json()
            assert body["id"] != run_id
            assert body["parent_run_id"] == run_id
            assert body["status"] == "passed"

            nodes = client.get(f"/api/runs/{body['id']}/nodes", headers=headers).json()
            assert len(nodes) == 12
            assert all(node["status"] == "passed" for node in nodes)
    finally:
        _cleanup(tenant_ids=tenant_ids, user_ids=[owner])


@pytest.mark.skipif(not TEST_DB, reason="needs REPORX_TEST_DATABASE_URL")
def test_run_cross_tenant_and_rbac() -> None:
    owner = uuid.uuid4()
    other = uuid.uuid4()
    viewer = uuid.uuid4()
    tenant_ids: list[uuid.UUID] = []
    try:
        with _make_client(database_url=TEST_DB) as client:
            tenant = _tenant_for(client, owner, "run-cross@example.test")
            other_tenant = _tenant_for(client, other, "run-other@example.test")
            tenant_ids.extend([tenant, other_tenant])
            project_id = _project_for(client, owner, tenant)
            owner_headers = _auth(owner, "run-cross@example.test", tenant_id=tenant)

            created = client.post(
                "/api/runs",
                headers=owner_headers,
                json={"project_id": project_id, "brief": BRIEF},
            )
            run_id = created.json()["run_id"]

            added = client.post(
                "/api/tenants/current/members",
                headers=owner_headers,
                json={
                    "email": "run-viewer@example.test",
                    "role": "viewer",
                    "user_id": str(viewer),
                },
            )
            assert added.status_code == 201
            viewer_headers = _auth(viewer, "run-viewer@example.test", tenant_id=tenant)

            assert client.get(f"/api/runs/{run_id}", headers=viewer_headers).status_code == 200
            denied = client.post(
                f"/api/runs/{run_id}/actions",
                headers=viewer_headers,
                json={"action": "pause"},
            )
            assert denied.status_code == 403

            cross = client.get(
                f"/api/runs/{run_id}",
                headers=_auth(other, "run-other@example.test", tenant_id=other_tenant),
            )
            assert cross.status_code == 404

            missing = client.get(f"/api/runs/{uuid.uuid4()}", headers=owner_headers)
            assert missing.status_code == 404

            bad = client.post(
                "/api/runs",
                headers=owner_headers,
                json={"project_id": project_id, "brief": " "},
            )
            assert bad.status_code == 422
            assert bad.json()["error"]["code"] == "VALIDATION"
    finally:
        _cleanup(tenant_ids=tenant_ids, user_ids=[owner, other, viewer])
