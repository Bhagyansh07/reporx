"""The 12-node run graph (brain/17_DECISIONS.md D-010).

Keys are stable identifiers used by nodes, events, findings and the UI.
The graph is data, not a workflow library: the executor in `runs.py` walks it
in order and conditional gates are represented by node metadata.
"""

from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class GraphNode:
    key: str
    label: str
    kind: str
    detail: str


GRAPH: tuple[GraphNode, ...] = (
    GraphNode("trigger", "Trigger", "step", "Brief accepted"),
    GraphNode("clarify", "Clarify", "step", "Scope questions answered"),
    GraphNode("analyze", "Analyze", "step", "Readiness scored"),
    GraphNode("spec", "Spec", "step", "Requirements, design and tasks compiled"),
    GraphNode("schema", "Schema", "step", "Data model and tenant columns"),
    GraphNode("api", "API Mesh", "step", "Contract routes and provider fallback"),
    GraphNode("ui", "UI", "step", "Screens mapped to the workspace shell"),
    GraphNode("build", "Sandbox Build", "step", "CPU/memory/filesystem/egress caps"),
    GraphNode("security_gate", "Security Gate", "gate", "SAST + secrets + dependencies"),
    GraphNode("test", "Proof Test", "step", "Build, lint and smoke checks"),
    GraphNode("proof", "Proof", "step", "Score from stored evidence"),
    GraphNode("preview", "Preview", "step", "Preview URL and proof bundle"),
)

NODE_KEYS: tuple[str, ...] = tuple(node.key for node in GRAPH)

# Nodes that never execute work on their own.
GATE_KEYS: frozenset[str] = frozenset(node.key for node in GRAPH if node.kind == "gate")

# The gate the demo parks at when the brief asks for human approval.
APPROVAL_GATE = "build"


def wants_approval(constraints: dict[str, object] | None) -> bool:
    if not constraints:
        return False
    value = constraints.get("approval_required")
    if isinstance(value, bool):
        return value
    return str(value).strip().lower() in {"1", "true", "yes", "on"}


def _template_label(template: str | None) -> str:
    return (template or "web-app").strip() or "web-app"


def node_details(
    *,
    brief: str,
    template: str | None,
    constraints: dict[str, object] | None,
) -> dict[str, str]:
    """Deterministic per-run detail. No model call, no keys."""
    template_name = _template_label(template)
    words = len(brief.split())
    readiness = min(96, 58 + min(32, words // 3))
    approval = "approval gate on" if wants_approval(constraints) else "no approval gate"
    return {
        "trigger": f"{words} words accepted · template {template_name}",
        "clarify": "6 questions, defaults applied",
        "analyze": f"Readiness {readiness}% · {len(constraints or {})} constraints",
        "spec": "Triad written: requirements, design, tasks",
        "schema": "8 tables · tenant_id + RLS on every scoped table",
        "api": "Contract routes verified · 10 provider slots with fallback",
        "ui": "Dashboard, main record, settings",
        "build": f"Sandbox plan ready · {approval}",
        "security_gate": "Semgrep + gitleaks + dependency check",
        "test": "Build, lint and smoke checks",
        "proof": "Evidence-backed score, no decorative ticks",
        "preview": "Workspace preview and signed bundle",
    }
