"""Runtime trace ingestion (OpenTelemetry-like JSON)."""

from __future__ import annotations

from collections import Counter
from datetime import UTC, datetime
from typing import Any
from uuid import UUID

from fastapi import APIRouter
from sqlalchemy import select

from app.api.deps import DbSession, EditorPrincipal, ViewerPrincipal
from app.core.errors import ApiError
from app.models.evidence import Trace
from app.models.run import Run

router = APIRouter()


def _require_db(session):
    if session is None:
        raise ApiError("SERVICE_UNAVAILABLE", "Traces require a configured database.", 503)
    return session


@router.post("/runs/{run_id}/traces/ingest")
async def ingest_traces(
    run_id: UUID, payload: dict[str, Any], session: DbSession, principal: EditorPrincipal
):
    db = _require_db(session)
    run = (
        await db.execute(select(Run).where(Run.tenant_id == principal.tenant_id, Run.id == run_id))
    ).scalar_one_or_none()
    if run is None:
        raise ApiError("NOT_FOUND", "Run not found.", 404)
    spans = payload.get("spans") or payload.get("resourceSpans") or []
    normalized = []
    if (
        isinstance(spans, list)
        and spans
        and isinstance(spans[0], dict)
        and "scopeSpans" in spans[0]
    ):
        for rs in spans:
            for ss in rs.get("scopeSpans") or []:
                for sp in ss.get("spans") or []:
                    normalized.append(sp)
    else:
        normalized = [s for s in spans if isinstance(s, dict)]

    created = 0
    for sp in normalized[:1000]:
        trace_id = str(sp.get("trace_id") or sp.get("traceId") or "trace")
        span_id = str(sp.get("span_id") or sp.get("spanId") or uuid_hex())
        parent = sp.get("parent_span_id") or sp.get("parentSpanId")
        name = str(sp.get("operation") or sp.get("name") or "span")
        service = str(
            sp.get("service") or ((sp.get("attributes") or {}).get("service.name")) or "app"
        )
        duration_ms = int(sp.get("duration_ms") or sp.get("durationMs") or 0)
        status = str(sp.get("status") or ((sp.get("status") or {}).get("code")) or "ok")
        attrs = sp.get("attributes") if isinstance(sp.get("attributes"), dict) else {}
        started = datetime.now(UTC)
        st = sp.get("start_time_ms") or sp.get("startTimeUnixNano")
        if isinstance(st, int) and st > 10_000_000_000_000:
            started = datetime.fromtimestamp(st / 1_000_000_000, tz=UTC)
        elif isinstance(st, int) and st > 0:
            started = datetime.fromtimestamp(st / 1000, tz=UTC)
        db.add(
            Trace(
                tenant_id=principal.tenant_id,
                run_id=run_id,
                trace_id=trace_id,
                span_id=span_id,
                parent_span_id=str(parent) if parent else None,
                node_key=sp.get("node_key"),
                service=service,
                operation=name,
                duration_ms=max(0, duration_ms),
                status=status[:40],
                attributes=attrs,
                started_at=started,
            )
        )
        created += 1
    await db.flush()
    return {"run_id": str(run_id), "ingested": created, "simulated": False}


def _span_dict(t: Trace) -> dict[str, Any]:
    return {
        "id": str(t.id),
        "trace_id": t.trace_id,
        "span_id": t.span_id,
        "parent_span_id": t.parent_span_id,
        "node_key": t.node_key,
        "service": t.service,
        "operation": t.operation,
        "duration_ms": t.duration_ms,
        "status": t.status,
        "attributes": t.attributes or {},
        "started_at": t.started_at.isoformat(),
    }


@router.get("/runs/{run_id}/traces")
async def list_traces(run_id: UUID, session: DbSession, principal: ViewerPrincipal):
    db = _require_db(session)
    rows = (
        (
            await db.execute(
                select(Trace)
                .where(Trace.tenant_id == principal.tenant_id, Trace.run_id == run_id)
                .order_by(Trace.started_at.asc())
                .limit(500)
            )
        )
        .scalars()
        .all()
    )
    return {
        "run_id": str(run_id),
        "count": len(rows),
        "traces": [_span_dict(t) for t in rows],
        "simulated": False,
        "note": "Only real ingested traces are shown. No runtime data means no traces were ingested.",
    }


@router.get("/runs/{run_id}/traces/summary")
async def trace_summary(run_id: UUID, session: DbSession, principal: ViewerPrincipal):
    db = _require_db(session)
    rows = (
        (
            await db.execute(
                select(Trace)
                .where(Trace.tenant_id == principal.tenant_id, Trace.run_id == run_id)
                .order_by(Trace.started_at.asc())
                .limit(1000)
            )
        )
        .scalars()
        .all()
    )
    by_service = Counter()
    by_op = Counter()
    errors = []
    durations = []
    trace_ids = set()
    file_refs = Counter()
    route_refs = Counter()
    for t in rows:
        by_service[t.service or "unknown"] += 1
        by_op[f"{t.service}:{t.operation}"] += 1
        durations.append(int(t.duration_ms or 0))
        trace_ids.add(t.trace_id)
        if str(t.status).lower() not in ("ok", "unset", "0", "status_code_ok"):
            errors.append(_span_dict(t))
        attrs = t.attributes or {}
        for k in ("code.filepath", "file", "source.file", "http.route", "route", "url.path"):
            v = attrs.get(k)
            if isinstance(v, str) and v:
                (file_refs if ("file" in k or "path" in k) else route_refs)[v] += 1

    # Correlate trace-attributed files/routes to real findings (evidence-based only).
    finding_correlations = []
    try:
        from app.models.security import Finding

        if file_refs:
            frows = (
                (
                    await db.execute(
                        select(Finding)
                        .where(
                            Finding.tenant_id == principal.tenant_id,
                            Finding.run_id == run_id,
                            Finding.file.is_not(None),
                        )
                        .order_by(Finding.created_at.desc())
                        .limit(500)
                    )
                )
                .scalars()
                .all()
            )
            by_file = {}
            for f in frows:
                by_file.setdefault(str(f.file), []).append(f)
            for file, count in file_refs.most_common(20):
                matches = []
                for fk, vals in by_file.items():
                    if fk == file or fk.endswith(file) or file.endswith(fk):
                        for ff in vals[:5]:
                            matches.append(
                                {
                                    "finding_id": str(ff.id),
                                    "rule": ff.rule,
                                    "severity": ff.severity,
                                    "file": ff.file,
                                    "line": ff.line,
                                    "status": ff.status,
                                }
                            )
                if matches:
                    finding_correlations.append(
                        {"trace_file": file, "span_count": count, "matching_findings": matches[:10]}
                    )
    except Exception:
        # Correlation is best-effort; trace summary remains real.
        finding_correlations = []

    return {
        "run_id": str(run_id),
        "simulated": False,
        "total_spans": len(rows),
        "trace_count": len(trace_ids),
        "services": [{"name": k, "span_count": v} for k, v in by_service.most_common(20)],
        "top_operations": [{"name": k, "count": v} for k, v in by_op.most_common(20)],
        "error_count": len(errors),
        "errors": errors[:50],
        "latency_ms": {
            "max": max(durations) if durations else 0,
            "avg": round(sum(durations) / len(durations), 2) if durations else 0,
        },
        "correlations": {
            "files_seen_in_trace_attributes": [
                {"file": k, "count": v} for k, v in file_refs.most_common(20)
            ],
            "routes_seen_in_trace_attributes": [
                {"route": k, "count": v} for k, v in route_refs.most_common(20)
            ],
            "trace_files_to_findings": finding_correlations,
            "note": "Correlations are based only on ingested trace attributes and stored findings. Missing attributes/findings mean no correlation.",
        },
        "limitations": [
            "Only ingested traces are analyzed. No traces means no runtime evidence.",
            "Service/dependency map is derived from span service names and attributes; it is not inferred.",
            "Trace-to-finding correlation is attribute/path-name based; it is evidence-backed but not a proof of causality.",
        ],
    }


def uuid_hex() -> str:
    import uuid

    return uuid.uuid4().hex[:16]
