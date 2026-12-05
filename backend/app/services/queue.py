"""Tiny in-memory run queue with claim + visibility timeout.

The hosted demo runs one inline worker, so a Redis client would be extra moving
parts. This queue keeps the same contract a Redis/Upstash implementation needs:
enqueue, claim, ack, release, and requeue anything whose visibility deadline
expired after a worker crash. It is intentionally process-local.
"""

from __future__ import annotations

import time
from collections import deque
from dataclasses import dataclass, field
from uuid import UUID


@dataclass
class QueueItem:
    run_id: UUID
    tenant_id: UUID
    enqueued_at: float = field(default_factory=time.monotonic)


class InMemoryRunQueue:
    def __init__(self, *, visibility_seconds: float = 60.0) -> None:
        if visibility_seconds <= 0:
            raise ValueError("visibility_seconds must be positive")
        self.visibility_seconds = visibility_seconds
        self._ready: deque[QueueItem] = deque()
        self._claimed: dict[UUID, tuple[QueueItem, float]] = {}
        self._by_run: dict[UUID, QueueItem] = {}

    def enqueue(self, *, run_id: UUID, tenant_id: UUID) -> QueueItem:
        existing = self._by_run.get(run_id)
        if existing is not None:
            return existing
        item = QueueItem(run_id=run_id, tenant_id=tenant_id)
        self._ready.append(item)
        self._by_run[run_id] = item
        return item

    def claim(self, *, now: float | None = None) -> QueueItem | None:
        moment = time.monotonic() if now is None else now
        self.requeue_expired(now=moment)
        if not self._ready:
            return None
        item = self._ready.popleft()
        self._claimed[item.run_id] = (item, moment + self.visibility_seconds)
        return item

    def ack(self, run_id: UUID) -> bool:
        self._by_run.pop(run_id, None)
        return self._claimed.pop(run_id, None) is not None

    def release(self, run_id: UUID) -> bool:
        claimed = self._claimed.pop(run_id, None)
        if claimed is None:
            return False
        self._ready.append(claimed[0])
        return True

    def requeue_expired(self, *, now: float | None = None) -> int:
        moment = time.monotonic() if now is None else now
        expired = [run_id for run_id, (_, deadline) in self._claimed.items() if deadline <= moment]
        for run_id in expired:
            item, _ = self._claimed.pop(run_id)
            self._ready.append(item)
        return len(expired)

    @property
    def depth(self) -> int:
        return len(self._ready)

    @property
    def in_flight(self) -> int:
        return len(self._claimed)


_QUEUE = InMemoryRunQueue(visibility_seconds=60.0)


def get_run_queue() -> InMemoryRunQueue:
    return _QUEUE


def reset_run_queue() -> None:
    global _QUEUE
    _QUEUE = InMemoryRunQueue(visibility_seconds=60.0)
