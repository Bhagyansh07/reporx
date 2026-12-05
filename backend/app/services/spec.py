"""Spec system: clarify, triad generation, constitution, export, checks.

Generation is deterministic and keyless. It uses the brief plus template
questions to build a real, editable spec; when provider keys are configured the
Milestone 7 router can replace `build_spec` without changing this contract.
Nothing here executes imported text as instructions.
"""

from __future__ import annotations

import re
from uuid import NAMESPACE_URL, UUID, uuid4, uuid5

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import ApiError
from app.models.work import ConstitutionRule, SpecDocument
from app.services.projects import create_project, get_project

TEMPLATES = ("web-app", "saas", "clinic", "ecommerce", "internal", "hackathon")
EXPORT_FORMATS = ("cursorrules", "agents", "skill", "claude", "prompt")

_CLINIC_WORDS = ("clinic", "doctor", "patient", "appointment", "hospital", "slot")
_SHOP_WORDS = ("shop", "store", "cart", "order", "product", "payment", "ecommerce")
_INTERNAL_WORDS = ("internal", "admin", "dashboard", "team", "workflow", "ops")


def _normalize_template(template: str | None) -> str:
    value = (template or "web-app").strip().lower()
    return value if value in TEMPLATES else "web-app"


def _app_kind(brief: str, template: str) -> str:
    text = f"{brief} {template}".lower()
    if any(word in text for word in _CLINIC_WORDS):
        return "clinic"
    if any(word in text for word in _SHOP_WORDS):
        return "ecommerce"
    if any(word in text for word in _INTERNAL_WORDS):
        return "internal"
    return "web-app"


def _project_name(brief: str) -> str:
    first = next((line for line in brief.splitlines() if line.strip()), "Untitled project")
    cleaned = re.sub(r"^[#>*\-\s]+", "", first).strip()
    return (cleaned or "Untitled project")[:80]


def clarify(brief: str, template: str | None = None) -> list[dict[str, object]]:
    """Deterministic clarification questions. No keys, no model call."""
    chosen = _normalize_template(template)
    kind = _app_kind(brief, chosen)
    questions: list[dict[str, object]] = [
        {
            "id": "users",
            "question": "Who is the first real user of this app?",
            "why": "The first user decides the default screen and permission model.",
            "options": ["Solo operator", "Small team", "Public customers", "Internal staff"],
            "default": "Small team",
        },
        {
            "id": "auth",
            "question": "How should people sign in?",
            "why": "Auth choice changes the tenancy and session design.",
            "options": ["Email magic link", "Password", "OAuth provider", "No login yet"],
            "default": "Email magic link",
        },
        {
            "id": "data",
            "question": "What is the main record this app manages?",
            "why": "The main record becomes the first table, API and screen.",
            "options": ["Appointments", "Orders", "Projects", "Content", "Tickets"],
            "default": {
                "clinic": "Appointments",
                "ecommerce": "Orders",
                "internal": "Projects",
            }.get(kind, "Projects"),
        },
        {
            "id": "roles",
            "question": "Do different people need different permissions?",
            "why": "Roles drive server-side RBAC and the tenant boundary.",
            "options": ["One role", "Owner and editor", "Owner, editor, viewer", "Custom"],
            "default": "Owner, editor, viewer",
        },
        {
            "id": "integrations",
            "question": "Which external service is needed on day one?",
            "why": "One real integration is enough; extras are scope creep.",
            "options": ["None", "Payments", "Email", "Calendar", "GitHub"],
            "default": "None",
        },
        {
            "id": "launch",
            "question": "What does done look like for the demo?",
            "why": "A concrete demo path keeps the build honest.",
            "options": ["One end-to-end flow", "Full CRUD", "Read-only preview", "Report only"],
            "default": "One end-to-end flow",
        },
    ]
    if kind == "clinic":
        questions.insert(
            3,
            {
                "id": "privacy",
                "question": "Will any real patient data be used?",
                "why": "Synthetic data only unless there is a signed data agreement.",
                "options": ["Synthetic only", "Anonymised sample", "Real data"],
                "default": "Synthetic only",
            },
        )
    return questions


def _entities_for(kind: str) -> list[dict[str, object]]:
    data = {
        "clinic": [
            ("Doctor", ["id", "name", "specialty"]),
            ("Patient", ["id", "name", "email"]),
            ("Slot", ["id", "doctor_id", "starts_at", "status"]),
            ("Appointment", ["id", "slot_id", "patient_id", "status"]),
        ],
        "ecommerce": [
            ("Product", ["id", "name", "price_cents"]),
            ("Customer", ["id", "email", "name"]),
            ("Order", ["id", "customer_id", "total_cents", "status"]),
            ("Payment", ["id", "order_id", "provider", "status"]),
        ],
        "internal": [
            ("User", ["id", "email", "role"]),
            ("Project", ["id", "name", "owner_id", "status"]),
            ("Task", ["id", "project_id", "title", "status"]),
            ("Activity", ["id", "actor_id", "task_id", "created_at"]),
        ],
        "web-app": [
            ("User", ["id", "email", "role"]),
            ("Workspace", ["id", "name", "owner_id"]),
            ("Item", ["id", "workspace_id", "title", "status"]),
            ("Event", ["id", "actor_id", "item_id", "created_at"]),
        ],
    }
    return [{"name": name, "fields": fields} for name, fields in data[kind]]


def _screens_for(entities: list[dict[str, object]]) -> list[str]:
    names = [str(entity["name"]) for entity in entities[:3]]
    return ["Dashboard", *names, "Settings"]


def _api_map_for(entities: list[dict[str, object]]) -> list[dict[str, object]]:
    routes: list[dict[str, object]] = [
        {"method": "GET", "path": "/health", "purpose": "Service and database status"},
        {"method": "GET", "path": "/tenants/current", "purpose": "Workspace context"},
    ]
    for entity in entities:
        slug = re.sub(r"(?<!^)(?=[A-Z])", "-", str(entity["name"])).lower()
        routes.append({"method": "GET", "path": f"/{slug}s", "purpose": f"List {slug}s"})
        routes.append({"method": "POST", "path": f"/{slug}s", "purpose": f"Create a {slug}"})
    return routes


def _risks_for(kind: str) -> list[dict[str, object]]:
    risks = [
        {
            "risk": "Cross-tenant read",
            "mitigation": "Postgres RLS, tenant resolved from memberships, two-tenant test.",
        },
        {
            "risk": "Secret leak",
            "mitigation": "Server-side keys only, redaction middleware, secret scan at import.",
        },
        {
            "risk": "Prompt injection from imported text",
            "mitigation": (
                "Taint scan quarantines instruction-like content; never part of system input."
            ),
        },
    ]
    if kind == "clinic":
        risks.append(
            {
                "risk": "Patient data exposure",
                "mitigation": "Synthetic data for the demo and role-separated appointment access.",
            }
        )
    return risks


def _readiness(record: dict[str, object]) -> int:
    score = 10
    if len(str(record.get("requirements_md") or "")) >= 100:
        score += 20
    if len(str(record.get("design_md") or "")) >= 100:
        score += 15
    if len(str(record.get("tasks_md") or "")) >= 100:
        score += 15
    if record.get("entities"):
        score += 10
    if record.get("screens"):
        score += 10
    if record.get("api_map"):
        score += 10
    if not record.get("open_questions"):
        score += 10
    return min(100, score)


def build_spec(
    *,
    brief: str,
    answers: dict[str, str],
    template: str | None,
    constraints: str | None,
    project_id: UUID,
) -> dict[str, object]:
    chosen = _normalize_template(template)
    kind = _app_kind(brief, chosen)
    name = _project_name(brief)
    entities = _entities_for(kind)
    screens = _screens_for(entities)
    api_map = _api_map_for(entities)
    risks = _risks_for(kind)

    answered = {key: str(value).strip() for key, value in answers.items() if str(value).strip()}
    open_questions = [
        {"id": question["id"], "question": question["question"]}
        for question in clarify(brief, chosen)
        if question["id"] not in answered
    ]

    constraint_lines = (
        constraints.strip() if constraints and constraints.strip() else "None recorded."
    )
    answer_lines = (
        "\n".join(f"- **{key}**: {value}" for key, value in sorted(answered.items()))
        or "- Not answered yet."
    )
    entity_rows = "\n".join(
        f"| {entity['name']} | {', '.join(str(field) for field in entity['fields'])} |"
        for entity in entities
    )

    requirements_md = f"""# Requirements — {name}

## Problem
{brief.strip()}

## Users and access
{answer_lines}

## Scope
- Build the smallest end-to-end flow that proves the idea.
- Template: {chosen}.
- Primary records: {", ".join(str(entity["name"]) for entity in entities)}.
- Screens: {", ".join(screens)}.

## Constraints
{constraint_lines}

## Acceptance criteria
- [ ] A new user can sign in and is placed in the correct workspace.
- [ ] The main record can be created, listed and updated by an allowed role.
- [ ] A viewer can read but cannot mutate data.
- [ ] Tenant A cannot read tenant B data.
- [ ] The demo path runs without any paid key.
"""

    design_md = f"""# Design — {name}

## Architecture
Next.js App Router for the UI, FastAPI for the API, Postgres with row-level
security, and a server-side provider router. Keys never reach the browser.

## Data model
| Entity | Fields |
|--------|--------|
{entity_rows}

## Screens
{chr(10).join(f"- {screen}" for screen in screens)}

## API map
{chr(10).join(f"- `{route['method']} {route['path']}` — {route['purpose']}" for route in api_map)}

## Security notes
- Tenant and role come from `memberships`, never from the request body.
- Every tenant table is covered by an RLS policy keyed on `app.tenant_id`.
- Imported text is untrusted: taint findings quarantine the import.
- Any high/critical finding or secret blocks proof.
"""

    tasks_md = f"""# Tasks — {name}

## Foundation
- [ ] Create the project and confirm the template ({chosen}).
- [ ] Model {entities[0]["name"]} and {entities[1]["name"]} with tenant_id.
- [ ] Add auth, principal resolution and RBAC dependencies.

## Flow
- [ ] Build the Dashboard and the main record screen.
- [ ] Add create, list and update endpoints for the main record.
- [ ] Add server-side validation with a typed error envelope.

## Proof
- [ ] Seed synthetic demo data.
- [ ] Test 401, 403, 404 and cross-tenant read.
- [ ] Run the keyless demo path and record evidence.
"""

    record: dict[str, object] = {
        "project_id": project_id,
        "version": 1,
        "requirements_md": requirements_md,
        "design_md": design_md,
        "tasks_md": tasks_md,
        "entities": entities,
        "screens": screens,
        "api_map": api_map,
        "risks": risks,
        "open_questions": open_questions,
    }
    record["readiness"] = _readiness(record)
    return record


def demo_project_id(brief: str, template: str | None) -> UUID:
    key = f"reporx-demo-spec:{_normalize_template(template)}:{brief.strip()}"
    return uuid5(NAMESPACE_URL, key)


def _bundle(record: SpecDocument) -> dict[str, object]:
    return {
        "project_id": record.project_id,
        "requirements_md": record.requirements_md,
        "design_md": record.design_md,
        "tasks_md": record.tasks_md,
        "entities": record.entities,
        "screens": record.screens,
        "api_map": record.api_map,
        "risks": record.risks,
        "open_questions": record.open_questions,
        "readiness": record.readiness,
        "version": record.version,
    }


async def _latest(
    session: AsyncSession, *, tenant_id: UUID, project_id: UUID
) -> SpecDocument | None:
    return await session.scalar(
        select(SpecDocument)
        .where(
            SpecDocument.tenant_id == tenant_id,
            SpecDocument.project_id == project_id,
        )
        .order_by(SpecDocument.version.desc())
        .limit(1)
    )


async def generate_spec(
    session: AsyncSession,
    *,
    tenant_id: UUID,
    created_by: UUID,
    brief: str,
    answers: dict[str, str],
    template: str | None,
    constraints: str | None,
    project_id: UUID | None,
) -> SpecDocument:
    if project_id is not None:
        project = await get_project(session, tenant_id=tenant_id, project_id=project_id)
    else:
        project = await create_project(
            session,
            tenant_id=tenant_id,
            created_by=created_by,
            name=_project_name(brief),
            template=_normalize_template(template),
        )

    latest = await _latest(session, tenant_id=tenant_id, project_id=project.id)
    version = latest.version + 1 if latest else 1
    payload = build_spec(
        brief=brief,
        answers=answers,
        template=template,
        constraints=constraints,
        project_id=project.id,
    )
    payload["version"] = version
    payload["id"] = uuid4()
    payload["tenant_id"] = tenant_id
    record = SpecDocument(**payload)  # type: ignore[arg-type]
    session.add(record)
    await session.flush()
    return record


async def get_spec(session: AsyncSession, *, tenant_id: UUID, project_id: UUID) -> SpecDocument:
    await get_project(session, tenant_id=tenant_id, project_id=project_id)
    record = await _latest(session, tenant_id=tenant_id, project_id=project_id)
    if record is None:
        raise ApiError("NOT_FOUND", "No spec has been generated for this project yet.", 404)
    return record


async def patch_spec(
    session: AsyncSession,
    *,
    tenant_id: UUID,
    project_id: UUID,
    changes: dict[str, object],
) -> SpecDocument:
    current = await get_spec(session, tenant_id=tenant_id, project_id=project_id)
    payload: dict[str, object] = _bundle(current)
    payload.pop("project_id", None)
    payload.pop("version", None)
    payload.update(changes)
    payload["readiness"] = _readiness(payload)
    payload["version"] = current.version + 1
    record = SpecDocument(
        id=uuid4(),
        tenant_id=tenant_id,
        project_id=project_id,
        **payload,  # type: ignore[arg-type]
    )
    session.add(record)
    await session.flush()
    return record


def _rule_category(rule: str) -> str:
    text = rule.lower()
    if any(word in text for word in ("test", "coverage", "e2e")):
        return "testing"
    if any(word in text for word in ("secret", "auth", "rls", "tenant", "security", "key")):
        return "security"
    if any(word in text for word in ("style", "format", "lint", "naming")):
        return "style"
    if any(word in text for word in ("commit", "review", "deploy", "ship")):
        return "process"
    return "general"


async def replace_constitution(
    session: AsyncSession, *, tenant_id: UUID, project_id: UUID, rules: list[str]
) -> list[ConstitutionRule]:
    await get_project(session, tenant_id=tenant_id, project_id=project_id)
    cleaned = [rule.strip() for rule in rules if rule and rule.strip()]
    if len(cleaned) > 50:
        raise ApiError("VALIDATION", "A constitution can have at most 50 rules.", 422)
    if any(len(rule) > 500 for rule in cleaned):
        raise ApiError("VALIDATION", "Each rule must be 500 characters or fewer.", 422)

    await session.execute(
        delete(ConstitutionRule).where(
            ConstitutionRule.tenant_id == tenant_id,
            ConstitutionRule.project_id == project_id,
        )
    )
    records = [
        ConstitutionRule(
            id=uuid4(),
            tenant_id=tenant_id,
            project_id=project_id,
            rule=rule,
            category=_rule_category(rule),
            active=True,
        )
        for rule in cleaned
    ]
    session.add_all(records)
    await session.flush()
    return records


async def get_constitution(
    session: AsyncSession, *, tenant_id: UUID, project_id: UUID
) -> list[ConstitutionRule]:
    await get_project(session, tenant_id=tenant_id, project_id=project_id)
    result = await session.execute(
        select(ConstitutionRule)
        .where(
            ConstitutionRule.tenant_id == tenant_id,
            ConstitutionRule.project_id == project_id,
        )
        .order_by(ConstitutionRule.rule.asc())
    )
    return list(result.scalars().all())


def export_spec(*, spec: SpecDocument, rules: list[ConstitutionRule], fmt: str) -> tuple[str, str]:
    format_name = fmt.strip().lower()
    if format_name not in EXPORT_FORMATS:
        raise ApiError("VALIDATION", f"Unsupported export format: {fmt}.", 422)
    if format_name == "cursorrules":
        filename = ".cursorrules"
    elif format_name == "agents":
        filename = "AGENTS.md"
    elif format_name == "skill":
        filename = "SKILL.md"
    elif format_name == "claude":
        filename = "CLAUDE.md"
    else:
        filename = "PROMPT.md"

    rule_text = "\n".join(f"- {rule.rule}" for rule in rules) or "- No project rules saved yet."
    risk_text = (
        "\n".join(
            f"- {risk.get('risk', '')} — {risk.get('mitigation', '')}"
            if isinstance(risk, dict)
            else f"- {risk}"
            for risk in spec.risks
        )
        or "- No risks recorded."
    )
    content = f"""# {filename}

Project spec version {spec.version}. Readiness {spec.readiness}/100.

## Project rules
{rule_text}

## Requirements
{spec.requirements_md}

## Design
{spec.design_md}

## Tasks
{spec.tasks_md}

## Risks
{risk_text}
"""
    return filename, content


def readiness_checks(
    *, spec: SpecDocument, rules: list[ConstitutionRule], import_count: int = 0
) -> list[dict[str, object]]:
    def check(
        check_id: str,
        label: str,
        ok: bool,
        detail: str,
        *,
        warn_only: bool = False,
    ) -> dict[str, object]:
        status = "pass" if ok else ("warn" if warn_only else "fail")
        return {
            "id": check_id,
            "label": label,
            "status": status,
            "detail": detail,
            "evidence": {"source": "spec_document", "version": spec.version},
        }

    return [
        check(
            "requirements",
            "Requirements document is written",
            len(spec.requirements_md) >= 100,
            f"{len(spec.requirements_md)} characters",
        ),
        check(
            "design",
            "Design document is written",
            len(spec.design_md) >= 100,
            f"{len(spec.design_md)} characters",
        ),
        check(
            "tasks",
            "Task list is written",
            len(spec.tasks_md) >= 100,
            f"{len(spec.tasks_md)} characters",
        ),
        check(
            "entities",
            "Data entities are defined",
            bool(spec.entities),
            f"{len(spec.entities)} entities",
        ),
        check(
            "screens",
            "Screens are mapped",
            bool(spec.screens),
            f"{len(spec.screens)} screens",
        ),
        check(
            "api_map",
            "API map is defined",
            bool(spec.api_map),
            f"{len(spec.api_map)} endpoints",
        ),
        check(
            "constitution",
            "Constitution has at least 3 rules",
            len(rules) >= 3,
            f"{len(rules)} rules",
            warn_only=True,
        ),
        check(
            "open_questions",
            "No open questions remain",
            not spec.open_questions,
            f"{len(spec.open_questions)} open",
            warn_only=True,
        ),
        check(
            "imports",
            "At least one source import exists",
            import_count > 0,
            f"{import_count} imports",
            warn_only=True,
        ),
    ]


async def count_project_imports(session: AsyncSession, *, tenant_id: UUID, project_id: UUID) -> int:
    from sqlalchemy import func

    from app.models.work import ProjectImport

    count = await session.scalar(
        select(func.count())
        .select_from(ProjectImport)
        .where(
            ProjectImport.tenant_id == tenant_id,
            ProjectImport.project_id == project_id,
        )
    )
    return int(count or 0)
