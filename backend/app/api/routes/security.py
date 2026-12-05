"""Security gate endpoints (brain/07_API_CONTRACT.md §1, §5.5)."""

from __future__ import annotations

from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import (
    DbSession,
    EditorPrincipal,
    OwnerPrincipal,
    ViewerPrincipal,
)
from app.core.config import get_settings
from app.core.errors import ApiError
from app.schemas.security import (
    DependencyVerdictOut,
    DepsCheckIn,
    FindingDetailOut,
    FindingOut,
    FixPromptOut,
    IsolationCheckOut,
    PolicyOut,
    PolicyPatchIn,
    PolicyUpdateOut,
    RlsTestIn,
    RlsTestOut,
    ScanIn,
    ScanOut,
)
from app.services.security import (
    DEFAULT_APPROVAL_RULES,
    DEFAULT_EGRESS_ALLOWLIST,
    DEFAULT_SCAN_POLICY,
    build_fix_prompt,
    check_dependencies,
    ensure_fix_prompt,
    finding_counts,
    get_finding,
    get_policy,
    list_findings,
    rls_isolation_check,
    scan_run,
    update_policy,
)

router = APIRouter()

_NO_DB = "The security gate requires a configured database."


def _require_db(session: AsyncSession | None) -> AsyncSession:
    if session is None:
        raise ApiError("SERVICE_UNAVAILABLE", _NO_DB, 503)
    return session


def _finding_out(finding) -> FindingOut:
    preview = finding.fix_prompt or build_fix_prompt(finding)[0]
    return FindingOut(
        id=finding.id,
        run_id=finding.run_id,
        node_key=finding.node_key,
        scanner=finding.scanner,
        severity=finding.severity,
        rule=finding.rule,
        file=finding.file,
        line=finding.line,
        snippet=finding.snippet,
        message=finding.message,
        fix_prompt_preview=preview[:160],
        status=finding.status,
        created_at=finding.created_at,
    )


@router.post("/runs/{run_id}/security/scan", response_model=ScanOut, status_code=202)
async def scan(
    run_id: UUID,
    payload: ScanIn,
    session: DbSession,
    principal: EditorPrincipal,
) -> ScanOut:
    db = _require_db(session)
    scan_record, findings, blocked = await scan_run(
        db, tenant_id=principal.tenant_id, run_id=run_id, scope=payload.scope
    )
    counts = finding_counts(findings)
    return ScanOut(
        scan_id=scan_record.id,
        run_id=run_id,
        scope=scan_record.scope,
        status=scan_record.status,
        findings=len(findings),
        critical=counts["critical"],
        high=counts["high"],
        medium=counts["medium"],
        low=counts["low"],
        duration_ms=scan_record.duration_ms,
        blocked=blocked,
        simulated=get_settings().demo_mode,
    )


@router.get("/runs/{run_id}/security/findings", response_model=list[FindingOut])
async def run_findings(
    run_id: UUID,
    session: DbSession,
    principal: ViewerPrincipal,
    severity: Annotated[
        Literal["critical", "high", "medium", "low", "info"] | None,
        Query(),
    ] = None,
) -> list[FindingOut]:
    db = _require_db(session)
    findings = await list_findings(
        db, tenant_id=principal.tenant_id, run_id=run_id, severity=severity
    )
    return [_finding_out(finding) for finding in findings]


@router.get("/security/findings/{finding_id}", response_model=FindingDetailOut)
async def finding_detail(
    finding_id: UUID,
    session: DbSession,
    principal: ViewerPrincipal,
) -> FindingDetailOut:
    db = _require_db(session)
    finding = await get_finding(db, tenant_id=principal.tenant_id, finding_id=finding_id)
    preview = _finding_out(finding)
    prompt = finding.fix_prompt or build_fix_prompt(finding)[0]
    return FindingDetailOut(
        **preview.model_dump(),
        fix_prompt=prompt,
    )


@router.post("/security/findings/{finding_id}/fix-prompt", response_model=FixPromptOut)
async def generate_fix_prompt(
    finding_id: UUID,
    session: DbSession,
    principal: EditorPrincipal,
) -> FixPromptOut:
    db = _require_db(session)
    finding = await get_finding(db, tenant_id=principal.tenant_id, finding_id=finding_id)
    prompt = await ensure_fix_prompt(db, finding=finding)
    _, files = build_fix_prompt(finding)
    return FixPromptOut(prompt=prompt, target_files=files)


@router.post("/security/deps/check", response_model=list[DependencyVerdictOut])
async def deps_check(
    payload: DepsCheckIn,
    principal: ViewerPrincipal,
) -> list[DependencyVerdictOut]:
    verdicts = check_dependencies(payload.manifest, payload.content)
    return [DependencyVerdictOut(**verdict) for verdict in verdicts]


@router.post("/security/rls-test", response_model=RlsTestOut)
async def rls_test(
    payload: RlsTestIn | None,
    session: DbSession,
    principal: OwnerPrincipal,
) -> RlsTestOut:
    db = _require_db(session)
    result = await rls_isolation_check(
        db,
        tenant_id=principal.tenant_id,
        schema_name=payload.schema_name if payload else None,
    )
    return RlsTestOut(
        passed=bool(result["passed"]),
        tables_checked=int(result["tables_checked"]),
        violations=[str(item) for item in result["violations"]],
        simulated=bool(result["simulated"]),
    )


@router.get("/security/policy", response_model=PolicyOut)
async def read_policy(
    session: DbSession,
    principal: ViewerPrincipal,
) -> PolicyOut:
    if session is None:
        # Keep the zero-key demo usable: defaults are not tenant data.
        return PolicyOut(
            egress_allowlist=list(DEFAULT_EGRESS_ALLOWLIST),
            scan_policy=dict(DEFAULT_SCAN_POLICY),
            approval_rules=dict(DEFAULT_APPROVAL_RULES),
            updated_at=None,
            simulated=True,
        )
    policy = await get_policy(session, tenant_id=principal.tenant_id)
    return PolicyOut(**policy)


@router.patch("/security/policy", response_model=PolicyUpdateOut)
async def patch_policy(
    payload: PolicyPatchIn,
    session: DbSession,
    principal: OwnerPrincipal,
) -> PolicyUpdateOut:
    db = _require_db(session)
    await update_policy(
        db,
        tenant_id=principal.tenant_id,
        egress_allowlist=payload.egress_allowlist,
        scan_policy=payload.scan_policy,
        approval_rules=payload.approval_rules,
    )
    return PolicyUpdateOut(updated=True)


@router.get("/security/isolation-check", response_model=IsolationCheckOut)
async def isolation_check(
    session: DbSession,
    principal: ViewerPrincipal,
) -> IsolationCheckOut:
    db = _require_db(session)
    result = await rls_isolation_check(db, tenant_id=principal.tenant_id)
    return IsolationCheckOut(
        rows_visible=int(result["rows_visible"]),
        tenants_checked=int(result["tenants_checked"]),
        tables_checked=int(result["tables_checked"]),
        passed=bool(result["passed"]),
        simulated=bool(result["simulated"]),
    )
