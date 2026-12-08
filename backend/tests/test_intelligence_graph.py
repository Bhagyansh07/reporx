from __future__ import annotations

from app.services.intelligence import _build_graph, _detect_api_calls


def test_detect_api_calls_and_route_matching(tmp_path):
    # minimal frontend file calling a backend route
    src = tmp_path / "web"
    src.mkdir()
    (src / "api.ts").write_text(
        "export async function load(){ return fetch(`/api/projects/${id}/intelligence`); }\n"
        "export async function create(){ return request('/api/projects', {method:'POST'}); }\n",
        encoding="utf-8",
    )
    (tmp_path / "backend" / "app" / "api" / "routes").mkdir(parents=True)
    (tmp_path / "backend" / "app" / "api" / "routes" / "projects.py").write_text(
        "from fastapi import APIRouter\nrouter=APIRouter()\n@router.get('/projects/{project_id}/intelligence')\ndef x():...\n@router.post('/projects')\ndef y():...\n",
        encoding="utf-8",
    )

    paths = [
        "web/api.ts",
        "backend/app/api/routes/projects.py",
    ]
    api_calls = _detect_api_calls(paths, tmp_path)
    assert any(c["path"].startswith("/api/projects") for c in api_calls)

    graph = _build_graph(
        paths=paths,
        imports=[],
        routes=[
            {
                "method": "GET",
                "path": "/projects/{project_id}/intelligence",
                "file": "backend/app/api/routes/projects.py",
                "evidence": "fastapi-route",
                "confidence": "high",
            },
            {
                "method": "POST",
                "path": "/projects",
                "file": "backend/app/api/routes/projects.py",
                "evidence": "fastapi-route",
                "confidence": "high",
            },
        ],
        models=[],
        entrypoints=[],
        calls=[],
        symbols=[],
        api_calls=api_calls,
    )
    kinds = {e["kind"] for e in graph["edges"]}
    assert "calls-api" in kinds
    assert "resolves-to-route" in kinds or "frontend-to-backend" in kinds
    # no fake nodes without evidence: every node has kind+label
    assert all(n.get("kind") and n.get("label") for n in graph["nodes"])
    # edges carry evidence/confidence
    api_edges = [
        e
        for e in graph["edges"]
        if e["kind"] in ("calls-api", "resolves-to-route", "frontend-to-backend")
    ]
    assert api_edges
    assert all(e.get("evidence") for e in api_edges)
