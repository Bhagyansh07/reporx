"""Security gate tests (Milestone 6)."""

from __future__ import annotations

import io
import json
import os
import shutil
import subprocess
import tempfile
import uuid
import zipfile

import psycopg
import pytest
from fastapi.testclient import TestClient

from app.core.config import clear_settings_cache, get_settings
from app.core.security import mint_demo_token
from app.db.session import reset_database_state
from app.main import create_app

TEST_DB = os.environ.get("REPORX_TEST_DATABASE_URL")

BRIEF = "Build a clinic booking app where patients book a doctor slot."
VULNERABLE = """
def handle(request):
    return eval(request.args["code"])
"""

SECRET_FILE = """
OPENAI_API_KEY = "sk-abcdefghijklmnopqrstuvwxyz123456"
"""


def _make_client(*, database_url: str | None = None, import_root: str | None = None) -> TestClient:
    os.environ["APP_ENV"] = "test"
    os.environ["DEMO_MODE"] = "true"
    os.environ["SUPABASE_JWT_SECRET"] = ""
    os.environ["WORKER_INLINE"] = "true"
    os.environ["IMPORT_ROOT"] = import_root or ""
    if database_url is not None:
        os.environ["DATABASE_URL"] = database_url
    clear_settings_cache()
    reset_database_state()
    get_settings()
    return TestClient(create_app())


_FIXED_NOW = 1_800_000_000  # deterministic test time; avoids wall-clock expiry flakes


@pytest.fixture(autouse=True)
def _freeze_security_time(monkeypatch: pytest.MonkeyPatch) -> None:
    # Keep token mint/verify deterministic across slow/full-suite runs.
    monkeypatch.setattr("app.core.security.time.time", lambda: _FIXED_NOW)


def _auth(user_id: uuid.UUID, email: str, *, tenant_id: uuid.UUID | None = None) -> dict[str, str]:
    token = mint_demo_token(
        user_id=user_id,
        email=email,
        tenant_id=tenant_id,
        expires_in_seconds=24 * 3600,
        now=_FIXED_NOW,
    )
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
        cur.execute("delete from security_findings where tenant_id = any(%s)", (tenant_ids,))
        cur.execute("delete from scans where tenant_id = any(%s)", (tenant_ids,))
        cur.execute("delete from dependency_verdicts where tenant_id = any(%s)", (tenant_ids,))
        cur.execute("delete from security_policies where tenant_id = any(%s)", (tenant_ids,))
        cur.execute("delete from approvals where tenant_id = any(%s)", (tenant_ids,))
        cur.execute("delete from run_events where tenant_id = any(%s)", (tenant_ids,))
        cur.execute("delete from run_nodes where tenant_id = any(%s)", (tenant_ids,))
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
        headers=_auth(user_id, "security-owner@example.test", tenant_id=tenant_id),
        json={"name": "Security Target"},
    )
    assert r.status_code == 201, r.text
    return r.json()["id"]


def _run_for(client: TestClient, headers: dict[str, str], project_id: str) -> str:
    r = client.post("/api/runs", headers=headers, json={"project_id": project_id, "brief": BRIEF})
    assert r.status_code == 202, r.text
    return r.json()["run_id"]


def _zip(files: dict[str, str]) -> bytes:
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w", compression=zipfile.ZIP_DEFLATED) as archive:
        for name, content in files.items():
            archive.writestr(name, content)
    return buffer.getvalue()


def _upload(
    client: TestClient, headers: dict[str, str], project_id: str, files: dict[str, str]
) -> str:
    r = client.post(
        f"/api/projects/{project_id}/imports/upload",
        headers=headers,
        files={"file": ("repo.zip", _zip(files), "application/zip")},
    )
    assert r.status_code == 201, r.text
    return r.json()["id"]


def test_security_keyless_policy_deps_and_503s() -> None:
    user = uuid.uuid4()
    with _make_client(database_url="") as client:
        headers = _auth(user, "security-nodb@example.test")
        policy = client.get("/api/security/policy", headers=headers)
        assert policy.status_code == 200, policy.text
        assert "api.github.com" in policy.json()["egress_allowlist"]

        deps = client.post(
            "/api/security/deps/check",
            headers=headers,
            json={
                "manifest": "requirements.txt",
                "content": "requests==2.31.0\nreqeusts>=2\n",
            },
        )
        assert deps.status_code == 200, deps.text
        verdicts = {item["name"]: item for item in deps.json()}
        assert verdicts["requests"]["verdict"] == "ok"
        assert verdicts["reqeusts"]["verdict"] == "suspicious"

        for method, path in (
            ("post", f"/api/runs/{uuid.uuid4()}/security/scan"),
            ("get", f"/api/runs/{uuid.uuid4()}/security/findings"),
            ("post", "/api/security/rls-test"),
            ("get", "/api/security/isolation-check"),
            ("patch", "/api/security/policy"),
        ):
            kwargs = {"headers": headers}
            if method != "get":
                kwargs["json"] = {}
            response = getattr(client, method)(path, **kwargs)
            assert response.status_code == 503, (path, response.text)


@pytest.mark.skipif(not TEST_DB, reason="needs REPORX_TEST_DATABASE_URL")
def test_scan_finds_secret_and_sast_then_blocks_proof() -> None:
    owner = uuid.uuid4()
    viewer = uuid.uuid4()
    other = uuid.uuid4()
    tenant_ids: list[uuid.UUID] = []
    import_root = tempfile.mkdtemp(prefix="reporx-security-")
    try:
        with _make_client(database_url=TEST_DB, import_root=import_root) as client:
            tenant = _tenant_for(client, owner, "security-owner@example.test")
            other_tenant = _tenant_for(client, other, "security-other@example.test")
            tenant_ids.extend([tenant, other_tenant])
            project_id = _project_for(client, owner, tenant)
            headers = _auth(owner, "security-owner@example.test", tenant_id=tenant)

            _upload(
                client,
                headers,
                project_id,
                {
                    "app/handler.py": VULNERABLE,
                    "app/config.py": SECRET_FILE,
                    "requirements.txt": "requests==2.31.0\n",
                },
            )
            run_id = _run_for(client, headers, project_id)

            scan = client.post(
                f"/api/runs/{run_id}/security/scan",
                headers=headers,
                json={"scope": "full"},
            )
            assert scan.status_code == 202, scan.text
            body = scan.json()
            assert body["blocked"] is True
            assert body["critical"] >= 1
            assert body["high"] >= 1
            assert body["findings"] >= 2

            findings = client.get(
                f"/api/runs/{run_id}/security/findings?severity=critical",
                headers=headers,
            )
            assert findings.status_code == 200, findings.text
            critical = findings.json()
            assert critical
            assert all(item["severity"] == "critical" for item in critical)
            assert any(item["scanner"] == "gitleaks" for item in critical)
            assert all("sk-" not in (item["snippet"] or "") for item in critical)

            finding_id = critical[0]["id"]
            detail = client.get(f"/api/security/findings/{finding_id}", headers=headers)
            assert detail.status_code == 200, detail.text
            assert detail.json()["fix_prompt"]

            prompt = client.post(f"/api/security/findings/{finding_id}/fix-prompt", headers=headers)
            assert prompt.status_code == 200, prompt.text
            assert prompt.json()["target_files"]
            assert "smallest safe change" in prompt.json()["prompt"]

            run = client.get(f"/api/runs/{run_id}", headers=headers).json()
            assert run["status"] == "failed"

            proof = client.post(f"/api/runs/{run_id}/proof", headers=headers)
            assert proof.status_code == 200, proof.text
            assert proof.json()["score"] == 0
            assert any(check["id"] == "block" for check in proof.json()["checks"])

            # Rescan is idempotent: same finding count, no duplicates.
            rescan = client.post(
                f"/api/runs/{run_id}/security/scan", headers=headers, json={"scope": "full"}
            )
            assert rescan.status_code == 202
            assert rescan.json()["findings"] == body["findings"]

            # Viewer can read, cannot scan or change the policy.
            added = client.post(
                "/api/tenants/current/members",
                headers=headers,
                json={
                    "email": "security-viewer@example.test",
                    "role": "viewer",
                    "user_id": str(viewer),
                },
            )
            assert added.status_code == 201, added.text
            viewer_headers = _auth(viewer, "security-viewer@example.test", tenant_id=tenant)
            assert (
                client.get(
                    f"/api/runs/{run_id}/security/findings", headers=viewer_headers
                ).status_code
                == 200
            )
            assert (
                client.post(
                    f"/api/runs/{run_id}/security/scan",
                    headers=viewer_headers,
                    json={"scope": "full"},
                ).status_code
                == 403
            )
            assert (
                client.patch(
                    "/api/security/policy", headers=viewer_headers, json={"egress_allowlist": []}
                ).status_code
                == 403
            )

            other_headers = _auth(other, "security-other@example.test", tenant_id=other_tenant)
            assert (
                client.get(
                    f"/api/security/findings/{finding_id}", headers=other_headers
                ).status_code
                == 404
            )

            # Policy defaults and owner update.
            policy = client.get("/api/security/policy", headers=headers)
            assert policy.status_code == 200, policy.text
            assert policy.json()["scan_policy"]["secrets"] is True
            updated = client.patch(
                "/api/security/policy",
                headers=headers,
                json={
                    "egress_allowlist": ["api.example.com"],
                    "approval_rules": {"deploy": False},
                },
            )
            assert updated.status_code == 200, updated.text
            assert updated.json()["updated"] is True
            reread = client.get("/api/security/policy", headers=headers).json()
            assert reread["egress_allowlist"] == ["api.example.com"]
            assert reread["approval_rules"]["deploy"] is False
            invalid = client.patch(
                "/api/security/policy",
                headers=headers,
                json={"egress_allowlist": ["https://evil.example/path"]},
            )
            assert invalid.status_code == 422

            # RLS test: a different tenant sees nothing, on every scoped table.
            rls = client.post("/api/security/rls-test", headers=headers, json={})
            assert rls.status_code == 200, rls.text
            assert rls.json()["passed"] is True, rls.json()
            assert rls.json()["tables_checked"] == 20
            isolation = client.get("/api/security/isolation-check", headers=headers)
            assert isolation.status_code == 200, isolation.text
            assert isolation.json()["rows_visible"] == 0
            assert isolation.json()["tenants_checked"] == 2
    finally:
        _cleanup(tenant_ids=tenant_ids, user_ids=[owner, viewer, other])
        shutil.rmtree(import_root, ignore_errors=True)


@pytest.mark.skipif(not TEST_DB, reason="needs REPORX_TEST_DATABASE_URL")
def test_scan_without_import_is_unavailable_and_earns_no_security_credit() -> None:
    owner = uuid.uuid4()
    tenant_ids: list[uuid.UUID] = []
    try:
        with _make_client(database_url=TEST_DB) as client:
            tenant = _tenant_for(client, owner, "security-clean@example.test")
            tenant_ids.append(tenant)
            project_id = _project_for(client, owner, tenant)
            headers = _auth(owner, "security-clean@example.test", tenant_id=tenant)
            run_id = _run_for(client, headers, project_id)

            scan = client.post(
                f"/api/runs/{run_id}/security/scan", headers=headers, json={"scope": "changed"}
            )
            assert scan.status_code == 202, scan.text
            assert scan.json()["status"] == "unavailable"
            assert scan.json()["findings"] == 0
            assert scan.json()["blocked"] is False

            findings = client.get(f"/api/runs/{run_id}/security/findings", headers=headers)
            assert findings.status_code == 200
            assert findings.json() == []

            proof = client.post(f"/api/runs/{run_id}/proof", headers=headers)
            assert proof.status_code == 200, proof.text
            assert proof.json()["score"] < 100
            check = next(check for check in proof.json()["checks"] if check["id"] == "security")
            assert check["earned"] == 0
    finally:
        _cleanup(tenant_ids=tenant_ids, user_ids=[owner])


def test_osv_failure_is_distinct_from_no_packages(monkeypatch, tmp_path):
    from app.services import scanners

    monkeypatch.setattr(scanners, "_which", lambda *_: "osv-scanner")
    for code, expected in [(127, "error"), (128, "not_run"), (0, "error")]:
        monkeypatch.setattr(
            scanners,
            "_run",
            lambda *args, exit_code=code, **kwargs: subprocess.CompletedProcess(
                args, exit_code, "", "private scanner diagnostics"
            ),
        )
        outcome = scanners.run_osv_scanner(tmp_path)
        assert (outcome.status, outcome.real) == (expected, False)
        assert "private scanner diagnostics" not in (outcome.reason or "")


def test_osv_uses_reported_severity_and_collapses_aliases(monkeypatch, tmp_path):
    from app.services import scanners

    report = {
        "results": [
            {
                "source": {"path": "requirements.txt"},
                "packages": [
                    {
                        "vulnerabilities": [{"id": "Example-A"}, {"id": "Example-B"}],
                        "groups": [{"ids": ["Example-A", "Example-B"], "max_severity": "5.4"}],
                    }
                ],
            }
        ],
    }
    monkeypatch.setattr(scanners, "_which", lambda *_: "osv-scanner")
    monkeypatch.setattr(
        scanners,
        "_run",
        lambda *args, **kwargs: subprocess.CompletedProcess(args, 1, json.dumps(report), ""),
    )
    outcome = scanners.run_osv_scanner(tmp_path)
    assert outcome.status == "ran" and outcome.real
    assert [(item["file"], item["severity"]) for item in outcome.findings] == [
        ("requirements.txt", "medium")
    ]


def test_guided_fix_rechecks_rule_without_imported_test_execution(monkeypatch, tmp_path):
    from uuid import uuid4

    from app.models.security import SecurityFinding
    from app.services import security

    source = "import yaml\r\nparsed = yaml.load(raw)\r\n"
    target = tmp_path / "settings.py"
    target.write_bytes(source.encode())
    monkeypatch.setattr(security, "run_external_scanners", lambda _: [])
    finding = SecurityFinding(
        id=uuid4(),
        scanner="semgrep",
        file=target.name,
        line=2,
        severity="high",
        rule="python-yaml-load",
        message="Use a safe loader",
    )
    result = security.apply_guided_fix_to_copy(
        source_dir=tmp_path,
        finding=finding,
        file_text=source,
        run_tests_cmd="pytest -q",
    )
    assert result["applied"] and not result["tests_ran"]
    assert result["rescan"]["same_rule_before"] == 1
    assert result["rescan"]["same_rule_remaining"] == 0
    assert "@@ -2 +2 @@" in result["diff"]
    assert "yaml.safe_load(raw)\r\n" in result["patched_content"]
    assert target.read_bytes() == source.encode()
