"""Project CRUD endpoints (tenant-scoped)."""

from __future__ import annotations

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Query
from pydantic import BaseModel, Field

from app.api.deps import DbSession, EditorPrincipal, OwnerPrincipal, ViewerPrincipal
from app.core.errors import ApiError
from app.schemas.projects import DeleteOut, ProjectCreateIn, ProjectOut, ProjectPatchIn
from app.services.ai_review import ai_review
from app.services.intelligence import project_intelligence
from app.services.projects import (
    create_project,
    delete_project,
    get_project,
    list_projects,
    update_project,
)
from app.services.sbom import build_sbom

router = APIRouter()


class AIReviewIn(BaseModel):
    question: str = Field(min_length=3, max_length=4000)
    provider_mode: str = Field(default="auto")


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


@router.get("/projects/{project_id}/sbom")
async def project_sbom(
    project_id: UUID,
    session: DbSession,
    principal: ViewerPrincipal,
):
    _require_db(session)
    await get_project(session, tenant_id=principal.tenant_id, project_id=project_id)
    return await build_sbom(session, tenant_id=principal.tenant_id, project_id=project_id)


@router.get("/projects/{project_id}/intelligence")
async def project_intel(
    project_id: UUID,
    session: DbSession,
    principal: ViewerPrincipal,
    node_kind: Annotated[list[str] | None, Query()] = None,
    edge_kind: Annotated[list[str] | None, Query()] = None,
    min_confidence: str | None = None,
    max_nodes: Annotated[int | None, Query(ge=1, le=5000)] = None,
    max_edges: Annotated[int | None, Query(ge=1, le=12000)] = None,
):
    """Return intelligence graph. Optional filters return a view; full graph is the default."""
    _require_db(session)
    await get_project(session, tenant_id=principal.tenant_id, project_id=project_id)
    return await project_intelligence(
        session,
        tenant_id=principal.tenant_id,
        project_id=project_id,
        node_kinds=set(node_kind) if node_kind else None,
        edge_kinds=set(edge_kind) if edge_kind else None,
        min_confidence=min_confidence,
        max_nodes=max_nodes,
        max_edges=max_edges,
    )


@router.post("/projects/{project_id}/ai-review")
async def project_ai_review(
    project_id: UUID,
    payload: AIReviewIn,
    session: DbSession,
    principal: ViewerPrincipal,
):
    _require_db(session)
    await get_project(session, tenant_id=principal.tenant_id, project_id=project_id)
    return await ai_review(
        session,
        tenant_id=principal.tenant_id,
        project_id=project_id,
        question=payload.question,
        provider_mode=payload.provider_mode,
    )
