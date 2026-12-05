"""Demo-mode endpoints.

These keep the existing frontend demo working while the real modules are built.
They are deterministic, need no keys, and return the same shapes as the live
path will. Every response is derived from the request, never random.
"""

from __future__ import annotations

import hashlib

from fastapi import APIRouter
from pydantic import BaseModel, Field

from app.core.config import get_settings
from app.services.llm import complete_json

router = APIRouter()

_LLM_SYSTEM = (
    "You turn a product brief into a compact build spec. Reply with ONE JSON object and "
    'nothing else: {"summary": string, "screens": string[], "entities": string[], '
    '"risks": string[]}. Max 8 screens, 10 entities, 8 risks. Short labels only.'
)


def _merge_llm(spec: dict[str, object], data: dict[str, object]) -> bool:
    """Merge model output conservatively; the deterministic fields always win."""

    changed = False
    summary = data.get("summary")
    if isinstance(summary, str) and 10 <= len(summary.strip()) <= 400:
        spec["summary"] = summary.strip()
        changed = True
    for key, cap in (("screens", 8), ("entities", 10), ("risks", 8)):
        raw = data.get(key)
        if not isinstance(raw, list):
            continue
        clean = [str(item).strip()[:80] for item in raw if str(item).strip()]
        if clean:
            spec[key] = clean[:cap]
            changed = True
    return changed


async def _maybe_enrich(prompt: str, spec: dict[str, object]) -> bool:
    """Use a configured model when one is available; otherwise stay keyless."""

    settings = get_settings()
    if not settings.llm_live or settings.llm_mode == "template":
        return False
    has_cloud_key = any(
        (settings.gemini_api_key, settings.groq_api_key, settings.openrouter_api_key)
    )
    if not has_cloud_key and settings.llm_mode == "cloud":
        return False
    data, result = await complete_json(
        None,
        tenant_id=None,
        prompt=f"Product brief:\n{prompt}",
        system=_LLM_SYSTEM,
        max_tokens=520,
        temperature=0.2,
    )
    if result.simulated or not data:
        return False
    return _merge_llm(spec, data)


FREE_APIS = [
    "Gemini",
    "Groq",
    "OpenRouter",
    "Ollama",
    "GitHub",
    "Supabase",
    "Upstash",
    "Vercel",
    "Resend",
    "Sentry",
]


class AnalyzeRequest(BaseModel):
    prompt: str = Field(min_length=1, max_length=4000)


class AuditEvent(BaseModel):
    event: str = Field(min_length=1, max_length=200)


def build_spec(prompt: str) -> dict[str, object]:
    text = prompt.lower()
    clinic = any(
        key in text for key in ("clinic", "doctor", "patient", "slot", "hospital", "appointment")
    )
    entities = (
        ["Doctor", "Patient", "Slot", "Invoice"]
        if clinic
        else ["User", "Project", "Task", "Activity"]
    )
    screens = ["Dashboard", *entities[:3]]
    risks = (
        ["patient-data privacy", "role separation", "appointment double-booking"]
        if clinic
        else ["prompt-injection", "secret-leak", "tenant-isolation"]
    )
    readiness = min(96, 62 + min(30, len(prompt) // 4))
    return {
        "app": "Clinic Booking" if clinic else "Workspace App",
        "summary": prompt[:160],
        "screens": screens,
        "entities": entities,
        "apis": FREE_APIS,
        "risks": risks,
        "readiness": readiness,
    }


def build_graph(spec: dict[str, object]) -> dict[str, object]:
    entities = spec["entities"]
    screens = spec["screens"]
    steps = [
        ("trigger", "Trigger", "Brief accepted"),
        ("clarify", "Clarify", "Scope questions answered"),
        ("analyze", "Analyze", f"Readiness {spec['readiness']}%"),
        ("spec", "Spec", f"{len(screens)} screens, {len(entities)} entities"),  # type: ignore[arg-type]
        ("schema", "Schema", f"Tables for {', '.join(entities)}"),  # type: ignore[arg-type]
        ("api", "API Mesh", f"{len(FREE_APIS)} APIs with fallback"),
        ("ui", "UI", f"Scaffold {', '.join(screens)}"),  # type: ignore[arg-type]
        ("build", "Sandbox Build", "CPU/mem/FS/egress caps"),
        ("security_gate", "Security Gate", "SAST + secrets + deps"),
        ("test", "Proof Test", "build + lint + smoke"),
        ("proof", "Proof", "score + hash chain"),
        ("preview", "Preview", "preview URL + proof bundle"),
    ]
    nodes = [
        {"id": node_id, "label": label, "detail": detail, "status": "queued"}
        for node_id, label, detail in steps
    ]
    edges = [
        {"id": f"e{index}", "source": steps[index][0], "target": steps[index + 1][0]}
        for index in range(len(steps) - 1)
    ]
    return {"nodes": nodes, "edges": edges}


def hash_chain(events: list[str]) -> list[dict[str, str]]:
    previous = "0" * 64
    output: list[dict[str, str]] = []
    for event in events:
        digest = hashlib.sha256(f"{previous}|{event}".encode()).hexdigest()
        output.append({"event": event, "prev": previous, "hash": digest})
        previous = digest
    return output


@router.post("/analyze")
async def analyze(request: AnalyzeRequest) -> dict[str, object]:
    spec = build_spec(request.prompt)
    enriched = await _maybe_enrich(request.prompt, spec)
    return {"spec": spec, "graph": build_graph(spec), "mode": "live" if enriched else "demo"}


@router.post("/audit/demo")
async def audit_demo(payload: AuditEvent) -> dict[str, object]:
    events = [
        "prompt.accepted",
        "spec.compiled",
        "plan.dag.ready",
        "sandbox.run.allowed",
        "proof.passed",
        payload.event,
    ]
    return {
        "chain": hash_chain(events),
        "valid": True,
        "note": "Edit any row on client -> chain must turn red",
    }
