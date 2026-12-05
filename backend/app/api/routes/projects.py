"""Project CRUD endpoints (tenant-scoped)."""

from __future__ import annotations

from uuid import UUID

from fastapi import APIRouter

from app.api.deps import DbSession, EditorPrincipal, OwnerPrincipal, ViewerPrincipal
from app.core.errors import ApiError
from app.schemas.projects import DeleteOut, ProjectCreateIn, ProjectOut, ProjectPatchIn
from app.services.projects import (
    create_project,
    delete_project,
    get_project,
    list_projects,
    update_project,
)

router = APIRouter()

_NO_DB = "Projects require a configured database."


def _require_db(session) -> None:
    if session is None:
        raise ApiError("SERVICE_UNAVAILABLE", _NO_DB, 503)


@router.get("/projects", response_model=list[ProjectOut])
async def get_projects(
    session: DbSession,
    principal: ViewerPrincipal,
) -> list[ProjectOut]:
    _require_db(session)
    projects = await list_projects(session, tenant_id=principal.tenant_id)
    return [ProjectOut.model_validate(project) for project in projects]


@router.post("/projects", response_model=ProjectOut, status_code=201)
async def post_project(
    payload: ProjectCreateIn,
    session: DbSession,
    principal: EditorPrincipal,
) -> ProjectOut:
    _require_db(session)
    project = await create_project(
        session,
        tenant_id=principal.tenant_id,
        created_by=principal.user_id,
        name=payload.name,
        template=payload.template,
        stack=payload.stack,
        deadline=payload.deadline,
        team_size=payload.team_size,
    )
    return ProjectOut.model_validate(project)


@router.get("/projects/{project_id}", response_model=ProjectOut)
async def get_project_by_id(
    project_id: UUID,
    session: DbSession,
    principal: ViewerPrincipal,
) -> ProjectOut:
    _require_db(session)
    project = await get_project(session, tenant_id=principal.tenant_id, project_id=project_id)
    return ProjectOut.model_validate(project)


@router.patch("/projects/{project_id}", response_model=ProjectOut)
async def patch_project(
    project_id: UUID,
    payload: ProjectPatchIn,
    session: DbSession,
    principal: EditorPrincipal,
) -> ProjectOut:
    _require_db(session)
    project = await update_project(
        session,
        tenant_id=principal.tenant_id,
        project_id=project_id,
        changes=payload.model_dump(exclude_unset=True),
    )
    return ProjectOut.model_validate(project)


@router.delete("/projects/{project_id}", response_model=DeleteOut)
async def remove_project(
    project_id: UUID,
    session: DbSession,
    principal: OwnerPrincipal,
) -> DeleteOut:
    _require_db(session)
    await delete_project(session, tenant_id=principal.tenant_id, project_id=project_id)
    return DeleteOut(deleted=True)
