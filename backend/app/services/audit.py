"""Tamper-evident audit chain (brain/10_SECURITY.md §7, MASTER §8.10).

Each audit row is `sha256(prev_hash + canonical_json({...}))`. The chain is
append-only through the API; the tamper endpoint is demo-only and deliberately
rewrites a payload without fixing hashes so verification can prove the break.
"""

from __future__ import annotations

import hashlib
import json
from datetime import UTC, datetime
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.errors import ApiError
from app.models.evidence import AuditEvent
from app.models.run import RunEvent

GENESIS_HASH = "0" * 64


def _utcnow() -> datetime:
    return datetime.now(UTC)


def _canonical(value: object) -> str:
    return json.dumps(value, sort_keys=True, separators=(",", ":"), default=str)


def _canonical_ts(ts: datetime) -> str:
    """Hash timestamps as UTC so the hash does not depend on DB session tz."""
    if ts.tzinfo is None:
        ts = ts.replace(tzinfo=UTC)
    return ts.astimezone(UTC).isoformat()


def canonical_hash(
    *,
    prev_hash: str,
    seq: int,
    event_type: str,
    run_id: UUID,
    node_key: str | None,
    payload: dict[str, object],
    ts: datetime,
) -> str:
    doc = {
        "seq": seq,
        "type": event_type,
        "run_id": str(run_id),
        "node_key": node_key,
        "payload": payload,
        "ts": _canonical_ts(ts),
    }
    return hashlib.sha256(f"{prev_hash}{_canonical(doc)}".encode()).hexdigest()


async def _last_audit(session: AsyncSession, *, tenant_id: UUID, run_id: UUID) -> AuditEvent | None:
    return await session.scalar(
        select(AuditEvent)
        .where(
            AuditEvent.tenant_id == tenant_id,
            AuditEvent.run_id == run_id,
        )
        .order_by(AuditEvent.seq.desc())
        .limit(1)
    )


async def append_audit(
    session: AsyncSession,
    *,
    tenant_id: UUID,
    run_id: UUID,
    event_type: str,
    node_key: str | None,
    payload: dict[str, object],
    ts: datetime | None = None,
) -> AuditEvent:
    last = await _last_audit(session, tenant_id=tenant_id, run_id=run_id)
    seq = (last.seq + 1) if last else 1
    prev_hash = last.hash if last else GENESIS_HASH
    moment = ts or _utcnow()
    event = AuditEvent(
        tenant_id=tenant_id,
        run_id=run_id,
        seq=seq,
        type=event_type,
        node_key=node_key,
        payload=payload,
        prev_hash=prev_hash,
        hash=canonical_hash(
            prev_hash=prev_hash,
            seq=seq,
            event_type=event_type,
            run_id=run_id,
            node_key=node_key,
            payload=payload,
            ts=moment,
        ),
        ts=moment,
    )
    session.add(event)
    await session.flush()
    return event


async def append_audit_for_event(session: AsyncSession, event: RunEvent) -> AuditEvent:
    return await append_audit(
        session,
        tenant_id=event.tenant_id,
        run_id=event.run_id,
        event_type=event.type,
        node_key=event.node_key,
        payload=dict(event.payload or {}),
        ts=event.ts,
    )


async def ensure_audit_chain(session: AsyncSession, *, tenant_id: UUID, run_id: UUID) -> int:
    """Backfill audit rows for runs created before the chain existed."""
    count = await session.scalar(
        select(func.count())
        .select_from(AuditEvent)
        .where(
            AuditEvent.tenant_id == tenant_id,
            AuditEvent.run_id == run_id,
        )
    )
    if count:
        return 0
    result = await session.execute(
        select(RunEvent)
        .where(
            RunEvent.tenant_id == tenant_id,
            RunEvent.run_id == run_id,
        )
        .order_by(RunEvent.seq.asc())
    )
    events = list(result.scalars().all())
    for event in events:
        await append_audit_for_event(session, event)
    return len(events)


async def list_audit(session: AsyncSession, *, tenant_id: UUID, run_id: UUID) -> list[AuditEvent]:
    await ensure_audit_chain(session, tenant_id=tenant_id, run_id=run_id)
    result = await session.execute(
        select(AuditEvent)
        .where(
            AuditEvent.tenant_id == tenant_id,
            AuditEvent.run_id == run_id,
        )
        .order_by(AuditEvent.seq.asc())
    )
    return list(result.scalars().all())


def verify_rows(rows: list[AuditEvent]) -> tuple[bool, int | None]:
    previous = GENESIS_HASH
    for row in rows:
        expected = canonical_hash(
            prev_hash=previous,
            seq=row.seq,
            event_type=row.type,
            run_id=row.run_id,
            node_key=row.node_key,
            payload=dict(row.payload or {}),
            ts=row.ts,
        )
        if row.prev_hash != previous or row.hash != expected:
            return False, row.seq
        previous = row.hash
    return True, None


async def verify_chain(
    session: AsyncSession, *, tenant_id: UUID, run_id: UUID
) -> dict[str, object]:
    rows = await list_audit(session, tenant_id=tenant_id, run_id=run_id)
    chain_ok, broken_at = verify_rows(rows)
    return {
        "run_id": run_id,
        "chain_ok": chain_ok,
        "broken_at": broken_at,
        "event_count": len(rows),
        "head_hash": rows[-1].hash if rows else GENESIS_HASH,
        "events": rows,
    }


async def tamper_chain(
    session: AsyncSession, *, tenant_id: UUID, run_id: UUID, restore: bool = False
) -> dict[str, object]:
    if not get_settings().demo_mode:
        raise ApiError(
            "FORBIDDEN",
            "Tamper simulation is only available in demo mode.",
            403,
        )
    rows = await list_audit(session, tenant_id=tenant_id, run_id=run_id)
    if not rows:
        raise ApiError("NOT_FOUND", "This run has no audit events.", 404)

    if restore:
        previous = GENESIS_HASH
        for row in rows:
            payload = dict(row.payload or {})
            payload.pop("_tampered", None)
            row.payload = payload
            row.prev_hash = previous
            row.hash = canonical_hash(
                prev_hash=previous,
                seq=row.seq,
                event_type=row.type,
                run_id=row.run_id,
                node_key=row.node_key,
                payload=payload,
                ts=row.ts,
            )
            previous = row.hash
        await session.flush()
        return {
            "run_id": run_id,
            "tampered": False,
            "restored": True,
            "chain_ok": True,
        }

    target = rows[len(rows) // 2]
    payload = dict(target.payload or {})
    payload["_tampered"] = True
    target.payload = payload
    await session.flush()
    return {
        "run_id": run_id,
        "tampered": True,
        "restored": False,
        "seq": target.seq,
        "chain_ok": False,
    }
