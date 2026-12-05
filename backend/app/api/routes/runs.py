"""Run endpoints: create, read, stream, act (brain/07_API_CONTRACT.md §2-4)."""

from __future__ import annotations

import asyncio
import json
from collections.abc import AsyncIterator
from datetime import UTC, datetime
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Query
from fastapi.responses import StreamingResponse
from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import DbSession, EditorPrincipal, ViewerPrincipal, set_rls_context
from app.core.config import get_settings
from app.core.errors import ApiError
from app.core.ratelimit import rate_limit
from app.db.session import get_session_factory
from app.models.run import Run, RunEvent
from app.schemas.runs import (
    ActionIn,
    LogOut,
    RunCreatedOut,
    RunCreateIn,
    RunNodeOut,
    RunOut,
    TraceOut,
)
from app.services.runs import (
    act_on_run,
    create_run,
    get_node,
    get_run,
    list_nodes,
    list_runs,
    log_lines,
    run_counts,
    trace_spans,
)

router = APIRouter()

_HEARTBEAT_SECONDS = 15.0
_POLL_SECONDS = 0.4
_MAX_STREAM_SECONDS = 120.0
_TERMINAL = {"passed", "failed", "cancelled"}


def _require_db(session: AsyncSession | None) -> AsyncSession:
    if session is None:
        raise ApiError(
            "SERVICE_UNAVAILABLE",
            "Runs require a configured database.",
            503,
        )
    return session


async def run_out(session: AsyncSession, *, tenant_id: UUID, run: Run) -> RunOut:
    node_count, passed_count = await run_counts(session, tenant_id=tenant_id, run=run)
    return RunOut(
        id=run.id,
        project_id=run.project_id,
        status=run.status,  # type: ignore[arg-type]
        mode=run.mode,
        readiness=run.readiness,
        proof_score=run.proof_score,
        cursor=run.cursor,
        node_count=node_count,
        passed_count=passed_count,
        started_at=run.started_at,
        finished_at=run.finished_at,
        tokens=run.tokens,
        ms=run.ms,
        cost_usd=run.cost_usd,
        parent_run_id=run.parent_run_id,
    )


async def _prepare_session(session: AsyncSession, *, tenant_id: UUID, user_id: UUID) -> None:
    settings = get_settings()
    if settings.database_app_role:
        await session.execute(text(f"set local role {settings.database_app_role}"))
    await set_rls_context(session, tenant_id=tenant_id, user_id=user_id)


@router.post(
    "/runs",
    response_model=RunCreatedOut,
    status_code=202,
    dependencies=[Depends(rate_limit("runs", setting="runs_per_hour", window_seconds=3600))],
)
async def create_run_endpoint(
    payload: RunCreateIn,
    session: DbSession,
    principal: EditorPrincipal,
) -> RunCreatedOut:
    run = await create_run(
        session,
        tenant_id=principal.tenant_id,
        project_id=payload.project_id,
        brief=payload.brief,
        template=payload.template,
        constraints=payload.constraints,
        mode=payload.mode,
    )
    return RunCreatedOut(run_id=run.id)


@router.get("/runs", response_model=list[RunOut])
async def read_runs(
    session: DbSession,
    principal: ViewerPrincipal,
    project_id: Annotated[UUID | None, Query()] = None,
    limit: Annotated[int, Query(ge=1, le=50)] = 20,
) -> list[RunOut]:
    db = _require_db(session)
    runs = await list_runs(
        db,
        tenant_id=principal.tenant_id,
        project_id=project_id,
        limit=limit,
    )
    return [await run_out(db, tenant_id=principal.tenant_id, run=run) for run in runs]


@router.get("/runs/{run_id}", response_model=RunOut)
async def read_run(
    run_id: UUID,
    session: DbSession,
    principal: ViewerPrincipal,
) -> RunOut:
    db = _require_db(session)
    run = await get_run(db, tenant_id=principal.tenant_id, run_id=run_id)
    return await run_out(db, tenant_id=principal.tenant_id, run=run)


@router.get("/runs/{run_id}/nodes", response_model=list[RunNodeOut])
async def read_nodes(
    run_id: UUID,
    session: DbSession,
    principal: ViewerPrincipal,
) -> list[RunNodeOut]:
    db = _require_db(session)
    nodes = await list_nodes(db, tenant_id=principal.tenant_id, run_id=run_id)
    return [RunNodeOut.model_validate(node) for node in nodes]


@router.get("/runs/{run_id}/nodes/{node_id}", response_model=RunNodeOut)
async def read_node(
    run_id: UUID,
    node_id: str,
    session: DbSession,
    principal: ViewerPrincipal,
) -> RunNodeOut:
    db = _require_db(session)
    node = await get_node(
        db,
        tenant_id=principal.tenant_id,
        run_id=run_id,
        node_id=node_id,
    )
    return RunNodeOut.model_validate(node)


@router.post("/runs/{run_id}/actions", response_model=RunOut)
async def run_action(
    run_id: UUID,
    payload: ActionIn,
    session: DbSession,
    principal: EditorPrincipal,
) -> RunOut:
    db = _require_db(session)
    run = await act_on_run(
        db,
        tenant_id=principal.tenant_id,
        user_id=principal.user_id,
        run_id=run_id,
        action=payload.action,
        node_id=payload.node_id,
        reason=payload.reason,
        from_seq=payload.from_seq,
    )
    return await run_out(db, tenant_id=principal.tenant_id, run=run)


@router.get("/runs/{run_id}/log", response_model=LogOut)
async def read_log(
    run_id: UUID,
    session: DbSession,
    principal: ViewerPrincipal,
    after_seq: int = Query(default=0, ge=0),
) -> LogOut:
    db = _require_db(session)
    lines, next_seq = await log_lines(
        db,
        tenant_id=principal.tenant_id,
        run_id=run_id,
        after_seq=after_seq,
    )
    return LogOut(lines=lines, next_seq=next_seq)


@router.get("/runs/{run_id}/trace", response_model=TraceOut)
async def read_trace(
    run_id: UUID,
    session: DbSession,
    principal: ViewerPrincipal,
) -> TraceOut:
    db = _require_db(session)
    spans = await trace_spans(db, tenant_id=principal.tenant_id, run_id=run_id)
    return TraceOut(run_id=run_id, spans=spans)


def _event_block(event: RunEvent) -> str:
    payload = {
        "seq": event.seq,
        "type": event.type,
        "node_key": event.node_key,
        **dict(event.payload or {}),
    }
    return (
        f"id: {event.seq}\n"
        f"event: {event.type}\n"
        f"data: {json.dumps(payload, default=str, separators=(',', ':'))}\n\n"
    )


async def _stream_events(
    *,
    run_id: UUID,
    tenant_id: UUID,
    user_id: UUID,
    after_seq: int,
) -> AsyncIterator[str]:
    factory = get_session_factory()
    if factory is None:
        return
    last_seq = after_seq
    started = datetime.now(UTC)
    heartbeat_at = asyncio.get_running_loop().time() + _HEARTBEAT_SECONDS

    while True:
        async with factory() as session:
            await _prepare_session(session, tenant_id=tenant_id, user_id=user_id)
            result = await session.execute(
                select(RunEvent)
                .where(
                    RunEvent.tenant_id == tenant_id,
                    RunEvent.run_id == run_id,
                    RunEvent.seq > last_seq,
                )
                .order_by(RunEvent.seq.asc())
            )
            events = list(result.scalars().all())
            for event in events:
                last_seq = event.seq
                yield _event_block(event)
            run = await session.scalar(
                select(Run).where(
                    Run.tenant_id == tenant_id,
                    Run.id == run_id,
                )
            )
            status = run.status if run else "failed"
            await session.commit()

        if status in _TERMINAL:
            return
        if (datetime.now(UTC) - started).total_seconds() > _MAX_STREAM_SECONDS:
            return

        now = asyncio.get_running_loop().time()
        if now >= heartbeat_at:
            yield ": ping\n\n"
            heartbeat_at = now + _HEARTBEAT_SECONDS
        await asyncio.sleep(_POLL_SECONDS)


@router.get("/runs/{run_id}/events")
async def stream_events(
    run_id: UUID,
    session: DbSession,
    principal: ViewerPrincipal,
    after_seq: int = Query(default=0, ge=0),
) -> StreamingResponse:
    db = _require_db(session)
    # Fail before the stream starts so 404 is a normal JSON envelope.
    await get_run(db, tenant_id=principal.tenant_id, run_id=run_id)
    if get_session_factory() is None:
        raise ApiError("SERVICE_UNAVAILABLE", "Database is not configured.", 503)
    return StreamingResponse(
        _stream_events(
            run_id=run_id,
            tenant_id=principal.tenant_id,
            user_id=principal.user_id,
            after_seq=after_seq,
        ),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache, no-transform",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
            "X-Content-Type-Options": "nosniff",
        },
    )


# Keep the run endpoints together with the rest of the API router.
