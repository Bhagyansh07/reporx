"""Proof, bundle and audit endpoints (brain/07_API_CONTRACT.md §5.6, §5.7)."""

from __future__ import annotations

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, File, Response, UploadFile
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import (
    DbSession,
    EditorPrincipal,
    OwnerPrincipal,
    ViewerPrincipal,
)
from app.api.routes.runs import run_out
from app.core.config import get_settings
from app.core.errors import ApiError
from app.schemas.proof import (
    AuditEventOut,
    AuditOut,
    AuditVerifyOut,
    BundleVerifyOut,
    ForkIn,
    ProofCheckOut,
    ProofReportOut,
    TamperIn,
    TamperOut,
)
from app.schemas.runs import RunOut
from app.services.audit import (
    GENESIS_HASH,
    list_audit,
    tamper_chain,
    verify_rows,
)
from app.services.proof import (
    MAX_BUNDLE_BYTES,
    build_bundle,
    compute_proof,
    latest_proof,
    verify_bundle,
)
from app.services.runs import fork_run, get_run

router = APIRouter()


def _require_db(session: AsyncSession | None) -> AsyncSession:
    if session is None:
        raise ApiError(
            "SERVICE_UNAVAILABLE",
            "Proof, bundles and audit require a configured database.",
            503,
        )
    return session


def _proof_out(report) -> ProofReportOut:
    return ProofReportOut(
        run_id=report.run_id,
        score=report.score,
        checks=[ProofCheckOut.model_validate(check) for check in report.checks or []],
        signature=report.signature,
        key_id=report.key_id,
        generated_at=report.generated_at,
        simulated=get_settings().demo_mode,
    )


@router.post("/runs/{run_id}/proof", response_model=ProofReportOut)
async def create_proof(
    run_id: UUID,
    session: DbSession,
    principal: EditorPrincipal,
) -> ProofReportOut:
    db = _require_db(session)
    report = await compute_proof(db, tenant_id=principal.tenant_id, run_id=run_id)
    return _proof_out(report)


@router.get("/runs/{run_id}/proof", response_model=ProofReportOut)
async def read_proof(
    run_id: UUID,
    session: DbSession,
    principal: ViewerPrincipal,
) -> ProofReportOut:
    db = _require_db(session)
    report = await latest_proof(db, tenant_id=principal.tenant_id, run_id=run_id)
    if report is None:
        # A viewer opening the proof tab should not need a second click.
        report = await compute_proof(db, tenant_id=principal.tenant_id, run_id=run_id)
    return _proof_out(report)


@router.get("/runs/{run_id}/bundle")
async def download_bundle(
    run_id: UUID,
    session: DbSession,
    principal: ViewerPrincipal,
) -> Response:
    db = _require_db(session)
    data, filename, digest = await build_bundle(db, tenant_id=principal.tenant_id, run_id=run_id)
    return Response(
        content=data,
        media_type="application/zip",
        headers={
            "Content-Disposition": f'attachment; filename="{filename}"',
            "X-Bundle-SHA256": digest,
            "Cache-Control": "no-store",
        },
    )


@router.post("/bundles/verify", response_model=BundleVerifyOut)
async def verify_uploaded_bundle(
    principal: ViewerPrincipal,
    file: Annotated[UploadFile, File()],
) -> BundleVerifyOut:
    data = await file.read(MAX_BUNDLE_BYTES + 1)
    if not data:
        return BundleVerifyOut(valid=False, reason="bundle is empty")
    if len(data) > MAX_BUNDLE_BYTES:
        return BundleVerifyOut(valid=False, reason="bundle is larger than 25MB")
    return BundleVerifyOut(**verify_bundle(data))


def _audit_out(rows) -> tuple[bool, int | None, str]:
    chain_ok, broken_at = verify_rows(rows)
    head_hash = rows[-1].hash if rows else GENESIS_HASH
    return chain_ok, broken_at, head_hash


@router.get("/runs/{run_id}/audit", response_model=AuditOut)
async def read_audit(
    run_id: UUID,
    session: DbSession,
    principal: ViewerPrincipal,
) -> AuditOut:
    db = _require_db(session)
    await get_run(db, tenant_id=principal.tenant_id, run_id=run_id)
    rows = await list_audit(db, tenant_id=principal.tenant_id, run_id=run_id)
    chain_ok, _, head_hash = _audit_out(rows)
    return AuditOut(
        run_id=run_id,
        chain_ok=chain_ok,
        head_hash=head_hash,
        event_count=len(rows),
        events=[AuditEventOut.model_validate(row) for row in rows],
    )


@router.post("/runs/{run_id}/audit/verify", response_model=AuditVerifyOut)
async def verify_audit(
    run_id: UUID,
    session: DbSession,
    principal: ViewerPrincipal,
) -> AuditVerifyOut:
    db = _require_db(session)
    await get_run(db, tenant_id=principal.tenant_id, run_id=run_id)
    rows = await list_audit(db, tenant_id=principal.tenant_id, run_id=run_id)
    chain_ok, broken_at, head_hash = _audit_out(rows)
    return AuditVerifyOut(
        run_id=run_id,
        chain_ok=chain_ok,
        broken_at=broken_at,
        event_count=len(rows),
        head_hash=head_hash,
    )


@router.post("/runs/{run_id}/audit/tamper", response_model=TamperOut)
async def tamper_audit(
    run_id: UUID,
    session: DbSession,
    principal: OwnerPrincipal,
    payload: TamperIn | None = None,
) -> TamperOut:
    db = _require_db(session)
    await get_run(db, tenant_id=principal.tenant_id, run_id=run_id)
    result = await tamper_chain(
        db,
        tenant_id=principal.tenant_id,
        run_id=run_id,
        restore=bool(payload and payload.restore),
    )
    return TamperOut(**result)


@router.post("/runs/{run_id}/fork", response_model=RunOut)
async def fork_at_checkpoint(
    run_id: UUID,
    session: DbSession,
    principal: EditorPrincipal,
    payload: ForkIn | None = None,
) -> RunOut:
    db = _require_db(session)
    run = await fork_run(
        db,
        tenant_id=principal.tenant_id,
        run_id=run_id,
        from_seq=payload.from_seq if payload else None,
        skip_node=payload.skip_node if payload else None,
    )
    return await run_out(db, tenant_id=principal.tenant_id, run=run)
