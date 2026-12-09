from __future__ import annotations

from app.services.intelligence import (
    _build_graph,
    _detect_api_calls,
    _js_symbols_and_imports,
)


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


def test_tsx_components_and_jsx_usage_are_extracted():
    text = """\
import { Button } from './Button';

export function Card({ title }: Props) {
  return <Button label={title} />;
}

const Row = () => <Card title="x" />;
"""
    symbols, imports, calls = _js_symbols_and_imports(text, "components/Card.tsx")
    by_name = {s["name"]: s for s in symbols}

    assert by_name["Card"]["kind"] == "component"
    assert by_name["Row"]["kind"] == "component"
    assert by_name["Card"]["evidence"] == "js-jsx-component"
    # Line numbers point at the declaration, not the preceding blank line.
    assert by_name["Card"]["line"] == 3
    assert by_name["Row"]["line"] == 7
    assert any(i["to"] == "./Button" for i in imports)

    # JSX composition is attributed to the enclosing component, not the file.
    assert any(
        c["from_symbol"] == "Card" and c["to"] == "Button" and c["evidence"] == "jsx-usage"
        for c in calls
    )
    assert any(
        c["from_symbol"] == "Row" and c["to"] == "Card" and c["evidence"] == "jsx-usage"
        for c in calls
    )
    assert not any(c["to"] in {"return", "if"} for c in calls)

    # Plain .ts PascalCase helpers are not promoted to components.
    ts_symbols, _, _ = _js_symbols_and_imports(
        "export function BuildThing(a: number) { return a; }\n", "lib/util.ts"
    )
    assert ts_symbols[0]["kind"] == "function"


def test_jsx_component_composition_becomes_a_graph_edge():
    text = (
        "export function Button() { return <button />; }\n"
        "export function Card() { return <Button />; }\n"
    )
    symbols, _, calls = _js_symbols_and_imports(text, "components/ui.tsx")
    graph = _build_graph(
        paths=["components/ui.tsx"],
        imports=[],
        routes=[],
        models=[],
        entrypoints=[],
        calls=calls,
        symbols=symbols,
    )
    assert any(
        e["kind"] == "calls"
        and e["from"].startswith("sym:components/ui.tsx:Card")
        and e["to"].startswith("sym:components/ui.tsx:Button")
        for e in graph["edges"]
    )
