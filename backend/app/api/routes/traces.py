"""Runtime trace ingestion (OpenTelemetry-like JSON)."""

from __future__ import annotations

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
async def ingest_traces(run_id: UUID, payload: dict[str, Any], session: DbSession, principal: EditorPrincipal):
    db = _require_db(session)
    run = (await db.execute(select(Run).where(Run.tenant_id == principal.tenant_id, Run.id == run_id))).scalar_one_or_none()
    if run is None:
        raise ApiError("NOT_FOUND", "Run not found.", 404)
    spans = payload.get("spans") or payload.get("resourceSpans") or []
    # accept simple format: {spans:[{trace_id,span_id,parent_span_id,name,service,start_time_ms,duration_ms,status,attributes,node_key}]}
    normalized = []
    if isinstance(spans, list) and spans and isinstance(spans[0], dict) and "scopeSpans" in spans[0]:
        # OTLP-ish minimal parse
        for rs in spans:
            for ss in (rs.get("scopeSpans") or []):
                for sp in (ss.get("spans") or []):
                    normalized.append(sp)
    else:
        normalized = [s for s in spans if isinstance(s, dict)]

    created = 0
    for sp in normalized[:1000]:
        trace_id = str(sp.get("trace_id") or sp.get("traceId") or "trace")
        span_id = str(sp.get("span_id") or sp.get("spanId") or uuid_hex())
        parent = sp.get("parent_span_id") or sp.get("parentSpanId")
        name = str(sp.get("operation") or sp.get("name") or "span")
        service = str(sp.get("service") or ((sp.get("attributes") or {}).get("service.name")) or "app")
        duration_ms = int(sp.get("duration_ms") or sp.get("durationMs") or 0)
        status = str(sp.get("status") or ((sp.get("status") or {}).get("code")) or "ok")
        attrs = sp.get("attributes") if isinstance(sp.get("attributes"), dict) else {}
        started = datetime.now(UTC)
        st = sp.get("start_time_ms") or sp.get("startTimeUnixNano")
        if isinstance(st, int) and st > 10_000_000_000_000:
            # nanos
            started = datetime.fromtimestamp(st/1_000_000_000, tz=UTC)
        elif isinstance(st, int) and st > 0:
            started = datetime.fromtimestamp(st/1000, tz=UTC)
        db.add(Trace(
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
        ))
        created += 1
    await db.flush()
    return {"run_id": str(run_id), "ingested": created, "simulated": False}


@router.get("/runs/{run_id}/traces")
async def list_traces(run_id: UUID, session: DbSession, principal: ViewerPrincipal):
    db = _require_db(session)
    rows = (await db.execute(
        select(Trace).where(Trace.tenant_id == principal.tenant_id, Trace.run_id == run_id).order_by(Trace.started_at.asc()).limit(500)
    )).scalars().all()
    return {
        "run_id": str(run_id),
        "count": len(rows),
        "traces": [
            {
                "id": str(t.id),
                "trace_id": t.trace_id,
                "span_id": t.span_id,
                "parent_span_id": t.parent_span_id,
                "node_key": t.node_key,
                "service": t.service,
                "operation": t.operation,
                "duration_ms": t.duration_ms,
                "status": t.status,
                "attributes": t.attributes,
                "started_at": t.started_at.isoformat(),
            } for t in rows
        ],
        "simulated": False,
        "note": "Only real ingested traces are shown. No runtime data means no traces were ingested.",
    }


def uuid_hex() -> str:
    import uuid
    return uuid.uuid4().hex[:16]
