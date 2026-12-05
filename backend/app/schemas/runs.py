"""Run engine schemas (brain/07_API_CONTRACT.md §2, §4)."""

from __future__ import annotations

from datetime import datetime
from decimal import Decimal
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field

RunStatus = Literal["queued", "running", "blocked", "passed", "failed", "cancelled"]
NodeStatus = Literal["queued", "running", "blocked", "passed", "failed", "skipped", "cancelled"]
ActionName = Literal["pause", "resume", "cancel", "approve", "reject", "retry", "fork"]


class RunCreateIn(BaseModel):
    project_id: UUID
    brief: str = Field(min_length=1, max_length=20000)
    template: str | None = Field(default=None, max_length=40)
    constraints: dict[str, object] | None = None
    mode: str = Field(default="demo", max_length=20)


class RunCreatedOut(BaseModel):
    run_id: UUID


class RunOut(BaseModel):
    id: UUID
    project_id: UUID
    status: RunStatus
    mode: str
    readiness: int
    proof_score: int | None = None
    cursor: str | None = None
    node_count: int
    passed_count: int
    started_at: datetime | None = None
    finished_at: datetime | None = None
    tokens: int
    ms: int
    cost_usd: Decimal
    parent_run_id: UUID | None = None


class RunNodeOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    key: str
    label: str
    kind: str
    status: NodeStatus
    detail: str | None = None
    output: str | None = None
    evidence: list[object]
    tokens: int
    ms: int
    cost_usd: Decimal
    approval_required: bool
    findings_count: int
    seq: int


class ActionIn(BaseModel):
    action: ActionName
    node_id: str | None = Field(default=None, max_length=80)
    reason: str | None = Field(default=None, max_length=2000)
    from_seq: int | None = Field(default=None, ge=0)


class LogLineOut(BaseModel):
    seq: int
    ts: datetime
    type: str
    node_key: str | None = None
    payload: dict[str, object]
    message: str


class LogOut(BaseModel):
    lines: list[LogLineOut]
    next_seq: int


class TraceSpanOut(BaseModel):
    node_id: str
    key: str
    label: str
    status: str
    start_ms: int
    ms: int
    findings_count: int
    run_started_at: datetime | None = None


class TraceOut(BaseModel):
    run_id: UUID
    spans: list[TraceSpanOut]
