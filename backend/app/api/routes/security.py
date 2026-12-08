"""Security gate endpoints (brain/07_API_CONTRACT.md §1, §5.5)."""

from __future__ import annotations

from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, BackgroundTasks, Query
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import (
    DbSession,
    EditorPrincipal,
    OwnerPrincipal,
    ViewerPrincipal,
)
from app.core.errors import ApiError
from app.schemas.security import (
    DependencyVerdictOut,
    DepsCheckIn,
    FindingDetailOut,
    FindingOut,
    FindingStatusOut,
    FindingStatusPatchIn,
    FixPromptOut,
    IsolationCheckOut,
    PolicyOut,
    PolicyPatchIn,
    PolicyUpdateOut,
    RlsTestIn,
    RlsTestOut,
    ScanHistoryOut,
    ScanIn,
    ScanOut,
)
from app.services import jobs as jobs_service
from app.services.runs import get_run
from app.services.security import (
    DEFAULT_APPROVAL_RULES,
    DEFAULT_EGRESS_ALLOWLIST,
    DEFAULT_SCAN_POLICY,
    build_fix_prompt,
    check_dependencies,
    compare_scans,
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
    scan_record, findings, blocked, scanners = await scan_run(
        db, tenant_id=principal.tenant_id, run_id=run_id, scope=payload.normalized_scope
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
        simulated=not any(s.get("real") and s.get("status") == "ran" for s in scanners),
        scanners=scanners,
    )


@router.post("/runs/{run_id}/security/scan-jobs", status_code=202)
async def create_scan_job(
    run_id: UUID,
    payload: ScanIn,
    background: BackgroundTasks,
    session: DbSession,
    principal: EditorPrincipal,
):
    # Async scan job (best-effort, in-process). Not durable across restarts.
    _require_db(session)
    from app.db.session import get_session_factory

    job = await jobs_service.create_job(
        tenant_id=principal.tenant_id,
        kind="security_scan",
        run_id=run_id,
        payload={"scope": payload.normalized_scope},
    )

    async def _run():
        factory = get_session_factory()
        async with factory() as db:
            scan_record, findings, blocked, scanners = await scan_run(
                db, tenant_id=principal.tenant_id, run_id=run_id, scope=payload.normalized_scope
            )
            counts = finding_counts(findings)
            # if cancelled while running, do not commit scan results
            cur = await jobs_service.get_job(job.id, tenant_id=principal.tenant_id)
            if cur and cur.cancel_requested:
                await db.rollback()
                return {
                    "cancelled": True,
                    "run_id": str(run_id),
                    "note": "Scan finished but cancellation was requested before commit; results were not committed.",
                }
            await db.commit()
            return {
                "scan_id": str(scan_record.id),
                "run_id": str(run_id),
                "scope": scan_record.scope,
                "status": scan_record.status,
                "findings": len(findings),
                "counts": counts,
                "blocked": blocked,
                "scanners": scanners,
                "simulated": not any(s.get("real") and s.get("status") == "ran" for s in scanners),
            }

    async def _runner():
        await jobs_service.run_job(job.id, _run)

    background.add_task(_runner)
    return jobs_service.to_dict(job)


@router.get("/security/scan-jobs/{job_id}")
async def get_scan_job(job_id: UUID, session: DbSession, principal: ViewerPrincipal):
    _require_db(session)
    job = await jobs_service.get_job(job_id, tenant_id=principal.tenant_id)
    if job is None:
        raise ApiError("NOT_FOUND", "Scan job not found.", 404)
    return jobs_service.to_dict(job)


@router.post("/security/scan-jobs/{job_id}/cancel")
async def cancel_scan_job(job_id: UUID, session: DbSession, principal: EditorPrincipal):
    _require_db(session)
    job = await jobs_service.request_cancel(job_id, tenant_id=principal.tenant_id)
    if job is None:
        raise ApiError("NOT_FOUND", "Scan job not found.", 404)
    return jobs_service.to_dict(job)


@router.post("/security/scan-jobs/{job_id}/retry", status_code=202)
async def retry_scan_job(
    job_id: UUID, background: BackgroundTasks, session: DbSession, principal: EditorPrincipal
):
    _require_db(session)
    old = await jobs_service.get_job(job_id, tenant_id=principal.tenant_id)
    if old is None:
        raise ApiError("NOT_FOUND", "Scan job not found.", 404)
    if old.status not in ("failed", "cancelled", "completed"):
        raise ApiError("CONFLICT", f"Job is {old.status}; cannot retry now.", 409)
    from app.db.session import get_session_factory

    new_job = await jobs_service.create_job(
        tenant_id=principal.tenant_id, kind=old.kind, run_id=old.run_id, payload=old.payload or {}
    )

    scope = (old.payload or {}).get("scope", "full")
    if scope in ("run", "workspace"):
        scope = "full"

    async def _run():
        factory = get_session_factory()
        async with factory() as db:
            run_id = old.run_id
            if run_id is None:
                raise RuntimeError("Original job has no run_id")
            scan_record, findings, blocked, scanners = await scan_run(
                db, tenant_id=principal.tenant_id, run_id=run_id, scope=scope
            )
            counts = finding_counts(findings)
            cur = await jobs_service.get_job(new_job.id, tenant_id=principal.tenant_id)
            if cur and cur.cancel_requested:
                await db.rollback()
                return {
                    "cancelled": True,
                    "run_id": str(run_id),
                    "note": "Scan finished but cancellation was requested before commit; results were not committed.",
                }
            await db.commit()
            return {
                "scan_id": str(scan_record.id),
                "run_id": str(run_id),
                "scope": scan_record.scope,
                "status": scan_record.status,
                "findings": len(findings),
                "counts": counts,
                "blocked": blocked,
                "scanners": scanners,
                "simulated": not any(s.get("real") and s.get("status") == "ran" for s in scanners),
            }

    async def _runner():
        await jobs_service.run_job(new_job.id, _run)

    background.add_task(_runner)
    return jobs_service.to_dict(new_job)


@router.get("/runs/{run_id}/report")
async def export_report(
    run_id: UUID,
    session: DbSession,
    principal: ViewerPrincipal,
    format: Annotated[Literal["html", "json", "pdf"], Query()] = "html",
):
    """Evidence-based report export (HTML/JSON/PDF when reportlab is installed)."""
    db = _require_db(session)
    findings = await list_findings(db, tenant_id=principal.tenant_id, run_id=run_id)
    items = [_finding_out(f).model_dump(mode="json") for f in findings]
    counts = finding_counts(findings)
    payload = {"run_id": str(run_id), "counts": counts, "findings": items, "simulated": False}
    if format == "json":
        return payload
    # simple honest HTML
    rows = (
        "".join(
            f"<tr><td>{f['severity']}</td><td>{f['scanner']}</td><td>{f['rule']}</td><td>{(f.get('file') or '')}</td><td>{(f.get('line') or '')}</td><td>{f['message']}</td></tr>"
            for f in items
        )
        or '<tr><td colspan="6">No findings recorded.</td></tr>'
    )
    html = f"""<!doctype html><html><head><meta charset='utf-8'><title>RepoRx Report {run_id}</title>
    <style>body{{font-family:system-ui,Arial,sans-serif;margin:24px;color:#1f2937}} table{{border-collapse:collapse;width:100%}} th,td{{border:1px solid #ddd;padding:8px;font-size:13px;vertical-align:top}} th{{background:#f7f7f5;text-align:left}} .muted{{color:#6b7280}}</style></head>
    <body><h1>RepoRx Security Report</h1><p class='muted'>Run: {run_id}. Evidence-based export. Demo/local-rule scans may be labeled simulated; missing scanners are reported as not run.</p>
    <p><strong>Findings:</strong> {len(items)} (critical {counts["critical"]}, high {counts["high"]}, medium {counts["medium"]}, low {counts["low"]}, info {counts["info"]})</p>
    <table><thead><tr><th>Severity</th><th>Scanner</th><th>Rule</th><th>File</th><th>Line</th><th>Message</th></tr></thead><tbody>{rows}</tbody></table></body></html>"""
    if format == "pdf":
        try:
            from io import BytesIO

            from fastapi.responses import Response
            from reportlab.lib.pagesizes import letter
            from reportlab.pdfgen import canvas

            buf = BytesIO()
            c = canvas.Canvas(buf, pagesize=letter)
            y = 750
            c.setFont("Helvetica-Bold", 14)
            c.drawString(40, y, f"RepoRx Security Report {run_id}")
            y -= 24
            c.setFont("Helvetica", 10)
            c.drawString(
                40,
                y,
                f"Findings: {len(items)} critical={counts['critical']} high={counts['high']} medium={counts['medium']} low={counts['low']} info={counts['info']}",
            )
            y -= 18
            for f in items[:120]:
                line = f"- [{f['severity']}] {f['rule']} {(f.get('file') or '')}:{(f.get('line') or '')} {f['message']}"[
                    :120
                ]
                c.drawString(40, y, line)
                y -= 14
                if y < 60:
                    c.showPage()
                    y = 750
                    c.setFont("Helvetica", 10)
            c.save()
            return Response(
                content=buf.getvalue(),
                media_type="application/pdf",
                headers={"Content-Disposition": f'inline; filename="reporx-report-{run_id}.pdf"'},
            )
        except Exception as e:
            from fastapi.responses import JSONResponse

            return JSONResponse(
                status_code=503,
                content={
                    "error": {
                        "code": "PDF_UNAVAILABLE",
                        "message": f"PDF export unavailable: {str(e)[:180]}. Use HTML/JSON export.",
                        "details": {},
                    }
                },
            )
    from fastapi.responses import HTMLResponse

    return HTMLResponse(content=html)


@router.get("/runs/{run_id}/security/findings/export")
async def export_findings(
    run_id: UUID,
    session: DbSession,
    principal: ViewerPrincipal,
    format: Annotated[Literal["json", "sarif"], Query()] = "json",
):
    db = _require_db(session)
    findings = await list_findings(db, tenant_id=principal.tenant_id, run_id=run_id)
    items = [_finding_out(f).model_dump(mode="json") for f in findings]
    if format == "sarif":
        sarif = {
            "version": "2.1.0",
            "$schema": "https://json.schemastore.org/sarif-2.1.0.json",
            "runs": [
                {
                    "tool": {
                        "driver": {
                            "name": "RepoRx",
                            "informationUri": "https://github.com/Bhagyansh07/reporx",
                            "rules": [],
                        }
                    },
                    "results": [
                        {
                            "ruleId": f["rule"],
                            "level": {
                                "critical": "error",
                                "high": "error",
                                "medium": "warning",
                                "low": "note",
                                "info": "note",
                            }.get(str(f["severity"]), "warning"),
                            "message": {"text": f["message"]},
                            "locations": (
                                [
                                    {
                                        "physicalLocation": {
                                            "artifactLocation": {"uri": f["file"]},
                                            "region": {"startLine": f["line"]},
                                        }
                                    }
                                ]
                                if f.get("file")
                                else []
                            ),
                            "properties": {
                                "scanner": f["scanner"],
                                "severity": f["severity"],
                                "status": f["status"],
                                "finding_id": f["id"],
                            },
                        }
                        for f in items
                    ],
                }
            ],
        }
        return sarif
    return {"run_id": str(run_id), "format": "json", "count": len(items), "findings": items}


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


@router.patch("/security/findings/{finding_id}", response_model=FindingStatusOut)
async def patch_finding_status(
    finding_id: UUID,
    payload: FindingStatusPatchIn,
    session: DbSession,
    principal: EditorPrincipal,
) -> FindingStatusOut:
    db = _require_db(session)
    finding = await get_finding(db, tenant_id=principal.tenant_id, finding_id=finding_id)
    finding.status = payload.status
    # store reason in fix_prompt field? no; append to message metadata via snippet? better keep message; for now store reason in fix_prompt prefix only if present
    if payload.reason:
        finding.fix_prompt = (
            (finding.fix_prompt or "") + f"\n\n[status_reason]\n{payload.reason}"
        ).strip()
    await db.flush()
    return FindingStatusOut(
        id=finding.id, status=finding.status, reason=payload.reason, updated=True
    )


@router.get("/runs/{run_id}/security/compare")
async def compare_run_scans(
    run_id: UUID,
    session: DbSession,
    principal: ViewerPrincipal,
):
    db = _require_db(session)
    return await compare_scans(db, tenant_id=principal.tenant_id, run_id=run_id)


@router.get("/runs/{run_id}/security/scans", response_model=list[ScanHistoryOut])
async def scan_history(
    run_id: UUID,
    session: DbSession,
    principal: ViewerPrincipal,
):
    db = _require_db(session)
    from app.models.security import Scan

    rows = (
        (
            await db.execute(
                select(Scan)
                .where(Scan.tenant_id == principal.tenant_id, Scan.run_id == run_id)
                .order_by(Scan.created_at.desc())
                .limit(20)
            )
        )
        .scalars()
        .all()
    )
    return [
        ScanHistoryOut(
            id=r.id,
            run_id=r.run_id,
            scope=r.scope,
            status=r.status,
            high=r.high,
            medium=r.medium,
            low=r.low,
            duration_ms=r.duration_ms,
            created_at=r.created_at,
        )
        for r in rows
    ]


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


@router.post("/security/findings/{finding_id}/guided-fix")
async def guided_fix_plan(
    finding_id: UUID,
    session: DbSession,
    principal: EditorPrincipal,
    apply: bool = False,
    run_tests: str | None = None,
):
    db = _require_db(session)
    finding = await get_finding(db, tenant_id=principal.tenant_id, finding_id=finding_id)
    from app.services.imports import get_import_file, import_dir, latest_import
    from app.services.security import apply_guided_fix_to_copy
    from app.services.security import build_guided_fix_plan as _build_guided_fix_plan

    file_text = None
    imp = None
    if finding.file:
        imp = await latest_import(
            db,
            tenant_id=principal.tenant_id,
            project_id=(
                await get_run(db, tenant_id=principal.tenant_id, run_id=finding.run_id)
            ).project_id,
        )
        if imp is not None:
            try:
                got = await get_import_file(
                    db, tenant_id=principal.tenant_id, import_id=imp.id, path=finding.file
                )
                if not got.get("binary") and not got.get("truncated"):
                    file_text = str(got.get("content") or "")
            except Exception:
                file_text = None
    plan = _build_guided_fix_plan(finding=finding, file_text=file_text)
    if not apply:
        return plan
    # explicit apply requested: only apply to isolated temp copy of latest import; never mutate original import.
    if imp is None:
        return {
            **plan,
            "status": "unavailable",
            "applied": False,
            "message": "No imported source available; cannot apply fix.",
        }
    src = import_dir(principal.tenant_id, imp.id).resolve()
    if not src.exists():
        return {
            **plan,
            "status": "unavailable",
            "applied": False,
            "message": "Imported source directory missing; cannot apply fix.",
        }
    result = apply_guided_fix_to_copy(
        source_dir=src, finding=finding, file_text=file_text or "", run_tests_cmd=run_tests
    )
    result["requires_approval"] = True
    result["approval_granted"] = True
    return result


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
