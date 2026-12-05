"""Seed the three demo projects (brain/14_PRODUCTION_CHECKLIST.md §3).

Run from `backend/` with `DATABASE_URL` set:

    python -m scripts.seed

Idempotent: the tenant, owner and projects are found by deterministic ids/names,
so running it twice does not duplicate rows. It never prints a secret.
"""

from __future__ import annotations

import asyncio
import sys
import uuid
from datetime import date

from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.db.session import get_session_factory, reset_database_state
from app.models.tenancy import Membership, Profile, Tenant
from app.models.work import Project, SpecDocument

DEMO_TENANT_ID = uuid.uuid5(uuid.NAMESPACE_URL, "reporx-demo-tenant:seed")
DEMO_OWNER_ID = uuid.uuid5(uuid.NAMESPACE_URL, "reporx-demo-owner:seed")
DEMO_OWNER_EMAIL = "demo@reporx.local"

DEMO_PROJECTS: tuple[dict[str, object], ...] = (
    {
        "name": "Clinic Booking",
        "template": "saas",
        "stack": {"frontend": "next", "db": "postgres", "auth": "supabase"},
        "deadline": date(2026, 1, 15),
        "team_size": 3,
        "spec": {
            "requirements_md": (
                "# Clinic Booking\n\nDoctors publish slots; patients book, reschedule "
                "and receive invoices. Role separation is mandatory.\n"
            ),
            "design_md": "# Design\n\nDashboard, Doctor roster, Slot calendar, Patient record.\n",
            "tasks_md": "- [ ] Schema\n- [ ] Booking flow\n- [ ] Invoice\n",
            "entities": ["Doctor", "Patient", "Slot", "Invoice"],
            "screens": ["Dashboard", "Doctor", "Patient", "Slot"],
            "api_map": ["auth", "bookings", "invoices"],
            "risks": ["patient-data privacy", "double-booking"],
            "open_questions": ["Cancellation window?"],
            "readiness": 88,
        },
    },
    {
        "name": "Inventory Copilot",
        "template": "internal",
        "stack": {"frontend": "next", "db": "postgres"},
        "deadline": date(2026, 2, 1),
        "team_size": 2,
        "spec": {
            "requirements_md": (
                "# Inventory Copilot\n\nReconcile stock counts, flag shrinkage and "
                "suggest reorders from CSV imports.\n"
            ),
            "design_md": "# Design\n\nStock table, Reorder queue, Import dialog.\n",
            "tasks_md": "- [ ] CSV parser\n- [ ] Reorder rules\n- [ ] Audit log\n",
            "entities": ["Item", "StockCount", "Reorder"],
            "screens": ["Stock", "Reorders", "Import"],
            "api_map": ["imports", "reorders"],
            "risks": ["malicious CSV", "tenant-isolation"],
            "open_questions": ["Which supplier feed first?"],
            "readiness": 74,
        },
    },
    {
        "name": "Team Workspace",
        "template": "saas",
        "stack": {"frontend": "next", "db": "postgres", "auth": "supabase"},
        "deadline": date(2026, 3, 10),
        "team_size": 5,
        "spec": {
            "requirements_md": (
                "# Team Workspace\n\nProjects, tasks and activity. Members share a "
                "tenant; every write is role checked.\n"
            ),
            "design_md": "# Design\n\nInbox, Project board, Member settings.\n",
            "tasks_md": "- [ ] Membership\n- [ ] Tasks\n- [ ] Activity feed\n",
            "entities": ["User", "Project", "Task", "Activity"],
            "screens": ["Inbox", "Project", "Members"],
            "api_map": ["tenants", "projects", "tasks"],
            "risks": ["prompt-injection", "secret-leak"],
            "open_questions": ["Guest role in v1?"],
            "readiness": 81,
        },
    },
)


async def _set_context(session: AsyncSession, *, tenant_id: uuid.UUID, user_id: uuid.UUID) -> None:
    await session.execute(
        text("select set_config('app.tenant_id', :tenant_id, true)"),
        {"tenant_id": str(tenant_id)},
    )
    await session.execute(
        text("select set_config('app.user_id', :user_id, true)"),
        {"user_id": str(user_id)},
    )


async def _ensure_tenant(session: AsyncSession) -> Tenant:
    tenant = await session.get(Tenant, DEMO_TENANT_ID)
    if tenant is None:
        tenant = Tenant(id=DEMO_TENANT_ID, name="RepoRx Demo", plan="demo")
        session.add(tenant)
        await session.flush()
    return tenant


async def _ensure_owner(session: AsyncSession) -> Profile:
    profile = await session.get(Profile, DEMO_OWNER_ID)
    if profile is None:
        profile = Profile(
            id=DEMO_OWNER_ID,
            email=DEMO_OWNER_EMAIL,
            display_name="RepoRx Demo Owner",
        )
        session.add(profile)
        await session.flush()
    membership = await session.get(Membership, (DEMO_TENANT_ID, DEMO_OWNER_ID))
    if membership is None:
        session.add(Membership(tenant_id=DEMO_TENANT_ID, user_id=DEMO_OWNER_ID, role="owner"))
        await session.flush()
    return profile


async def seed(session: AsyncSession) -> list[str]:
    await _set_context(session, tenant_id=DEMO_TENANT_ID, user_id=DEMO_OWNER_ID)
    await _ensure_tenant(session)
    await _ensure_owner(session)

    created: list[str] = []
    for spec in DEMO_PROJECTS:
        name = str(spec["name"])
        project = await session.scalar(
            select(Project).where(
                Project.tenant_id == DEMO_TENANT_ID,
                Project.name == name,
            )
        )
        if project is None:
            project = Project(
                tenant_id=DEMO_TENANT_ID,
                name=name,
                template=str(spec["template"]),
                stack=dict(spec["stack"]),  # type: ignore[arg-type]
                deadline=spec["deadline"],  # type: ignore[arg-type]
                team_size=int(spec["team_size"]),  # type: ignore[arg-type]
                created_by=DEMO_OWNER_ID,
            )
            session.add(project)
            await session.flush()
            created.append(name)

        existing_spec = await session.scalar(
            select(SpecDocument).where(SpecDocument.project_id == project.id)
        )
        if existing_spec is None:
            payload = dict(spec["spec"])  # type: ignore[arg-type]
            session.add(
                SpecDocument(
                    tenant_id=DEMO_TENANT_ID,
                    project_id=project.id,
                    version=1,
                    **payload,
                )
            )
            await session.flush()
    return created


async def main() -> int:
    settings = get_settings()
    if not settings.database_url:
        print("DATABASE_URL is not set; seed skipped. Demo mode runs without a DB.")
        return 0

    reset_database_state()
    factory = get_session_factory()
    if factory is None:
        print("Could not create a database session factory; seed skipped.")
        return 1

    async with factory() as session:
        try:
            created = await seed(session)
            await session.commit()
        except Exception as exc:  # noqa: BLE001 - CLI boundary
            await session.rollback()
            print(f"Seed failed: {type(exc).__name__}.")
            return 1

    if created:
        print(f"Seeded {len(created)} project(s): {', '.join(created)}.")
    else:
        print("Seed already applied; nothing to do.")
    print(f"Tenant: {DEMO_TENANT_ID}  Owner: {DEMO_OWNER_EMAIL}")
    return 0


if __name__ == "__main__":
    if sys.platform.startswith("win"):
        asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())
    raise SystemExit(asyncio.run(main()))
