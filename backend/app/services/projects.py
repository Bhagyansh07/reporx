"""Projects service (tenant-scoped)."""

from __future__ import annotations

from datetime import date
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import ApiError
from app.models.work import Project, ProjectImport


async def list_projects(session: AsyncSession, *, tenant_id: UUID) -> list[Project]:
    result = await session.execute(
        select(Project)
        .where(Project.tenant_id == tenant_id)
        .order_by(Project.created_at.desc(), Project.name.asc())
    )
    return list(result.scalars().all())


async def get_project(session: AsyncSession, *, tenant_id: UUID, project_id: UUID) -> Project:
    project = await session.scalar(
        select(Project).where(Project.id == project_id, Project.tenant_id == tenant_id)
    )
    if project is None:
        raise ApiError("NOT_FOUND", "Project not found.", 404)
    return project


async def create_project(
    session: AsyncSession,
    *,
    tenant_id: UUID,
    created_by: UUID,
    name: str,
    template: str | None = None,
    stack: dict[str, object] | None = None,
    deadline: date | None = None,
    team_size: int | None = None,
) -> Project:
    name = name.strip()
    if not name:
        raise ApiError("VALIDATION", "Project name is required.", 422)
    if len(name) > 120:
        raise ApiError("VALIDATION", "Project name must be 120 characters or fewer.", 422)
    if team_size is not None and (team_size < 1 or team_size > 100):
        raise ApiError("VALIDATION", "team_size must be between 1 and 100.", 422)

    project = Project(
        tenant_id=tenant_id,
        created_by=created_by,
        name=name,
        template=template,
        stack=stack or {},
        deadline=deadline,
        team_size=team_size,
    )
    session.add(project)
    await session.flush()
    return project


async def update_project(
    session: AsyncSession,
    *,
    tenant_id: UUID,
    project_id: UUID,
    changes: dict[str, object],
) -> Project:
    project = await get_project(session, tenant_id=tenant_id, project_id=project_id)

    if "name" in changes:
        name = str(changes["name"]).strip()
        if not name:
            raise ApiError("VALIDATION", "Project name cannot be empty.", 422)
        if len(name) > 120:
            raise ApiError("VALIDATION", "Project name must be 120 characters or fewer.", 422)
        project.name = name
    if "template" in changes:
        template = changes["template"]
        project.template = None if template is None else str(template)
    if "stack" in changes:
        stack = changes["stack"]
        project.stack = {} if stack is None else dict(stack)  # type: ignore[arg-type]
    if "deadline" in changes:
        project.deadline = changes["deadline"]  # type: ignore[assignment]
    if "team_size" in changes:
        team_size = changes["team_size"]
        if team_size is not None:
            size = int(team_size)  # type: ignore[arg-type]
            if size < 1 or size > 100:
                raise ApiError("VALIDATION", "team_size must be between 1 and 100.", 422)
            project.team_size = size
        else:
            project.team_size = None

    await session.flush()
    return project


async def delete_project(session: AsyncSession, *, tenant_id: UUID, project_id: UUID) -> None:
    project = await get_project(session, tenant_id=tenant_id, project_id=project_id)
    import_ids_result = await session.execute(
        select(ProjectImport.id).where(
            ProjectImport.project_id == project_id,
            ProjectImport.tenant_id == tenant_id,
        )
    )
    import_ids = list(import_ids_result.scalars().all())
    await session.delete(project)
    await session.flush()
    if import_ids:
        from app.services.imports import remove_import_files

        for import_id in import_ids:
            remove_import_files(tenant_id, import_id)
