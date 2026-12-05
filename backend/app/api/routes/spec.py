"""Spec system endpoints: clarify, generate, patch, constitution, export, checks."""

from __future__ import annotations

from uuid import UUID

from fastapi import APIRouter

from app.api.deps import DbSession, EditorPrincipal, ViewerPrincipal
from app.core.config import get_settings
from app.core.errors import ApiError
from app.schemas.spec import (
    CheckOut,
    ChecksOut,
    ClarifyIn,
    ClarifyOut,
    ConstitutionIn,
    ConstitutionOut,
    ConstitutionRuleOut,
    ExportIn,
    ExportOut,
    GenerateIn,
    QuestionOut,
    SpecBundleOut,
    SpecPatchIn,
)
from app.services.spec import (
    build_spec,
    clarify,
    count_project_imports,
    demo_project_id,
    export_spec,
    generate_spec,
    get_constitution,
    get_spec,
    patch_spec,
    readiness_checks,
    replace_constitution,
)

router = APIRouter()

_NO_DB = "The spec system requires a configured database for this action."


def _require_db(session) -> None:
    if session is None:
        raise ApiError("SERVICE_UNAVAILABLE", _NO_DB, 503)


def _bundle_out(record, *, simulated: bool = False) -> SpecBundleOut:
    return SpecBundleOut(
        project_id=record.project_id,
        requirements_md=record.requirements_md,
        design_md=record.design_md,
        tasks_md=record.tasks_md,
        entities=list(record.entities or []),
        screens=list(record.screens or []),
        api_map=list(record.api_map or []),
        risks=list(record.risks or []),
        open_questions=list(record.open_questions or []),
        readiness=record.readiness,
        version=record.version,
        simulated=simulated,
    )


@router.post("/spec/clarify", response_model=ClarifyOut)
async def clarify_spec(payload: ClarifyIn) -> ClarifyOut:
    # Pure and keyless: works in demo mode without a database.
    questions = clarify(payload.brief, payload.template)
    return ClarifyOut(questions=[QuestionOut.model_validate(item) for item in questions])


@router.post("/spec/generate", response_model=SpecBundleOut)
async def generate_spec_bundle(
    payload: GenerateIn,
    session: DbSession,
    principal: EditorPrincipal,
) -> SpecBundleOut:
    constraints = (
        "\n".join(payload.constraints)
        if isinstance(payload.constraints, list)
        else payload.constraints
    )
    if session is None:
        if not get_settings().demo_mode:
            raise ApiError("SERVICE_UNAVAILABLE", _NO_DB, 503)
        project_id = payload.project_id or demo_project_id(payload.brief, payload.template)
        data = build_spec(
            brief=payload.brief,
            answers=payload.answers,
            template=payload.template,
            constraints=constraints,
            project_id=project_id,
        )
        return SpecBundleOut.model_validate({**data, "simulated": True})

    record = await generate_spec(
        session,
        tenant_id=principal.tenant_id,
        created_by=principal.user_id,
        brief=payload.brief,
        answers=payload.answers,
        template=payload.template,
        constraints=constraints,
        project_id=payload.project_id,
    )
    return _bundle_out(record)


@router.get("/spec/{project_id}", response_model=SpecBundleOut)
async def get_spec_bundle(
    project_id: UUID,
    session: DbSession,
    principal: ViewerPrincipal,
) -> SpecBundleOut:
    _require_db(session)
    record = await get_spec(session, tenant_id=principal.tenant_id, project_id=project_id)
    return _bundle_out(record)


@router.patch("/spec/{project_id}", response_model=SpecBundleOut)
async def patch_spec_bundle(
    project_id: UUID,
    payload: SpecPatchIn,
    session: DbSession,
    principal: EditorPrincipal,
) -> SpecBundleOut:
    _require_db(session)
    changes = payload.model_dump(exclude_unset=True)
    if not changes:
        record = await get_spec(session, tenant_id=principal.tenant_id, project_id=project_id)
        return _bundle_out(record)
    record = await patch_spec(
        session,
        tenant_id=principal.tenant_id,
        project_id=project_id,
        changes=changes,
    )
    return _bundle_out(record)


@router.post("/spec/{project_id}/constitution", response_model=ConstitutionOut)
async def save_constitution(
    project_id: UUID,
    payload: ConstitutionIn,
    session: DbSession,
    principal: EditorPrincipal,
) -> ConstitutionOut:
    _require_db(session)
    rules = await replace_constitution(
        session,
        tenant_id=principal.tenant_id,
        project_id=project_id,
        rules=payload.rules,
    )
    return ConstitutionOut(
        project_id=project_id,
        rules=[ConstitutionRuleOut.model_validate(rule) for rule in rules],
    )


@router.get("/spec/{project_id}/constitution", response_model=ConstitutionOut)
async def read_constitution(
    project_id: UUID,
    session: DbSession,
    principal: ViewerPrincipal,
) -> ConstitutionOut:
    _require_db(session)
    rules = await get_constitution(session, tenant_id=principal.tenant_id, project_id=project_id)
    return ConstitutionOut(
        project_id=project_id,
        rules=[ConstitutionRuleOut.model_validate(rule) for rule in rules],
    )


@router.post("/spec/{project_id}/export", response_model=ExportOut)
async def export_spec_bundle(
    project_id: UUID,
    payload: ExportIn,
    session: DbSession,
    principal: ViewerPrincipal,
) -> ExportOut:
    _require_db(session)
    record = await get_spec(session, tenant_id=principal.tenant_id, project_id=project_id)
    rules = await get_constitution(session, tenant_id=principal.tenant_id, project_id=project_id)
    filename, content = export_spec(spec=record, rules=rules, fmt=payload.format)
    return ExportOut(filename=filename, content=content)


@router.get("/spec/{project_id}/checks", response_model=ChecksOut)
async def spec_checks(
    project_id: UUID,
    session: DbSession,
    principal: ViewerPrincipal,
) -> ChecksOut:
    _require_db(session)
    record = await get_spec(session, tenant_id=principal.tenant_id, project_id=project_id)
    rules = await get_constitution(session, tenant_id=principal.tenant_id, project_id=project_id)
    import_count = await count_project_imports(
        session, tenant_id=principal.tenant_id, project_id=project_id
    )
    checks = readiness_checks(spec=record, rules=rules, import_count=import_count)
    return ChecksOut(
        project_id=project_id,
        readiness=record.readiness,
        checks=[CheckOut.model_validate(item) for item in checks],
    )
