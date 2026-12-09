"""AI review grounded in imported repo context (honest).

Retrieval is deterministic and lexical: the question is tokenised, every
imported text file is split into line-addressable chunks, and chunks are ranked
with a small BM25-style score (term frequency * inverse document frequency plus
a path-match bonus). The top chunks become both the prompt context and the
`citations` returned to the UI, so every answer can point back to a real
`path:line` inside the imported snapshot.

Uses the configured LLM router. If no LLM is configured, returns a
template-based review marked simulated=true. Either way the citations describe
what was actually retrieved, not what a model claims to have read.
"""

from __future__ import annotations

import math
import re
from collections import Counter
from pathlib import Path
from uuid import UUID

from sqlalchemy.ext.asyncio import AsyncSession

from app.services.imports import import_dir, latest_import
from app.services.intelligence import project_intelligence
from app.services.llm import complete
from app.services.projects import get_project

# Text files worth retrieving from. Binary artefacts and huge bundles are
# skipped rather than guessed at.
_RETRIEVAL_EXTS = {
    ".py",
    ".pyi",
    ".ts",
    ".tsx",
    ".js",
    ".jsx",
    ".mjs",
    ".cjs",
    ".go",
    ".java",
    ".kt",
    ".rb",
    ".rs",
    ".php",
    ".cs",
    ".swift",
    ".sql",
    ".prisma",
    ".graphql",
    ".proto",
    ".md",
    ".mdx",
    ".json",
    ".yaml",
    ".yml",
    ".toml",
    ".ini",
    ".cfg",
    ".env.example",
    ".css",
    ".scss",
    ".html",
    ".vue",
    ".svelte",
}

_SKIP_DIRS = {
    ".git",
    ".github",
    ".next",
    ".turbo",
    ".venv",
    "venv",
    "node_modules",
    "__pycache__",
    "dist",
    "build",
    "out",
    "coverage",
    "vendor",
    "target",
}

_STOPWORDS = {
    "about",
    "after",
    "again",
    "against",
    "all",
    "also",
    "and",
    "any",
    "are",
    "because",
    "been",
    "before",
    "being",
    "between",
    "both",
    "but",
    "can",
    "code",
    "codebase",
    "could",
    "does",
    "each",
    "explain",
    "from",
    "get",
    "give",
    "have",
    "here",
    "how",
    "into",
    "its",
    "just",
    "like",
    "list",
    "make",
    "many",
    "more",
    "most",
    "much",
    "must",
    "need",
    "not",
    "now",
    "only",
    "other",
    "our",
    "out",
    "over",
    "please",
    "project",
    "provide",
    "repository",
    "return",
    "same",
    "should",
    "show",
    "some",
    "such",
    "summary",
    "summarize",
    "than",
    "that",
    "the",
    "their",
    "them",
    "then",
    "there",
    "these",
    "they",
    "this",
    "those",
    "through",
    "under",
    "use",
    "used",
    "using",
    "very",
    "was",
    "were",
    "what",
    "when",
    "where",
    "which",
    "while",
    "who",
    "why",
    "will",
    "with",
    "would",
    "you",
    "your",
}

_WORD_SPLIT = re.compile(r"[^A-Za-z0-9]+")
_CAMEL_BOUNDARY = re.compile(r"[A-Z]+(?=[A-Z][a-z])|[A-Z]?[a-z]+|[0-9]+|[A-Z]+")

_CHUNK_LINES = 60
_CHUNK_OVERLAP = 15
_MAX_CHUNKS = 6
_MAX_CHUNKS_PER_FILE = 2
_MAX_FILE_BYTES = 200_000
_MAX_SCAN_BYTES = 8_000_000
_MAX_EXCERPT_CHARS = 3000


def _tokens(text: str) -> set[str]:
    """Split prose and identifiers (camelCase/snake_case) into search tokens."""
    out: set[str] = set()
    for word in _WORD_SPLIT.split(text or ""):
        if not word:
            continue
        for part in _CAMEL_BOUNDARY.findall(word) or [word]:
            low = part.lower()
            if len(low) < 3 or low.isdigit() or low in _STOPWORDS:
                continue
            out.add(low)
    return out


def _chunk_text(
    rel: str, text: str, *, chunk_lines: int = _CHUNK_LINES, overlap: int = _CHUNK_OVERLAP
) -> list[dict]:
    """Split a file into overlapping, line-addressed chunks."""
    lines = text.splitlines()
    if not lines:
        return []
    if len(lines) <= chunk_lines:
        return [{"file": rel, "start_line": 1, "end_line": len(lines), "text": text}]
    step = max(1, chunk_lines - overlap)
    chunks = []
    start = 0
    while start < len(lines):
        end = min(start + chunk_lines, len(lines))
        chunks.append(
            {
                "file": rel,
                "start_line": start + 1,
                "end_line": end,
                "text": "\n".join(lines[start:end]),
            }
        )
        if end >= len(lines):
            break
        start += step
    return chunks


def _iter_chunks(root: Path) -> tuple[list[dict], int]:
    """Read candidate files under the import root and yield chunks."""
    try:
        base = root.resolve()
    except OSError:
        return [], 0
    chunks: list[dict] = []
    scanned = 0
    for path in sorted(base.rglob("*")):
        if scanned >= _MAX_SCAN_BYTES:
            break
        try:
            if not path.is_file():
                continue
            rel_path = path.relative_to(base)
        except (OSError, ValueError):
            continue
        if any(part in _SKIP_DIRS for part in rel_path.parts[:-1]):
            continue
        if path.suffix.lower() not in _RETRIEVAL_EXTS and not path.name.endswith(".env.example"):
            continue
        try:
            if path.stat().st_size > _MAX_FILE_BYTES:
                continue
            blob = path.read_bytes()
        except OSError:
            continue
        scanned += len(blob)
        if b"\x00" in blob[:2048]:
            continue
        text = blob.decode("utf-8", errors="ignore")
        head = text.splitlines()[:50]
        if head and max(len(line) for line in head) > 2000:
            # Minified/bundled output; line addresses would be meaningless.
            continue
        rel = rel_path.as_posix()
        chunks.extend(_chunk_text(rel, text))
    return chunks, scanned


def _rank_chunks(chunks: list[dict], question: str) -> list[dict]:
    """BM25-style ranking with a path-match bonus. Pure, deterministic."""
    q_tokens = _tokens(question)
    if not q_tokens or not chunks:
        return []

    counts = [Counter(_tokens(ch["text"])) for ch in chunks]
    lengths = [sum(counter.values()) for counter in counts]
    avg_len = (sum(lengths) / len(lengths)) or 1.0
    doc_freq: Counter = Counter()
    for counter in counts:
        doc_freq.update(counter.keys())
    total = len(chunks)
    k1, b = 1.2, 0.75

    ranked = []
    for chunk, counter, length in zip(chunks, counts, lengths, strict=True):
        path_tokens = _tokens(chunk["file"])
        score = 0.0
        matched: dict[str, float] = {}
        for token in q_tokens:
            tf = counter.get(token, 0)
            idf = math.log(1 + (total - doc_freq[token] + 0.5) / (doc_freq[token] + 0.5))
            if tf:
                norm = tf + k1 * (1 - b + b * (length / avg_len))
                score += idf * (tf * (k1 + 1)) / norm
                matched[token] = max(matched.get(token, 0.0), idf)
            if token in path_tokens:
                # A symbol/file name in the question is a strong signal even
                # when the file body uses the token sparingly.
                score += 2.0 * idf
                matched[token] = max(matched.get(token, 0.0), 2.0 * idf)
        if score <= 0:
            continue
        suffix = Path(chunk["file"]).suffix.lower()
        if suffix in {".md", ".mdx"}:
            # Documentation mentions every concept; keep code ranked above it.
            score *= 0.6
        elif suffix in {".json", ".yaml", ".yml", ".toml", ".ini", ".cfg"}:
            score *= 0.85
        ordered = sorted(matched.items(), key=lambda pair: (-pair[1], pair[0]))
        ranked.append({"chunk": chunk, "score": score, "matched": [t for t, _ in ordered]})

    ranked.sort(key=lambda item: (-item["score"], item["chunk"]["file"]))
    return ranked


def _locate_line(chunk: dict, tokens: list[str]) -> int:
    """Return the first line in the chunk that contains the best token."""
    lines = chunk["text"].splitlines()
    for token in tokens:
        for offset, line in enumerate(lines):
            if token in line.lower():
                return chunk["start_line"] + offset
    return chunk["start_line"]


def _symbol_hits(intel: dict, question: str, *, limit: int = 4) -> list[dict]:
    """Match named symbols from the deterministic index to the question.

    The index already knows where each function/class/component is declared, so
    a question mentioning `WorkspaceProvider` can cite its exact declaration
    instead of hoping lexical similarity lands on the right chunk.
    """
    q_tokens = _tokens(question)
    q_lower = (question or "").lower()
    if not q_tokens:
        return []
    hits: list[dict] = []
    seen: set[tuple[str, int]] = set()
    for node in (intel.get("graph") or {}).get("nodes") or []:
        kind = node.get("kind")
        if kind not in {"function", "class", "component", "model-class", "model"}:
            continue
        file = node.get("file")
        line = node.get("line")
        label = node.get("label") or ""
        if not file or not line or len(label) < 3:
            continue
        label_tokens = _tokens(label)
        if not label_tokens:
            # Labels made only of generic words ("Project", "Provider") would
            # match every question and add noise instead of evidence.
            continue
        exact = bool(
            re.search(
                rf"(?<![a-z0-9_]){re.escape(label.lower())}(?![a-z0-9_])",
                q_lower,
            )
        )
        if not exact:
            # Split-identifier matching needs at least two meaningful tokens;
            # otherwise a common single word ("import", "provider") in the
            # question would drag in unrelated declarations.
            if len(label_tokens) < 2 or not label_tokens.issubset(q_tokens):
                continue
        key = (str(file), int(line))
        if key in seen:
            continue
        seen.add(key)
        hits.append(
            {
                "file": str(file),
                "line": int(line),
                "end_line": node.get("end_line"),
                "label": label,
                "kind": kind,
                "exact": exact,
            }
        )
    hits.sort(key=lambda h: (0 if h["exact"] else 1, h["file"], h["line"]))
    return hits[:limit]


def _retrieve(
    root: Path | None,
    question: str,
    *,
    limit: int = _MAX_CHUNKS,
    symbol_hits: list[dict] | None = None,
) -> tuple[list[dict], list[dict], int]:
    """Return (prompt snippets, citations, chunks scanned)."""
    if root is None:
        return [], [], 0
    chunks, scanned = _iter_chunks(root)
    ranked = _rank_chunks(chunks, question)
    by_file: dict[str, list[dict]] = {}
    for chunk in chunks:
        by_file.setdefault(chunk["file"], []).append(chunk)

    snippets: list[dict] = []
    citations: list[dict] = []
    seen_chunks: set[tuple[str, int]] = set()
    per_file: Counter = Counter()

    def _add(chunk: dict, line: int, reason: str) -> bool:
        key = (chunk["file"], chunk["start_line"])
        if key in seen_chunks:
            return False
        seen_chunks.add(key)
        per_file[chunk["file"]] += 1
        snippets.append(
            {
                "file": chunk["file"],
                "start_line": chunk["start_line"],
                "end_line": chunk["end_line"],
                "excerpt": chunk["text"][:_MAX_EXCERPT_CHARS],
            }
        )
        citations.append(
            {"file": chunk["file"], "line": line, "end_line": chunk["end_line"], "reason": reason}
        )
        return True

    # Symbol declarations from the index take precedence over lexical hits.
    for hit in symbol_hits or []:
        chunk = next(
            (
                c
                for c in by_file.get(hit["file"], [])
                if c["start_line"] <= hit["line"] <= c["end_line"]
            ),
            None,
        )
        if chunk is None:
            continue
        if _add(chunk, hit["line"], f"symbol {hit['label']} ({hit['kind']})"):
            if len(snippets) >= limit:
                return snippets, citations, scanned

    for item in ranked:
        chunk = item["chunk"]
        suffix = Path(chunk["file"]).suffix.lower()
        file_limit = 1 if suffix in {".md", ".mdx"} else _MAX_CHUNKS_PER_FILE
        if per_file[chunk["file"]] >= file_limit:
            continue
        line = _locate_line(chunk, item["matched"])
        _add(chunk, line, "matched " + ", ".join(item["matched"][:4]))
        if len(snippets) >= limit:
            break
    return snippets, citations, scanned


def _fallback_review(
    intel: dict, snippets: list[dict], citations: list[dict], llm_error: str | None
) -> str:
    routes = intel.get("routes") or []
    models = intel.get("models") or []
    answer = ["Evidence-based review (no LLM configured or LLM unavailable)."]
    languages = ", ".join(intel.get("languages") or []) or "unknown"
    answer.append(f"Project files analyzed: {intel.get('files', 0)}. Languages: {languages}.")
    if citations:
        answer.append("Retrieved evidence (file:line):")
        for cit in citations[:6]:
            answer.append(f"- {cit['file']}:{cit['line']} — {cit.get('reason', 'keyword match')}")
    else:
        answer.append(
            "No source chunks matched this question; ask about a concrete file, symbol, "
            "route, or model name from the imported repository."
        )
    if routes:
        answer.append(
            "Routes detected: "
            + ", ".join(
                f"{r.get('method', 'ANY')} {r.get('path')} ({r.get('file')})" for r in routes[:8]
            )
        )
    if models:
        answer.append(
            "Model candidates: "
            + ", ".join(f"{m.get('name')} ({m.get('file')})" for m in models[:8])
        )
    answer.append("Limitations: " + " ".join(intel.get("limitations") or []))
    if llm_error:
        answer.append(f"Model call note: {llm_error}")
    return "\n".join(answer)


async def ai_review(
    session: AsyncSession | None,
    *,
    tenant_id: UUID,
    project_id: UUID,
    question: str,
    provider_mode: str = "auto",
) -> dict:
    project = (
        await get_project(session, tenant_id=tenant_id, project_id=project_id)
        if session is not None
        else None
    )
    intel = (
        await project_intelligence(session, tenant_id=tenant_id, project_id=project_id)
        if session is not None
        else {"status": "no_db"}
    )
    record = (
        await latest_import(session, tenant_id=tenant_id, project_id=project_id)
        if session is not None
        else None
    )

    root = import_dir(tenant_id, record.id) if record is not None else None
    symbol_hits = _symbol_hits(intel, question)
    snippets, citations, chunks_scanned = _retrieve(root, question, symbol_hits=symbol_hits)

    context = {
        "project": {"id": str(project_id), "name": getattr(project, "name", None)},
        "question": question,
        "intelligence_summary": {
            "languages": intel.get("languages", []),
            "frameworks": intel.get("frameworks", []),
            "routes": (intel.get("routes") or [])[:20],
            "models": (intel.get("models") or [])[:20],
            "entrypoints": (intel.get("entrypoints") or [])[:20],
            "limitations": intel.get("limitations", []),
        },
        "snippets": [
            {
                "file": s["file"],
                "lines": f"{s['start_line']}-{s['end_line']}",
                "excerpt": s["excerpt"],
            }
            for s in snippets
        ],
        "citation_targets": [
            {"file": c["file"], "line": c["line"], "reason": c["reason"]} for c in citations
        ],
    }
    prompt = (
        "You are RepoRx, an evidence-first code review assistant. "
        "Use ONLY the provided context/snippets. If evidence is missing, say so. "
        "Cite concrete evidence as path:line for every claim; never invent a file, line, "
        "or runtime behaviour. Return: 1) findings/risks, 2) affected files/lines, "
        "3) recommended fixes, 4) tests to run.\n\n"
        f"QUESTION:\n{question}\n\nCONTEXT JSON:\n{json_dumps(context)[:18000]}"
    )

    result = None
    llm_error = None
    try:
        # provider_mode is accepted for API shape; router uses configured LLM_MODE/keys.
        # template mode forces deterministic fallback.
        if provider_mode == "template":
            raise RuntimeError("template mode requested")
        result = await complete(session, tenant_id=tenant_id, prompt=prompt)
    except Exception as e:
        llm_error = str(e)[:300]

    retrieval = {
        "mode": "lexical-bm25",
        "chunks_scanned": chunks_scanned,
        "chunks_used": len(snippets),
        "files_used": sorted({s["file"] for s in snippets}),
    }

    if result is None:
        return {
            "project_id": str(project_id),
            "answer": _fallback_review(intel, snippets, citations, llm_error),
            "simulated": True,
            "provider": "template",
            "model": None,
            "context_files": [s["file"] for s in snippets],
            "citations": citations,
            "retrieval": retrieval,
            "limitations": intel.get("limitations", []),
            "llm_error": llm_error,
        }

    return {
        "project_id": str(project_id),
        "answer": result.text,
        "simulated": bool(result.simulated),
        "provider": result.provider,
        "model": result.model,
        "context_files": [s["file"] for s in snippets],
        "citations": citations,
        "retrieval": retrieval,
        "limitations": intel.get("limitations", []),
        "llm_error": llm_error,
    }


def json_dumps(obj) -> str:
    import json

    return json.dumps(obj, ensure_ascii=False, default=str)
