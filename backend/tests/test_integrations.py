from __future__ import annotations

import io
import os
import uuid
import zipfile

import pytest
from fastapi.testclient import TestClient

from app.core.config import clear_settings_cache
from app.db.session import reset_database_state
from app.main import create_app

TEST_DB = os.environ.get("REPORX_TEST_DATABASE_URL")


def _zip(files):
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        for n, c in files.items():
            z.writestr(n, c)
    return buf.getvalue()


def test_github_status_not_configured():
    os.environ["DEMO_MODE"] = "true"
    os.environ["DATABASE_URL"] = ""
    os.environ["GITHUB_TOKEN"] = ""
    clear_settings_cache()
    reset_database_state()
    client = TestClient(create_app())
    r = client.get("/api/integrations/github/status")
    assert r.status_code == 200
    b = r.json()
    assert b["configured"] is False
    assert b["features"]["pr_analysis"] is False


def test_trace_summary_db_backed():
    if not TEST_DB:
        pytest.skip("needs REPORX_TEST_DATABASE_URL")
    os.environ["DEMO_MODE"] = "true"
    os.environ["SUPABASE_JWT_SECRET"] = ""
    os.environ["RATE_LIMIT_ENABLED"] = "false"
    os.environ["DATABASE_URL"] = TEST_DB
    os.environ["FRONTEND_DIR"] = os.path.join(os.path.dirname(__file__), "no-built-ui")
    clear_settings_cache()
    reset_database_state()
    with TestClient(create_app()) as client:
        auth = client.post(
            "/api/auth/demo-token",
            json={
                "client_id": f"test-{uuid.uuid4().hex[:10]}",
                "email": f"trace-{uuid.uuid4().hex[:8]}@example.test",
                "display_name": "Tester",
            },
        )
        assert auth.status_code == 200
        headers = {"Authorization": f"Bearer {auth.json()['access_token']}"}
        p = client.post(
            "/api/projects", headers=headers, json={"name": "Trace Demo", "description": "x"}
        )
        assert p.status_code == 201
        pid = p.json()["id"]
        z = _zip({"main.py": 'print("hi")'})
        imp = client.post(
            f"/api/projects/{pid}/imports/upload",
            headers=headers,
            files={"file": ("repo.zip", z, "application/zip")},
        )
        assert imp.status_code == 201
        run = client.post(
            "/api/runs",
            headers=headers,
            json={
                "project_id": pid,
                "brief": "test",
                "template": "web-app",
                "constraints": {},
                "mode": "demo",
            },
        )
        assert run.status_code == 202
        run_id = run.json()["run_id"]
        ing = client.post(
            f"/api/runs/{run_id}/traces/ingest",
            headers=headers,
            json={
                "spans": [
                    {
                        "trace_id": "t1",
                        "span_id": "s1",
                        "operation": "GET /health",
                        "service": "api",
                        "duration_ms": 12,
                        "status": "ok",
                        "attributes": {"http.route": "/health", "code.filepath": "main.py"},
                    }
                ]
            },
        )
        assert ing.status_code == 200
        s = client.get(f"/api/runs/{run_id}/traces/summary", headers=headers)
        assert s.status_code == 200
        body = s.json()
        assert body["total_spans"] >= 1
        assert body["services"][0]["name"] == "api"
        assert body["correlations"]["files_seen_in_trace_attributes"][0]["file"] == "main.py"
    os.environ["DATABASE_URL"] = ""
    clear_settings_cache()
    reset_database_state()


def test_scan_job_lifecycle_db_backed():
    if not TEST_DB:
        pytest.skip("needs REPORX_TEST_DATABASE_URL")
    os.environ["DEMO_MODE"] = "true"
    os.environ["SUPABASE_JWT_SECRET"] = ""
    os.environ["RATE_LIMIT_ENABLED"] = "false"
    os.environ["DATABASE_URL"] = TEST_DB
    os.environ["FRONTEND_DIR"] = os.path.join(os.path.dirname(__file__), "no-built-ui")
    clear_settings_cache()
    reset_database_state()
    with TestClient(create_app()) as client:
        auth = client.post(
            "/api/auth/demo-token",
            json={
                "client_id": f"test-{uuid.uuid4().hex[:10]}",
                "email": f"job-{uuid.uuid4().hex[:8]}@example.test",
                "display_name": "Tester",
            },
        )
        assert auth.status_code == 200
        headers = {"Authorization": f"Bearer {auth.json()['access_token']}"}
        p = client.post(
            "/api/projects", headers=headers, json={"name": "Job Demo", "description": "x"}
        )
        pid = p.json()["id"]
        z = _zip({"app.py": "eval(input())\n"})
        imp = client.post(
            f"/api/projects/{pid}/imports/upload",
            headers=headers,
            files={"file": ("repo.zip", z, "application/zip")},
        )
        assert imp.status_code == 201
        run = client.post(
            "/api/runs",
            headers=headers,
            json={
                "project_id": pid,
                "brief": "test",
                "template": "web-app",
                "constraints": {},
                "mode": "demo",
            },
        )
        assert run.status_code == 202
        run_id = run.json()["run_id"]
        job = client.post(
            f"/api/runs/{run_id}/security/scan-jobs", headers=headers, json={"scope": "workspace"}
        )
        assert job.status_code == 202
        jid = job.json()["id"]
        # poll briefly
        body = None
        for _ in range(30):
            g = client.get(f"/api/security/scan-jobs/{jid}", headers=headers)
            assert g.status_code == 200
            body = g.json()
            if body["status"] in ("completed", "failed", "cancelled"):
                break
            import time as _t

            _t.sleep(0.1)
        assert body is not None
        assert body["status"] in ("completed", "failed", "cancelled")
        if body["status"] == "completed":
            assert "result" in body
    os.environ["DATABASE_URL"] = ""
    clear_settings_cache()
    reset_database_state()
