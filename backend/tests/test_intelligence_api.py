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


def _auth(client: TestClient, email: str) -> dict[str, str]:
    resp = client.post(
        "/api/auth/demo-token",
        json={
            "client_id": f"test-{uuid.uuid4().hex[:10]}",
            "email": email,
            "display_name": "Tester",
        },
    )
    assert resp.status_code == 200, resp.text
    return {"Authorization": f"Bearer {resp.json()['access_token']}"}


def _zip(files: dict[str, str]) -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        for name, content in files.items():
            z.writestr(name, content)
    return buf.getvalue()


@pytest.mark.skipif(not TEST_DB, reason="needs REPORX_TEST_DATABASE_URL")
def test_intelligence_sbom_ai_review_and_reports():
    os.environ["DEMO_MODE"] = "true"
    os.environ["SUPABASE_JWT_SECRET"] = ""
    os.environ["RATE_LIMIT_ENABLED"] = "false"
    os.environ["DATABASE_URL"] = TEST_DB or ""
    os.environ["FRONTEND_DIR"] = os.path.join(os.path.dirname(__file__), "no-built-ui")
    clear_settings_cache()
    reset_database_state()
    with TestClient(create_app()) as client:
        headers = _auth(client, f"intel-{uuid.uuid4().hex[:8]}@example.test")
        p = client.post(
            "/api/projects", headers=headers, json={"name": "Intel Demo", "description": "x"}
        )
        assert p.status_code == 201, p.text
        pid = p.json()["id"]

        z = _zip(
            {
                "main.py": 'from fastapi import FastAPI\napp = FastAPI()\n@app.get("/health")\ndef health():\n    return {"ok": True}\n',
                "models.py": "class User(Base):\n    pass\n",
                "requirements.txt": "fastapi==0.111.0\nrequests==2.31.0\n",
                "package.json": '{"dependencies":{"react":"18.2.0"}}',
            }
        )
        imp = client.post(
            f"/api/projects/{pid}/imports/upload",
            headers=headers,
            files={"file": ("repo.zip", z, "application/zip")},
        )
        assert imp.status_code == 201, imp.text

        intel = client.get(f"/api/projects/{pid}/intelligence", headers=headers)
        assert intel.status_code == 200, intel.text
        body = intel.json()
        assert body["files"] >= 3
        assert any(r.get("path") == "/health" for r in body.get("routes", []))
        assert any(m.get("name") == "User" for m in body.get("models", []))
        assert body["graph"]["nodes"]
        assert body.get("index_meta", {}).get("mode") == "static-ast+heuristic"
        assert isinstance(body.get("calls", []), list)

        sbom = client.get(f"/api/projects/{pid}/sbom", headers=headers)
        assert sbom.status_code == 200, sbom.text
        sbom_body = sbom.json()
        assert sbom_body["component_count"] >= 2
        assert sbom_body["format"] == "cyclonedx-json"

        review = client.post(
            f"/api/projects/{pid}/ai-review",
            headers=headers,
            json={"question": "Any security risks?", "provider_mode": "template"},
        )
        assert review.status_code == 200, review.text
        rb = review.json()
        assert rb["project_id"] == pid
        assert "answer" in rb

        # create run and scan
        run = client.post(
            "/api/runs",
            headers=headers,
            json={
                "project_id": pid,
                "brief": "test security review",
                "template": "web-app",
                "constraints": {},
                "mode": "demo",
            },
        )
        assert run.status_code == 202, run.text
        run_id = run.json()["run_id"]

        scan = client.post(
            f"/api/runs/{run_id}/security/scan", headers=headers, json={"scope": "full"}
        )
        assert scan.status_code in (200, 202), scan.text
        scan_body = scan.json()
        assert "scanners" in scan_body

        comp = client.get(f"/api/runs/{run_id}/security/compare", headers=headers)
        assert comp.status_code == 200, comp.text

        rep = client.get(f"/api/runs/{run_id}/report?format=json", headers=headers)
        assert rep.status_code == 200, rep.text
        assert rep.json()["run_id"] == run_id

        sarif = client.get(
            f"/api/runs/{run_id}/security/findings/export?format=sarif", headers=headers
        )
        assert sarif.status_code == 200, sarif.text
        assert sarif.json()["version"] == "2.1.0"

        # traces ingest/list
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
                    }
                ]
            },
        )
        assert ing.status_code == 200, ing.text
        traces = client.get(f"/api/runs/{run_id}/traces", headers=headers)
        assert traces.status_code == 200, traces.text
        assert traces.json()["count"] >= 1
    os.environ["DATABASE_URL"] = ""
    clear_settings_cache()
    reset_database_state()
