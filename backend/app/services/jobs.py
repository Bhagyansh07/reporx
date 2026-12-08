"""In-process background job registry (best-effort).

Not a durable queue. Jobs are lost on process restart. Used for async scan
execution/status tracking when no external queue is configured.
"""

from __future__ import annotations

import asyncio
from collections.abc import Awaitable, Callable
from dataclasses import dataclass, field
from datetime import UTC, datetime
from typing import Any
from uuid import UUID, uuid4

TERMINAL = {"completed", "failed", "cancelled"}


@dataclass
class Job:
    id: UUID
    tenant_id: UUID
    kind: str
    status: str = "queued"  # queued|running|completed|failed|cancelled
    created_at: datetime = field(default_factory=lambda: datetime.now(UTC))
    updated_at: datetime = field(default_factory=lambda: datetime.now(UTC))
    run_id: UUID | None = None
    error: str | None = None
    result: dict[str, Any] | None = None
    cancel_requested: bool = False
    attempts: int = 0
    payload: dict[str, Any] = field(default_factory=dict)


_jobs: dict[UUID, Job] = {}
_lock = asyncio.Lock()


def _now() -> datetime:
    return datetime.now(UTC)


async def create_job(
    *, tenant_id: UUID, kind: str, run_id: UUID | None = None, payload: dict[str, Any] | None = None
) -> Job:
    job = Job(id=uuid4(), tenant_id=tenant_id, kind=kind, run_id=run_id, payload=payload or {})
    async with _lock:
        _jobs[job.id] = job
    return job


async def get_job(job_id: UUID, *, tenant_id: UUID) -> Job | None:
    async with _lock:
        j = _jobs.get(job_id)
        if j and j.tenant_id == tenant_id:
            return j
        return None


async def request_cancel(job_id: UUID, *, tenant_id: UUID) -> Job | None:
    async with _lock:
        j = _jobs.get(job_id)
        if not j or j.tenant_id != tenant_id:
            return None
        if j.status in TERMINAL:
            return j
        j.cancel_requested = True
        j.status = "cancelled"
        j.updated_at = _now()
        return j


async def _set(job_id: UUID, **fields):
    async with _lock:
        j = _jobs.get(job_id)
        if not j:
            return
        for k, v in fields.items():
            setattr(j, k, v)
        j.updated_at = _now()


async def run_job(job_id: UUID, fn: Callable[[], Awaitable[dict[str, Any]]]) -> None:
    async with _lock:
        j = _jobs.get(job_id)
        if not j:
            return
        if j.cancel_requested:
            j.status = "cancelled"
            j.updated_at = _now()
            return
        j.status = "running"
        j.attempts += 1
        j.updated_at = _now()
    try:
        result = await fn()
        async with _lock:
            j = _jobs.get(job_id)
            if not j:
                return
            if j.cancel_requested:
                j.status = "cancelled"
                j.updated_at = _now()
                return
            j.status = "completed"
            j.result = result
            j.error = None
            j.updated_at = _now()
    except Exception as e:
        async with _lock:
            j = _jobs.get(job_id)
            if not j:
                return
            j.status = "failed"
            j.error = str(e)[:1000]
            j.updated_at = _now()


def to_dict(j: Job) -> dict[str, Any]:
    return {
        "id": str(j.id),
        "tenant_id": str(j.tenant_id),
        "run_id": str(j.run_id) if j.run_id else None,
        "kind": j.kind,
        "status": j.status,
        "created_at": j.created_at.isoformat(),
        "updated_at": j.updated_at.isoformat(),
        "error": j.error,
        "result": j.result,
        "cancel_requested": j.cancel_requested,
        "attempts": j.attempts,
        "payload": j.payload,
        "durable": False,
        "note": "In-process job (not durable across restarts). Use external queue for durable production job processing.",
    }
