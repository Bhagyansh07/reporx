"""Proof, bundle and audit tests (Milestone 5)."""

from __future__ import annotations

import io
import os
import uuid
import zipfile
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock

import psycopg
import pytest
from fastapi.testclient import TestClient

from app.core.config import clear_settings_cache, get_settings
from app.core.security import mint_demo_token
from app.db.session import reset_database_state
from app.main import create_app
from app.models.run import RunNode
from app.services import proof
from app.services.audit import GENESIS_HASH
from app.services.proof import compute_checks

TEST_DB = os.environ.get("REPORX_TEST_DATABASE_URL")

BRIEF = "Build a clinic booking app where patients book a doctor slot."


def test_security_proof_requires_completed_scanner_evidence() -> None:
    gate = RunNode(key="security_gate", status="passed")
    scan = {
        "source": "scan",
        "status": "passed",
        "scanners": [
            {"name": "builtin-sast", "status": "ran", "real": True},
            {"name": "gitleaks-import", "status": "ran", "real": True},
            {"name": "osv-scanner", "status": "not_run", "real": False},
        ],
    }
    gate.evidence = [scan]
    for expected in ("fail", "pass"):
        checks, _, _, _ = compute_checks(
            run_id=uuid.uuid4(),
            brief=BRIEF,
            nodes=[gate],
            chain_ok=True,
            findings=[],
            audit_count=1,
        )
        assert next(check["status"] for check in checks if check["id"] == "security") == expected
        scan["scanners"][-1].update(status="ran", real=True)


async def test_bundle_uses_current_key_and_checks_full_payload_manifest(monkeypatch) -> None:
    run = SimpleNamespace(
        id=uuid.uuid4(),
        project_id=uuid.uuid4(),
        status="queued",
        brief="",
        mode="dry",
        readiness=0,
        proof_score=0,
        started_at=None,
        finished_at=None,
        parent_run_id=None,
    )
    report = SimpleNamespace(key_id="hmac-sha256-demo", score=0, checks=[])
    monkeypatch.setattr(proof, "get_run", AsyncMock(return_value=run))
    monkeypatch.setattr(proof, "list_nodes", AsyncMock(return_value=[]))
    monkeypatch.setattr(proof, "latest_proof", AsyncMock(return_value=report))
    monkeypatch.setattr(proof, "list_audit", AsyncMock(return_value=[]))
    monkeypatch.setattr(
        proof,
        "verify_chain",
        AsyncMock(
            return_value={
                "chain_ok": True,
                "head_hash": GENESIS_HASH,
            }
        ),
    )
    monkeypatch.setattr(proof, "_bundle_key", lambda: (b"isolated test signing key", "hmac-sha256"))
    result = MagicMock()
    result.scalars.return_value.all.return_value = []
    session = SimpleNamespace(execute=AsyncMock(return_value=result))

    bundle, _, _ = await proof.build_bundle(session, tenant_id=uuid.uuid4(), run_id=run.id)
    assert proof.verify_bundle(bundle)["valid"] is True

    changed = io.BytesIO(bundle)
    with zipfile.ZipFile(changed, "a") as archive:
        archive.writestr("unlisted.txt", "outside the manifest")
    assert proof.verify_bundle(changed.getvalue())["valid"] is False


def _make_client(*, database_url: str | None = None) -> TestClient:
    os.environ["APP_ENV"] = "test"
    os.environ["DEMO_MODE"] = "true"
    os.environ["SUPABASE_JWT_SECRET"] = ""
    os.environ["WORKER_INLINE"] = "true"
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
        cur.execute("delete from security_findings where tenant_id = any(%s)", (tenant_ids,))
        cur.execute("delete from audit_events where tenant_id = any(%s)", (tenant_ids,))
        cur.execute("delete from proof_reports where tenant_id = any(%s)", (tenant_ids,))
        cur.execute("delete from bundles where tenant_id = any(%s)", (tenant_ids,))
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
        headers=_auth(user_id, "proof-owner@example.test", tenant_id=tenant_id),
        json={"name": "Proof Target"},
    )
    assert r.status_code == 201, r.text
    return r.json()["id"]


def _run_for(client: TestClient, headers: dict[str, str], project_id: str) -> str:
    r = client.post(
        "/api/runs",
        headers=headers,
        json={"project_id": project_id, "brief": BRIEF},
    )
    assert r.status_code == 202, r.text
    return r.json()["run_id"]


def test_proof_endpoints_need_a_database() -> None:
    user = uuid.uuid4()
    with _make_client(database_url="") as client:
        headers = _auth(user, "proof-nodb@example.test")
        proof = client.get(f"/api/runs/{uuid.uuid4()}/proof", headers=headers)
        audit = client.get(f"/api/runs/{uuid.uuid4()}/audit", headers=headers)
        bundle = client.get(f"/api/runs/{uuid.uuid4()}/bundle", headers=headers)
    assert proof.status_code == 503
    assert audit.status_code == 503
    assert bundle.status_code == 503
    assert proof.json()["error"]["code"] == "SERVICE_UNAVAILABLE"


def test_bundle_verify_rejects_garbage_without_a_database() -> None:
    user = uuid.uuid4()
    with _make_client(database_url="") as client:
        headers = _auth(user, "proof-verify@example.test")
        empty = client.post("/api/bundles/verify", headers=headers)
        assert empty.status_code == 422

        bad = client.post(
            "/api/bundles/verify",
            headers=headers,
            files={"file": ("bad.reporx", b"not a zip", "application/zip")},
        )
        assert bad.status_code == 200, bad.text
        body = bad.json()
        assert body["valid"] is False
        assert body["reason"]


@pytest.mark.skipif(not TEST_DB, reason="needs REPORX_TEST_DATABASE_URL")
def test_proof_score_bundle_roundtrip_and_audit_chain() -> None:
    owner = uuid.uuid4()
    tenant_ids: list[uuid.UUID] = []
    try:
        with _make_client(database_url=TEST_DB) as client:
            tenant = _tenant_for(client, owner, "proof-owner@example.test")
            tenant_ids.append(tenant)
            project_id = _project_for(client, owner, tenant)
            headers = _auth(owner, "proof-owner@example.test", tenant_id=tenant)
            run_id = _run_for(client, headers, project_id)

            proof = client.post(f"/api/runs/{run_id}/proof", headers=headers)
            assert proof.status_code == 200, proof.text
            report = proof.json()
            # Without an actual scan there is no security evidence, so full score is not earned.
            assert report["score"] < 100, report["checks"]
            security = next(check for check in report["checks"] if check["id"] == "security")
            assert security["earned"] == 0
            assert security["evidence"]["scan_evidence"] is False
            assert report["simulated"] is True
            assert len(report["checks"]) >= 10
            assert report["signature"] and report["key_id"]

            again = client.get(f"/api/runs/{run_id}/proof", headers=headers)
            assert again.status_code == 200
            assert again.json()["score"] == report["score"]
            assert again.json()["generated_at"] == report["generated_at"]

            run = client.get(f"/api/runs/{run_id}", headers=headers).json()
            assert run["proof_score"] == report["score"]

            log = client.get(f"/api/runs/{run_id}/log", headers=headers).json()
            audit = client.get(f"/api/runs/{run_id}/audit", headers=headers)
            assert audit.status_code == 200, audit.text
            audit_body = audit.json()
            assert audit_body["chain_ok"] is True
            assert audit_body["event_count"] == log["next_seq"]
            assert len(audit_body["events"]) == audit_body["event_count"]
            assert audit_body["events"][0]["prev_hash"] == GENESIS_HASH
            assert audit_body["head_hash"] == audit_body["events"][-1]["hash"]

            verified = client.post(f"/api/runs/{run_id}/audit/verify", headers=headers)
            assert verified.status_code == 200
            assert verified.json()["chain_ok"] is True
            assert verified.json()["broken_at"] is None
            assert verified.json()["head_hash"] == audit_body["head_hash"]

            bundle = client.get(f"/api/runs/{run_id}/bundle", headers=headers)
            assert bundle.status_code == 200, bundle.text
            assert bundle.headers["content-type"] == "application/zip"
            assert "reporx-" in bundle.headers["content-disposition"]
            assert bundle.headers["x-bundle-sha256"]
            assert bundle.content.startswith(b"PK")

            checked = client.post(
                "/api/bundles/verify",
                headers=headers,
                files={
                    "file": (
                        "run.reporx.zip",
                        bundle.content,
                        "application/zip",
                    )
                },
            )
            assert checked.status_code == 200, checked.text
            result = checked.json()
            assert result["valid"] is True
            assert result["run_id"] == run_id
            assert result["score"] == report["score"]
            assert result["chain_ok"] is True
            assert result["signature_ok"] is True
            assert result["files_ok"] is True
            assert result["node_count"] == 12
            assert result["checks"] >= 10
            assert set(result["findings_summary"].values()) == {0}

            tampered = client.post(f"/api/runs/{run_id}/audit/tamper", headers=headers)
            assert tampered.status_code == 200, tampered.text
            assert tampered.json()["tampered"] is True
            assert tampered.json()["chain_ok"] is False

            broken = client.post(f"/api/runs/{run_id}/audit/verify", headers=headers)
            assert broken.status_code == 200
            assert broken.json()["chain_ok"] is False
            assert broken.json()["broken_at"] is not None
            assert (
                client.get(f"/api/runs/{run_id}/audit", headers=headers).json()["chain_ok"] is False
            )

            broken_bundle = client.get(f"/api/runs/{run_id}/bundle", headers=headers)
            broken_check = client.post(
                "/api/bundles/verify",
                headers=headers,
                files={"file": ("run.reporx.zip", broken_bundle.content, "application/zip")},
            ).json()
            assert broken_check["valid"] is False
            assert broken_check["chain_ok"] is False

            restored = client.post(
                f"/api/runs/{run_id}/audit/tamper",
                headers=headers,
                json={"restore": True},
            )
            assert restored.status_code == 200
            assert restored.json()["restored"] is True
            assert restored.json()["chain_ok"] is True
            healed = client.post(f"/api/runs/{run_id}/audit/verify", headers=headers)
            assert healed.json()["chain_ok"] is True
    finally:
        _cleanup(tenant_ids=tenant_ids, user_ids=[owner])


@pytest.mark.skipif(not TEST_DB, reason="needs REPORX_TEST_DATABASE_URL")
def test_critical_finding_blocks_proof() -> None:
    owner = uuid.uuid4()
    tenant_ids: list[uuid.UUID] = []
    try:
        with _make_client(database_url=TEST_DB) as client:
            tenant = _tenant_for(client, owner, "proof-block@example.test")
            tenant_ids.append(tenant)
            project_id = _project_for(client, owner, tenant)
            headers = _auth(owner, "proof-block@example.test", tenant_id=tenant)
            run_id = _run_for(client, headers, project_id)

            with psycopg.connect(_db_url()) as conn, conn.cursor() as cur:
                cur.execute(
                    """
                    insert into security_findings
                        (id, tenant_id, run_id, node_key, scanner, severity, rule,
                         file, line, snippet, message, status, created_at)
                    values
                        (%s, %s, %s, 'security_gate', 'semgrep', 'critical',
                         'demo.eval-injection', 'app/x.py', 1, 'eval(request)',
                         'Unsafe eval in request handler.', 'open', now())
                    """,
                    (uuid.uuid4(), tenant, run_id),
                )
                conn.commit()

            proof = client.post(f"/api/runs/{run_id}/proof", headers=headers)
            assert proof.status_code == 200, proof.text
            body = proof.json()
            assert body["score"] == 0
            assert any(check["id"] == "block" for check in body["checks"])

            run = client.get(f"/api/runs/{run_id}", headers=headers).json()
            assert run["proof_score"] == 0
            assert run["status"] == "failed"

            bundle = client.get(f"/api/runs/{run_id}/bundle", headers=headers)
            checked = client.post(
                "/api/bundles/verify",
                headers=headers,
                files={"file": ("run.reporx.zip", bundle.content, "application/zip")},
            ).json()
            assert checked["valid"] is True, checked
            assert checked["score"] == 0
            assert checked["findings_summary"]["critical"] == 1
    finally:
        _cleanup(tenant_ids=tenant_ids, user_ids=[owner])


@pytest.mark.skipif(not TEST_DB, reason="needs REPORX_TEST_DATABASE_URL")
def test_proof_audit_rbac_tenant_isolation_and_fork_endpoint() -> None:
    owner = uuid.uuid4()
    other = uuid.uuid4()
    viewer = uuid.uuid4()
    tenant_ids: list[uuid.UUID] = []
    try:
        with _make_client(database_url=TEST_DB) as client:
            tenant = _tenant_for(client, owner, "proof-cross@example.test")
            other_tenant = _tenant_for(client, other, "proof-other@example.test")
            tenant_ids.extend([tenant, other_tenant])
            project_id = _project_for(client, owner, tenant)
            headers = _auth(owner, "proof-cross@example.test", tenant_id=tenant)
            run_id = _run_for(client, headers, project_id)

            added = client.post(
                "/api/tenants/current/members",
                headers=headers,
                json={
                    "email": "proof-viewer@example.test",
                    "role": "viewer",
                    "user_id": str(viewer),
                },
            )
            assert added.status_code == 201, added.text
            viewer_headers = _auth(viewer, "proof-viewer@example.test", tenant_id=tenant)

            assert (
                client.get(f"/api/runs/{run_id}/proof", headers=viewer_headers).status_code == 200
            )
            assert (
                client.get(f"/api/runs/{run_id}/audit", headers=viewer_headers).status_code == 200
            )
            assert (
                client.get(f"/api/runs/{run_id}/bundle", headers=viewer_headers).status_code == 200
            )
            denied = client.post(f"/api/runs/{run_id}/proof", headers=viewer_headers)
            assert denied.status_code == 403
            assert (
                client.post(f"/api/runs/{run_id}/audit/tamper", headers=viewer_headers).status_code
                == 403
            )
            assert (
                client.post(f"/api/runs/{run_id}/fork", headers=viewer_headers, json={}).status_code
                == 403
            )

            other_headers = _auth(other, "proof-other@example.test", tenant_id=other_tenant)
            for path in ("proof", "audit", "bundle"):
                cross = client.get(f"/api/runs/{run_id}/{path}", headers=other_headers)
                assert cross.status_code == 404, path
            cross_verify = client.post(f"/api/runs/{run_id}/audit/verify", headers=other_headers)
            assert cross_verify.status_code == 404

            forked = client.post(
                f"/api/runs/{run_id}/fork",
                headers=headers,
                json={"from_seq": 4, "skip_node": "api"},
            )
            assert forked.status_code == 200, forked.text
            body = forked.json()
            assert body["parent_run_id"] == run_id
            assert body["status"] == "passed"
            assert body["passed_count"] == 11

            nodes = client.get(f"/api/runs/{body['id']}/nodes", headers=headers).json()
            by_key = {node["key"]: node for node in nodes}
            assert by_key["api"]["status"] == "skipped"
            assert by_key["spec"]["status"] == "passed"
            assert by_key["preview"]["status"] == "passed"
    finally:
        _cleanup(tenant_ids=tenant_ids, user_ids=[owner, other, viewer])
