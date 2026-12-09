from __future__ import annotations

from importlib import import_module
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock
from uuid import uuid4

import pytest

from app.services.ai_review import (
    _chunk_text,
    _fallback_review,
    _retrieve,
    _symbol_hits,
    _tokens,
    _validated_answer,
)
from app.services.llm import LlmResult

review = import_module("app.services.ai_review")


def test_tokens_split_identifiers_and_drop_noise():
    tokens = _tokens("Where is SystemMapView / authenticate_user explained?")
    assert "system" in tokens
    assert "map" in tokens
    assert "view" in tokens
    assert "authenticate" in tokens
    assert "user" in tokens
    # stopwords and short fragments are not search terms
    assert "where" not in tokens
    assert "is" not in tokens


def test_chunk_text_is_line_addressed_and_overlapping():
    text = "\n".join(f"line {i}" for i in range(1, 121))
    chunks = _chunk_text("big.py", text, chunk_lines=60, overlap=15)
    assert chunks[0] == {
        "file": "big.py",
        "start_line": 1,
        "end_line": 60,
        "text": chunks[0]["text"],
    }
    # 60 lines per chunk, 45-line step, overlap preserved
    assert chunks[1]["start_line"] == 46
    assert chunks[1]["end_line"] == 105
    assert chunks[-1]["end_line"] == 120
    assert all(c["start_line"] <= c["end_line"] for c in chunks)


def test_retrieve_ranks_the_file_that_defines_the_symbol(tmp_path):
    (tmp_path / "auth.py").write_text(
        "import os\n\ndef authenticate_user(token):\n    return bool(token)\n",
        encoding="utf-8",
    )
    (tmp_path / "utils.py").write_text("def add(a, b):\n    return a + b\n", encoding="utf-8")

    snippets, citations, scanned = _retrieve(tmp_path, "Where is authenticate_user defined?")

    assert scanned > 0
    assert snippets[0]["file"] == "auth.py"
    assert citations[0]["file"] == "auth.py"
    # the citation points at the declaration line, not just the chunk start
    assert citations[0]["line"] == 3
    assert "authenticate" in citations[0]["reason"]


def test_retrieve_uses_path_matches_when_content_is_generic(tmp_path):
    (tmp_path / "lib").mkdir()
    (tmp_path / "lib" / "workspace.tsx").write_text(
        "export function helper() {\n  return 1;\n}\n", encoding="utf-8"
    )
    (tmp_path / "lib" / "math.ts").write_text(
        "export const add = (a, b) => a + b;\n", encoding="utf-8"
    )

    snippets, citations, _ = _retrieve(tmp_path, "How is workspace selected node state stored?")

    assert snippets
    assert snippets[0]["file"] == "lib/workspace.tsx"
    assert citations[0]["line"] == 1


def test_retrieve_skips_vendored_and_minified_files(tmp_path):
    (tmp_path / "node_modules" / "pkg").mkdir(parents=True)
    (tmp_path / "node_modules" / "pkg" / "index.js").write_text(
        "function authenticateUser(){return true}\n", encoding="utf-8"
    )
    (tmp_path / "bundle.js").write_text(
        "var authenticateUser=function(){" + "x" * 5000 + "};\n", encoding="utf-8"
    )
    (tmp_path / "app.py").write_text("def authenticate_user():\n    pass\n", encoding="utf-8")

    snippets, citations, _ = _retrieve(tmp_path, "authenticate user")
    files = [s["file"] for s in snippets]
    assert files == ["app.py"]
    assert all(c["file"] == "app.py" for c in citations)


def test_retrieve_returns_nothing_for_stopword_only_questions(tmp_path):
    (tmp_path / "app.py").write_text("def run():\n    pass\n", encoding="utf-8")
    snippets, citations, _ = _retrieve(tmp_path, "please explain the project")
    assert snippets == []
    assert citations == []


def test_symbol_hits_pin_the_declaration_line_before_lexical_matches(tmp_path):
    (tmp_path / "lib").mkdir()
    body = "\n".join(f"// filler {i}" for i in range(1, 189))
    body += "\nexport function WorkspaceProvider() {\n  return load();\n}\n"
    (tmp_path / "lib" / "workspace.tsx").write_text(body, encoding="utf-8")
    (tmp_path / "lib" / "notes.md").write_text(
        "WorkspaceProvider load workspace provider intelligence\n", encoding="utf-8"
    )
    intel = {
        "graph": {
            "nodes": [
                {
                    "id": "sym:lib/workspace.tsx:WorkspaceProvider:189",
                    "label": "WorkspaceProvider",
                    "kind": "function",
                    "file": "lib/workspace.tsx",
                    "line": 189,
                },
                {
                    # Generic labels made only of stopwords must not match.
                    "id": "sym:models.py:Project:16",
                    "label": "Project",
                    "kind": "model-class",
                    "file": "models.py",
                    "line": 16,
                },
            ]
        }
    }

    hits = _symbol_hits(intel, "How does WorkspaceProvider load project intelligence?")
    assert hits and hits[0]["label"] == "WorkspaceProvider"
    assert all(hit["label"] != "Project" for hit in hits)
    assert hits and hits[0]["line"] == 189
    assert hits[0]["exact"] is True

    snippets, citations, _ = _retrieve(
        tmp_path, "How does WorkspaceProvider load intelligence?", symbol_hits=hits
    )
    assert citations[0]["file"] == "lib/workspace.tsx"
    assert citations[0]["line"] == 189
    assert citations[0]["reason"].startswith("symbol WorkspaceProvider")

    # Split identifiers ("workspace provider") still resolve the symbol.
    loose = _symbol_hits(intel, "how does the workspace provider load intelligence")
    assert loose and loose[0]["line"] == 189


def test_fallback_review_cites_retrieved_lines_and_stays_honest():
    intel = {"files": 2, "languages": ["python"], "limitations": ["Only imported files."]}
    citations = [{"file": "auth.py", "line": 3, "reason": "matched authenticate"}]

    answer = _fallback_review(
        intel,
        [{"file": "auth.py"}],
        citations,
        "template mode requested",
        question="Where is auth?",
    )

    assert "auth.py:3" in answer
    assert "Evidence-based fallback" in answer
    assert "Only imported files." in answer
    assert "template mode requested" in answer
    assert "## Direct answer" in answer
    assert "## Evidence" in answer

    empty = _fallback_review(intel, [], [], None, question="unknown")
    assert "No grounded evidence matched" in empty
    assert "## Gaps / uncertainty" in empty


def test_question_code_hits_prefer_frontend_symbol_for_open_file_question(tmp_path):
    from app.services.ai_review import _question_code_hits

    (tmp_path / "lib").mkdir()
    (tmp_path / "backend").mkdir()
    (tmp_path / "lib" / "workspace.tsx").write_text(
        "export function WorkspaceProvider() {\n  const openCodeFile = (p: string, line?: number) => {\n    return {p,line};\n  };\n}\n",
        encoding="utf-8",
    )
    (tmp_path / "backend" / "models.py").write_text(
        "class SecurityFinding:\n    file = ''\n    line = 0\n",
        encoding="utf-8",
    )
    hits = _question_code_hits(
        tmp_path, "How does the frontend open a cited file/line in Code Explorer?"
    )
    assert hits
    assert hits[0]["file"] == "lib/workspace.tsx"
    assert hits[0]["label"] == "openCodeFile"


def test_retrieval_keeps_long_context_anchor_and_redacts_source(tmp_path):
    secret = "ghp_" + "F" * 30
    lines = ["# " + "x" * 130] * 23 + [
        "def special_operation():",
        f"    sample = '{secret}'",
        "    return sample",
    ]
    (tmp_path / "source.py").write_text("\n".join(lines), encoding="utf-8")
    snippets, citations, _ = _retrieve(tmp_path, "What does special_operation do?")

    assert citations[0]["line"] == 24
    assert "> 24: def special_operation():" in snippets[0]["excerpt"]
    assert "[REDACTED]" in snippets[0]["excerpt"]
    assert secret not in snippets[0]["excerpt"]


def test_backend_intent_without_matching_source_returns_no_citation(tmp_path):
    backend = tmp_path / "backend"
    backend.mkdir()
    (backend / "unrelated.py").write_text("result = 7", encoding="utf-8")
    snippets, citations, _ = _retrieve(tmp_path, "Which route handles puzzlebox?")
    assert snippets == citations == []


def test_split_identifier_questions_retrieve_graph_builder_and_route_handler(tmp_path):
    fixtures = {
        "backend/app/services/intelligence.py": "\ndef _build_graph():\n    return {}\n",
        "backend/app/api/routes/demo.py": "def build_graph():\n    return {}\n",
        "backend/app/api/routes/security.py": "@router.post('/guided-fix')\nasync def guided_fix_plan():\n    return {}\n",
        "backend/app/services/security.py": "def build_guided_fix_plan():\n    return {}\n",
        "components/Marketing.tsx": "export const graph = 'Explore your architecture graphs';",
    }
    for relative, source in fixtures.items():
        target = tmp_path / relative
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(source, encoding="utf-8")

    _, graph, _ = _retrieve(tmp_path, "Which function builds architecture graphs?")
    assert graph[0]["file"] == "backend/app/services/intelligence.py"
    assert graph[0]["line"] == 2
    assert graph[0]["reason"] == "symbol _build_graph (symbol)"

    _, route, _ = _retrieve(tmp_path, "Which API handler builds the guided fix plan?")
    assert route[0]["file"] == "backend/app/api/routes/security.py"
    assert route[0]["line"] == 2


def _answer(path: str = "source.py", line: int = 2) -> str:
    return (
        f"## Direct answer\n- The function returns 7. `{path}:{line}`\n"
        f"## Evidence\n- `{path}:{line}` contains the function definition.\n"
        "## Gaps / uncertainty\n- None.\n"
        "## Next checks\n- None."
    )


def test_validation_requires_listed_citations_and_correct_sections():
    citations = [{"file": "source.py", "line": 2}]
    answer = _answer()
    assert _validated_answer(answer, citations) == answer
    assert _validated_answer(_answer("made_up.py"), citations) is None
    assert _validated_answer(_answer(line=99), citations) is None
    assert _validated_answer(answer, []) is None
    assert _validated_answer("Preamble\n" + answer, citations) is None
    assert _validated_answer(answer.replace("## Evidence", "### Evidence"), citations) is None
    assert _validated_answer(answer.replace("- None.", "- `invented.py:14`"), citations) is None


@pytest.mark.parametrize(("valid", "quarantined"), [(True, False), (False, False), (True, True)])
async def test_review_uses_graph_snapshot_and_labels_returned_answer(
    tmp_path, monkeypatch, valid, quarantined
):
    tenant_id, project_id, snapshot_id = uuid4(), uuid4(), uuid4()
    (tmp_path / "source.py").write_text(
        "# comment\ndef mystery_symbol():\n    return 7\n", encoding="utf-8"
    )
    (tmp_path / "untracked.py").write_text(
        "def mystery_symbol():\n    return 42\n", encoding="utf-8"
    )
    get_import = AsyncMock(return_value=SimpleNamespace(meta={"files": [{"path": "source.py"}]}))
    monkeypatch.setattr(review, "get_project", AsyncMock())
    monkeypatch.setattr(
        review,
        "project_intelligence",
        AsyncMock(
            return_value={
                "import_id": str(snapshot_id),
                "status": "quarantined" if quarantined else "ready",
                "graph": {"nodes": []},
            }
        ),
    )
    monkeypatch.setattr(review, "get_import", get_import)
    snapshot_dir = Mock(return_value=tmp_path)
    monkeypatch.setattr(review, "import_dir", snapshot_dir)
    model_answer = _answer() if valid else _answer("untracked.py", 1)
    complete = AsyncMock(
        return_value=LlmResult(model_answer, "ollama", "probe-model", 321, 12, 5, False, False)
    )
    monkeypatch.setattr(review, "complete", complete)

    session = object()
    result = await review.ai_review(
        session,
        tenant_id=tenant_id,
        project_id=project_id,
        question="What does mystery_symbol do?",
        provider_mode="local",
    )

    get_import.assert_awaited_once_with(session, tenant_id=tenant_id, import_id=snapshot_id)
    snapshot_dir.assert_called_once_with(tenant_id, snapshot_id)
    assert result["import_id"] == str(snapshot_id)
    assert result["context_files"] == ["source.py"]
    assert result["retrieval"]["chunks_scanned"] == 1
    if quarantined:
        complete.assert_not_awaited()
        assert result["model_latency_ms"] is None
        assert result["provenance"] == "DETERMINISTIC_EVIDENCE_FALLBACK"
        assert result["citations"][0]["file"] == "source.py"
        return
    assert result["model_latency_ms"] == 321
    assert "untracked.py" not in complete.await_args.kwargs["prompt"]
    assert complete.await_args.kwargs["provider_mode"] == "ollama"
    if valid:
        assert result["provenance"] == "LIVE_OLLAMA"
        assert result["provider"] == "ollama"
        assert result["simulated"] is False
        assert result["answer"] == model_answer
    else:
        assert result["provenance"] == "DETERMINISTIC_EVIDENCE_FALLBACK"
        assert result["provider"] == "template"
        assert result["model"] is None
        assert result["simulated"] is True
        assert "untracked.py" not in result["answer"]


async def test_no_source_review_skips_model_and_marks_unavailable(monkeypatch):
    complete = AsyncMock()
    monkeypatch.setattr(review, "complete", complete)
    result = await review.ai_review(None, tenant_id=uuid4(), project_id=uuid4(), question="Mystery")
    complete.assert_not_awaited()
    assert result["provenance"] == "UNAVAILABLE"
    assert result["citations"] == []
