"""Demo-mode endpoints.

These keep the existing frontend demo working while the real modules are built.
They are deterministic, need no keys, and return the same shapes as the live
path will. Every response is derived from the request, never random.
"""

from __future__ import annotations

import hashlib

from fastapi import APIRouter
from pydantic import BaseModel, Field

router = APIRouter()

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
    return {"spec": spec, "graph": build_graph(spec), "mode": "demo"}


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
