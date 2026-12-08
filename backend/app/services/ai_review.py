"""AI review grounded in imported repo context (honest).

Uses deterministic indexed context (file tree/routes/models/symbols) and the
configured LLM router. If no LLM is configured, returns a template-based review
marked simulated=true.
"""

from __future__ import annotations

from uuid import UUID

from sqlalchemy.ext.asyncio import AsyncSession

from app.services.imports import import_dir, latest_import
from app.services.intelligence import project_intelligence
from app.services.llm import complete
from app.services.projects import get_project


def _pick_context_files(intel: dict, question: str, limit: int = 6) -> list[str]:
    q = (question or "").lower()
    candidates = []
    for r in intel.get("routes") or []:
        f = r.get("file")
        if f:
            candidates.append(f)
    for m in intel.get("models") or []:
        f = m.get("file")
        if f:
            candidates.append(f)
    for e in intel.get("entrypoints") or []:
        f = e.get("file")
        if f:
            candidates.append(f)
    # keyword match
    scored = []
    for p in candidates:
        lp = p.lower()
        score = 0
        for tok in [t for t in re_split(q) if len(t) > 3]:
            if tok in lp:
                score += 2
        if score == 0:
            score = 1
        scored.append((score, p))
    scored.sort(key=lambda x: (-x[0], x[1]))
    out = []
    seen = set()
    for _, p in scored:
        if p in seen:
            continue
        seen.add(p)
        out.append(p)
        if len(out) >= limit:
            break
    return out


def re_split(s: str) -> list[str]:
    import re

    return [t for t in re.split(r"[^a-zA-Z0-9_]+", s.lower()) if t]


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

    snippets = []
    if record is not None:
        root = import_dir(tenant_id, record.id)
        for rel in _pick_context_files(intel, question):
            target = root.joinpath(*rel.replace("\\", "/").split("/"))
            try:
                if target.exists() and target.is_file() and target.stat().st_size <= 120_000:
                    text = target.read_text(encoding="utf-8", errors="ignore")
                    snippets.append({"file": rel, "excerpt": text[:4000]})
            except Exception:  # noqa: S112
                # Best-effort snippet extraction.
                continue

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
        "snippets": snippets,
    }
    prompt = (
        "You are RepoRx, an evidence-first code review assistant. "
        "Use ONLY the provided context/snippets. If evidence is missing, say so. "
        "Return: 1) findings/risks, 2) affected files/lines when known, 3) recommended fixes, 4) tests to run. "
        "Do not invent runtime behavior.\n\n"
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

    if result is None:
        # deterministic fallback
        routes = intel.get("routes") or []
        models = intel.get("models") or []
        answer = []
        answer.append("Evidence-based review (no LLM configured or LLM unavailable).")
        answer.append(
            f"Project files analyzed: {intel.get('files', 0)}. Languages: {', '.join(intel.get('languages') or []) or 'unknown'}."
        )
        if routes:
            answer.append(
                "Routes detected: "
                + ", ".join(
                    [
                        f"{r.get('method', 'ANY')} {r.get('path')} ({r.get('file')})"
                        for r in routes[:8]
                    ]
                )
            )
        if models:
            answer.append(
                "Model candidates: "
                + ", ".join([f"{m.get('name')} ({m.get('file')})" for m in models[:8]])
            )
        if snippets:
            answer.append("Context files used: " + ", ".join([s["file"] for s in snippets]))
        else:
            answer.append(
                "No code snippets were selected; import the repo and ask a more specific question."
            )
        answer.append("Limitations: " + " ".join(intel.get("limitations") or []))
        return {
            "project_id": str(project_id),
            "answer": "\n".join(answer),
            "simulated": True,
            "provider": "template",
            "model": None,
            "context_files": [s["file"] for s in snippets],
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
        "limitations": intel.get("limitations", []),
        "llm_error": llm_error,
    }


def json_dumps(obj) -> str:
    import json

    return json.dumps(obj, ensure_ascii=False, default=str)
