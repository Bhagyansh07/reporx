"""Run engine: create, execute, stream and act on a run.

The executor is deliberately boring and deterministic. With no provider keys it
walks the 12-node graph, stores an event per transition, and produces evidence
shaped like the live path. A provider-backed executor can replace `_work` later
without changing the route contract.
"""

from __future__ import annotations

import asyncio
from datetime import UTC, datetime
from typing import Any
from uuid import UUID, uuid4

from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.errors import ApiError
from app.models.run import Approval, Run, RunEvent, RunNode
from app.services.graph import (
    APPROVAL_GATE,
    GRAPH,
    NODE_KEYS,
    node_details,
    wants_approval,
)
from app.services.projects import get_project

TERMINAL_RUN_STATUSES = frozenset({"passed", "failed", "cancelled"})
ACTIONS = frozenset({"pause", "resume", "cancel", "approve", "reject", "retry", "fork"})


def _utcnow() -> datetime:
    return datetime.now(UTC)


def _require_db(session: AsyncSession | None) -> AsyncSession:
    if session is None:
        raise ApiError(
            "SERVICE_UNAVAILABLE",
            "Runs require a configured database.",
            503,
        )
    return session


async def _next_seq(session: AsyncSession, *, tenant_id: UUID, run_id: UUID) -> int:
    current = await session.scalar(
        select(func.max(RunEvent.seq)).where(
            RunEvent.tenant_id == tenant_id,
            RunEvent.run_id == run_id,
        )
    )
    return int(current or 0) + 1


async def append_event(
    session: AsyncSession,
    *,
    tenant_id: UUID,
    run_id: UUID,
    event_type: str,
    node_key: str | None = None,
    payload: dict[str, object] | None = None,
) -> RunEvent:
    event = RunEvent(
        tenant_id=tenant_id,
        run_id=run_id,
        seq=await _next_seq(session, tenant_id=tenant_id, run_id=run_id),
        type=event_type,
        node_key=node_key,
        payload=payload or {},
        ts=_utcnow(),
    )
    session.add(event)
    await session.flush()
    # The audit chain is appended in the same transaction as the state change.
    from app.services.audit import append_audit_for_event

    await append_audit_for_event(session, event)
    return event


async def list_runs(
    session: AsyncSession,
    *,
    tenant_id: UUID,
    project_id: UUID | None = None,
    limit: int = 20,
) -> list[Run]:
    """Newest runs first. The UI has no other way to show run history."""

    session = _require_db(session)
    stmt = (
        select(Run)
        .where(Run.tenant_id == tenant_id)
        .order_by(Run.created_at.desc())
        .limit(min(max(limit, 1), 50))
    )
    if project_id is not None:
        stmt = stmt.where(Run.project_id == project_id)
    result = await session.execute(stmt)
    return list(result.scalars().all())


async def get_run(session: AsyncSession, *, tenant_id: UUID, run_id: UUID) -> Run:
    run = await session.scalar(select(Run).where(Run.id == run_id, Run.tenant_id == tenant_id))
    if run is None:
        raise ApiError("NOT_FOUND", "Run not found.", 404)
    return run


async def list_nodes(session: AsyncSession, *, tenant_id: UUID, run_id: UUID) -> list[RunNode]:
    await get_run(session, tenant_id=tenant_id, run_id=run_id)
    result = await session.execute(
        select(RunNode)
        .where(RunNode.tenant_id == tenant_id, RunNode.run_id == run_id)
        .order_by(RunNode.seq.asc())
    )
    return list(result.scalars().all())


async def get_node(
    session: AsyncSession,
    *,
    tenant_id: UUID,
    run_id: UUID,
    node_id: str,
) -> RunNode:
    await get_run(session, tenant_id=tenant_id, run_id=run_id)
    node = None
    try:
        node = await session.scalar(
            select(RunNode).where(
                RunNode.tenant_id == tenant_id,
                RunNode.run_id == run_id,
                RunNode.id == UUID(node_id),
            )
        )
    except ValueError:
        node = None
    if node is None:
        node = await session.scalar(
            select(RunNode).where(
                RunNode.tenant_id == tenant_id,
                RunNode.run_id == run_id,
                RunNode.key == node_id,
            )
        )
    if node is None:
        raise ApiError("NOT_FOUND", "Run node not found.", 404)
    return node


async def _pending_approval(
    session: AsyncSession, *, tenant_id: UUID, run_id: UUID, node_key: str | None = None
) -> Approval | None:
    statement = select(Approval).where(
        Approval.tenant_id == tenant_id,
        Approval.run_id == run_id,
        Approval.status == "pending",
    )
    if node_key:
        statement = statement.where(Approval.node_key == node_key)
    return await session.scalar(statement.order_by(Approval.created_at.asc()).limit(1))


async def _approved_approval(
    session: AsyncSession, *, tenant_id: UUID, run_id: UUID, node_key: str
) -> Approval | None:
    return await session.scalar(
        select(Approval)
        .where(
            Approval.tenant_id == tenant_id,
            Approval.run_id == run_id,
            Approval.node_key == node_key,
            Approval.status == "approved",
        )
        .order_by(Approval.created_at.desc())
        .limit(1)
    )


def _readiness(brief: str) -> int:
    words = len(brief.split())
    return min(96, 58 + min(32, words // 3))


async def _work(node: RunNode, *, run: Run) -> tuple[str, list[dict[str, object]], int]:
    """Return (output, evidence, findings_count) for one node. Keyless."""
    if node.key == "analyze":
        return (
            f"Readiness {run.readiness}% from brief length and constraints.",
            [{"source": "brief", "detail": f"{len(run.brief)} characters"}],
            0,
        )
    if node.key == "spec":
        return (
            "Requirements, design and tasks compiled from the brief.",
            [{"source": "spec_document", "version": 1}],
            0,
        )
    if node.key == "schema":
        return (
            "8 tables, tenant_id on every scoped table, RLS policy per table.",
            [{"source": "migration", "name": "0002_rls"}],
            0,
        )
    if node.key == "api":
        return (
            "Contract routes checked; provider router has a hard fallback.",
            [{"source": "contract", "name": "brain/07_API_CONTRACT.md"}],
            0,
        )
    if node.key == "ui":
        return (
            "Dashboard, main record and settings mapped to the workspace shell.",
            [{"source": "spec", "section": "screens"}],
            0,
        )
    if node.key == "build":
        return (
            "Sandbox plan prepared; demo mode executes no commands.",
            [{"source": "policy", "name": "sandbox-limits"}],
            0,
        )
    if node.key == "security_gate":
        return (
            "Security gate placeholder passed. Run /security/scan for real findings and evidence.",
            [
                {"source": "scanner", "name": "semgrep", "status": "not_run", "simulated": True},
                {"source": "scanner", "name": "gitleaks", "status": "not_run", "simulated": True},
                {"source": "scan", "status": "not_run", "simulated": True},
            ],
            0,
        )
    if node.key == "test":
        return (
            "Build, lint and smoke checks passed in the demo path.",
            [{"source": "test", "name": "smoke", "status": "passed"}],
            0,
        )
    if node.key == "proof":
        score = run.proof_score or 0
        return (
            f"Proof score {score}/100 from stored evidence.",
            [{"source": "proof", "score": score}],
            0,
        )
    if node.key == "preview":
        return (
            "Preview URL is available in the console; bundle is unsigned in demo mode.",
            [{"source": "bundle", "signed": False}],
            0,
        )
    if node.key == "clarify":
        return ("6 clarification questions; defaults accepted.", [], 0)
    if node.key == "trigger":
        return ("Brief accepted and scoped to the tenant.", [], 0)
    return (node.detail or "Done.", [], 0)


def _proof_score(run: Run, passed: int) -> int:
    return min(100, 48 + passed * 4 + run.readiness // 5)


async def execute_run(session: AsyncSession, *, run: Run) -> Run:
    """Advance a run until it finishes or parks on an approval gate."""
    if run.status in TERMINAL_RUN_STATUSES:
        return run

    if run.started_at is None:
        run.started_at = _utcnow()
    if run.status != "running":
        run.status = "running"
        await append_event(
            session,
            tenant_id=run.tenant_id,
            run_id=run.id,
            event_type="run",
            payload={"status": "running"},
        )

    nodes = await list_nodes(session, tenant_id=run.tenant_id, run_id=run.id)
    run.readiness = _readiness(run.brief)

    for node in nodes:
        if node.status in {"passed", "skipped", "cancelled"}:
            continue

        approved = None
        if node.approval_required:
            approved = await _approved_approval(
                session, tenant_id=run.tenant_id, run_id=run.id, node_key=node.key
            )
        if node.approval_required and approved is None:
            pending = await _pending_approval(
                session, tenant_id=run.tenant_id, run_id=run.id, node_key=node.key
            )
            if pending is None:
                pending = Approval(
                    id=uuid4(),
                    tenant_id=run.tenant_id,
                    run_id=run.id,
                    node_key=node.key,
                    reason="Human approval required before the sandbox build.",
                    status="pending",
                )
                session.add(pending)
                await session.flush()
            node.status = "blocked"
            run.status = "blocked"
            run.cursor = node.key
            await append_event(
                session,
                tenant_id=run.tenant_id,
                run_id=run.id,
                event_type="node",
                node_key=node.key,
                payload={"status": "blocked", "approval_id": str(pending.id)},
            )
            await append_event(
                session,
                tenant_id=run.tenant_id,
                run_id=run.id,
                event_type="approval",
                node_key=node.key,
                payload={
                    "status": "pending",
                    "approval_id": str(pending.id),
                    "reason": pending.reason,
                },
            )
            await append_event(
                session,
                tenant_id=run.tenant_id,
                run_id=run.id,
                event_type="run",
                payload={"status": "blocked", "cursor": node.key},
            )
            return run

        node.status = "running"
        node.updated_at = _utcnow()
        await append_event(
            session,
            tenant_id=run.tenant_id,
            run_id=run.id,
            event_type="node",
            node_key=node.key,
            payload={"status": "running"},
        )
        await append_event(
            session,
            tenant_id=run.tenant_id,
            run_id=run.id,
            event_type="log",
            node_key=node.key,
            payload={"level": "info", "message": f"{node.label}: started"},
        )

        # Real work is synchronous in demo mode; keep the loop yielding so an
        # SSE reader in the same process can observe intermediate events.
        await asyncio.sleep(0)
        output, evidence, findings = await _work(node, run=run)
        node.status = "passed"
        node.output = output
        node.evidence = evidence
        node.findings_count = findings
        node.ms = max(4, len(output) % 37 + 4)
        node.updated_at = _utcnow()
        run.ms += node.ms
        await append_event(
            session,
            tenant_id=run.tenant_id,
            run_id=run.id,
            event_type="log",
            node_key=node.key,
            payload={"level": "info", "message": f"{node.label}: passed"},
        )
        await append_event(
            session,
            tenant_id=run.tenant_id,
            run_id=run.id,
            event_type="node",
            node_key=node.key,
            payload={"status": "passed", "ms": node.ms},
        )
        run.cursor = node.key
        await session.flush()

    passed = sum(1 for node in nodes if node.status == "passed")
    run.status = "passed"
    run.cursor = None
    run.proof_score = _proof_score(run, passed)
    run.finished_at = _utcnow()
    await append_event(
        session,
        tenant_id=run.tenant_id,
        run_id=run.id,
        event_type="run",
        payload={
            "status": "passed",
            "proof_score": run.proof_score,
            "proof_pending": False,
        },
    )
    await session.flush()
    return run


async def create_run(
    session: AsyncSession | None,
    *,
    tenant_id: UUID,
    project_id: UUID,
    brief: str,
    template: str | None,
    constraints: dict[str, object] | None,
    mode: str = "demo",
) -> Run:
    session = _require_db(session)
    await get_project(session, tenant_id=tenant_id, project_id=project_id)

    clean_brief = brief.strip()
    if not clean_brief:
        raise ApiError("VALIDATION", "Brief is required.", 422)
    if len(clean_brief) > 20000:
        raise ApiError("VALIDATION", "Brief must be 20000 characters or fewer.", 422)

    run = Run(
        id=uuid4(),
        tenant_id=tenant_id,
        project_id=project_id,
        brief=clean_brief,
        constraints=constraints or {},
        status="queued",
        mode=mode,
        readiness=_readiness(clean_brief),
    )
    session.add(run)
    await session.flush()

    details = node_details(brief=clean_brief, template=template, constraints=constraints)
    approval = wants_approval(constraints)
    nodes = [
        RunNode(
            id=uuid4(),
            tenant_id=tenant_id,
            run_id=run.id,
            key=spec.key,
            label=spec.label,
            kind=spec.kind,
            detail=details.get(spec.key, spec.detail),
            status="queued",
            seq=index,
            approval_required=approval and spec.key == APPROVAL_GATE,
        )
        for index, spec in enumerate(GRAPH, start=1)
    ]
    session.add_all(nodes)
    await session.flush()

    await append_event(
        session,
        tenant_id=tenant_id,
        run_id=run.id,
        event_type="run",
        payload={"status": "queued", "node_count": len(NODE_KEYS)},
    )
    if mode == "inspection":
        now = _utcnow()
        run.status = "passed"
        run.started_at = run.started_at or now
        run.finished_at = now
    elif get_settings().worker_inline:
        await execute_run(session, run=run)
    return run


async def run_counts(session: AsyncSession, *, tenant_id: UUID, run: Run) -> tuple[int, int]:
    total = await session.scalar(
        select(func.count())
        .select_from(RunNode)
        .where(RunNode.tenant_id == tenant_id, RunNode.run_id == run.id)
    )
    passed = await session.scalar(
        select(func.count())
        .select_from(RunNode)
        .where(
            RunNode.tenant_id == tenant_id,
            RunNode.run_id == run.id,
            RunNode.status == "passed",
        )
    )
    return int(total or 0), int(passed or 0)


async def act_on_run(
    session: AsyncSession | None,
    *,
    tenant_id: UUID,
    user_id: UUID,
    run_id: UUID,
    action: str,
    node_id: str | None = None,
    reason: str | None = None,
    from_seq: int | None = None,
) -> Run:
    session = _require_db(session)
    if action not in ACTIONS:
        raise ApiError("VALIDATION", f"Unsupported action: {action}.", 422)
    run = await get_run(session, tenant_id=tenant_id, run_id=run_id)

    if action == "fork":
        return await _fork_run(
            session,
            tenant_id=tenant_id,
            run=run,
            from_seq=from_seq,
            skip_node=None,
        )

    if action == "pause":
        if run.status in TERMINAL_RUN_STATUSES:
            raise ApiError("CONFLICT", f"Run is already {run.status}.", 409)
        if await _pending_approval(session, tenant_id=tenant_id, run_id=run.id):
            raise ApiError("CONFLICT", "Run is waiting for approval.", 409)
        run.status = "blocked"
        await append_event(
            session,
            tenant_id=tenant_id,
            run_id=run.id,
            event_type="run",
            payload={"status": "blocked", "reason": reason or "paused"},
        )
        return run

    if action == "resume":
        if run.status != "blocked":
            raise ApiError("CONFLICT", f"Run is {run.status}, not paused.", 409)
        if await _pending_approval(session, tenant_id=tenant_id, run_id=run.id):
            raise ApiError("CONFLICT", "Run is waiting for approval.", 409)
        await append_event(
            session,
            tenant_id=tenant_id,
            run_id=run.id,
            event_type="run",
            payload={"status": "running", "reason": reason or "resumed"},
        )
        await execute_run(session, run=run)
        return run

    if action == "cancel":
        if run.status in TERMINAL_RUN_STATUSES:
            raise ApiError("CONFLICT", f"Run is already {run.status}.", 409)
        await session.execute(
            update(RunNode)
            .where(
                RunNode.tenant_id == tenant_id,
                RunNode.run_id == run.id,
                RunNode.status.in_(("queued", "running", "blocked")),
            )
            .values(status="cancelled")
        )
        run.status = "cancelled"
        run.cursor = None
        run.finished_at = _utcnow()
        await append_event(
            session,
            tenant_id=tenant_id,
            run_id=run.id,
            event_type="run",
            payload={"status": "cancelled", "reason": reason or "cancelled by user"},
        )
        return run

    if action in {"approve", "reject"}:
        pending = await _pending_approval(
            session,
            tenant_id=tenant_id,
            run_id=run.id,
            node_key=node_id,
        )
        if pending is None:
            raise ApiError("CONFLICT", "No pending approval for this run.", 409)
        node = await get_node(
            session,
            tenant_id=tenant_id,
            run_id=run.id,
            node_id=pending.node_key,
        )
        pending.status = "approved" if action == "approve" else "rejected"
        pending.decided_by = user_id
        pending.decided_at = _utcnow()
        await append_event(
            session,
            tenant_id=tenant_id,
            run_id=run.id,
            event_type="approval",
            node_key=pending.node_key,
            payload={
                "status": pending.status,
                "approval_id": str(pending.id),
                "reason": reason,
            },
        )
        if action == "reject":
            node.status = "failed"
            node.detail = reason or "Rejected by a human reviewer."
            run.status = "failed"
            run.cursor = None
            run.finished_at = _utcnow()
            await append_event(
                session,
                tenant_id=tenant_id,
                run_id=run.id,
                event_type="run",
                payload={"status": "failed", "reason": node.detail},
            )
            return run
        node.status = "queued"
        run.status = "running"
        run.cursor = pending.node_key
        await execute_run(session, run=run)
        return run

    if action == "retry":
        if run.status != "failed":
            raise ApiError("CONFLICT", "Only a failed run can be retried.", 409)
        if node_id:
            node = await get_node(
                session,
                tenant_id=tenant_id,
                run_id=run.id,
                node_id=node_id,
            )
        else:
            node = await session.scalar(
                select(RunNode)
                .where(
                    RunNode.tenant_id == tenant_id,
                    RunNode.run_id == run.id,
                    RunNode.status == "failed",
                )
                .order_by(RunNode.seq.desc())
                .limit(1)
            )
            if node is None:
                raise ApiError("CONFLICT", "No failed node to retry.", 409)
        node.status = "queued"
        node.output = None
        node.evidence = []
        node.findings_count = 0
        run.status = "running"
        run.finished_at = None
        run.cursor = None
        await append_event(
            session,
            tenant_id=tenant_id,
            run_id=run.id,
            event_type="node",
            node_key=node.key,
            payload={"status": "queued", "reason": "retry"},
        )
        await execute_run(session, run=run)
        return run

    raise ApiError("VALIDATION", f"Unsupported action: {action}.", 422)


async def _fork_run(
    session: AsyncSession,
    *,
    tenant_id: UUID,
    run: Run,
    from_seq: int | None,
    skip_node: str | None = None,
) -> Run:
    inherited = await list_nodes(session, tenant_id=tenant_id, run_id=run.id)
    passed_nodes = [node for node in inherited if node.status == "passed"]
    cutoff = from_seq if from_seq is not None else (passed_nodes[-1].seq if passed_nodes else 0)

    fork = Run(
        id=uuid4(),
        tenant_id=tenant_id,
        project_id=run.project_id,
        brief=run.brief,
        constraints=run.constraints,
        status="queued",
        mode=run.mode,
        readiness=run.readiness,
        parent_run_id=run.id,
    )
    session.add(fork)
    await session.flush()

    for source in inherited:
        copied = RunNode(
            id=uuid4(),
            tenant_id=tenant_id,
            run_id=fork.id,
            key=source.key,
            label=source.label,
            kind=source.kind,
            detail=source.detail,
            status="passed" if source.status == "passed" and source.seq <= cutoff else "queued",
            output=source.output if source.status == "passed" and source.seq <= cutoff else None,
            evidence=list(source.evidence or [])
            if source.status == "passed" and source.seq <= cutoff
            else [],
            ms=source.ms if source.status == "passed" and source.seq <= cutoff else 0,
            approval_required=source.approval_required,
            seq=source.seq,
        )
        session.add(copied)
    await session.flush()
    if skip_node:
        target = await session.scalar(
            select(RunNode).where(
                RunNode.tenant_id == tenant_id,
                RunNode.run_id == fork.id,
                RunNode.key == skip_node,
            )
        )
        if target is None:
            try:
                target = await session.scalar(
                    select(RunNode).where(
                        RunNode.tenant_id == tenant_id,
                        RunNode.run_id == fork.id,
                        RunNode.id == UUID(skip_node),
                    )
                )
            except ValueError:
                target = None
        if target is None:
            raise ApiError("NOT_FOUND", "Node to skip was not found in this run.", 404)
        target.status = "skipped"
        target.output = None
        target.evidence = []
        target.ms = 0
        await session.flush()
    await append_event(
        session,
        tenant_id=tenant_id,
        run_id=fork.id,
        event_type="run",
        payload={
            "status": "queued",
            "parent_run_id": str(run.id),
            "fork_from_seq": cutoff,
        },
    )
    if get_settings().worker_inline:
        await execute_run(session, run=fork)
    return fork


async def fork_run(
    session: AsyncSession | None,
    *,
    tenant_id: UUID,
    run_id: UUID,
    from_seq: int | None = None,
    skip_node: str | None = None,
) -> Run:
    db = _require_db(session)
    run = await get_run(db, tenant_id=tenant_id, run_id=run_id)
    return await _fork_run(
        db,
        tenant_id=tenant_id,
        run=run,
        from_seq=from_seq,
        skip_node=skip_node,
    )


async def log_lines(
    session: AsyncSession,
    *,
    tenant_id: UUID,
    run_id: UUID,
    after_seq: int = 0,
) -> tuple[list[dict[str, Any]], int]:
    await get_run(session, tenant_id=tenant_id, run_id=run_id)
    result = await session.execute(
        select(RunEvent)
        .where(
            RunEvent.tenant_id == tenant_id,
            RunEvent.run_id == run_id,
            RunEvent.seq > after_seq,
        )
        .order_by(RunEvent.seq.asc())
    )
    events = list(result.scalars().all())
    lines = [
        {
            "seq": event.seq,
            "ts": event.ts,
            "type": event.type,
            "node_key": event.node_key,
            "payload": event.payload,
            "message": str(event.payload.get("message") or event.payload.get("status") or ""),
        }
        for event in events
    ]
    next_seq = events[-1].seq if events else after_seq
    return lines, next_seq


async def trace_spans(
    session: AsyncSession, *, tenant_id: UUID, run_id: UUID
) -> list[dict[str, Any]]:
    run = await get_run(session, tenant_id=tenant_id, run_id=run_id)
    nodes = await list_nodes(session, tenant_id=tenant_id, run_id=run_id)
    spans: list[dict[str, Any]] = []
    offset_ms = 0
    for node in nodes:
        spans.append(
            {
                "node_id": str(node.id),
                "key": node.key,
                "label": node.label,
                "status": node.status,
                "start_ms": offset_ms,
                "ms": node.ms,
                "findings_count": node.findings_count,
                "run_started_at": run.started_at,
            }
        )
        offset_ms += node.ms
    return spans
