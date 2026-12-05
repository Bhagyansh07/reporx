"""Proof, bundle and audit schemas (brain/07_API_CONTRACT.md §1, §5.6, §5.7)."""

from __future__ import annotations

from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field


class ProofCheckOut(BaseModel):
    id: str
    label: str
    weight: int = 0
    earned: int = 0
    status: str = "fail"
    evidence: dict[str, object] = Field(default_factory=dict)


class ProofReportOut(BaseModel):
    run_id: UUID
    score: int
    checks: list[ProofCheckOut]
    signature: str | None = None
    key_id: str | None = None
    generated_at: datetime
    simulated: bool = True


class BundleVerifyOut(BaseModel):
    valid: bool
    run_id: str | None = None
    score: int | None = None
    chain_ok: bool = False
    broken_at: int | None = None
    signature_ok: bool = False
    files_ok: bool = False
    node_count: int = 0
    checks: int = 0
    findings_summary: dict[str, int] = Field(default_factory=dict)
    reason: str | None = None


class AuditEventOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    seq: int
    type: str
    node_key: str | None = None
    payload: dict[str, object]
    prev_hash: str
    hash: str
    ts: datetime


class AuditOut(BaseModel):
    run_id: UUID
    chain_ok: bool
    head_hash: str
    event_count: int
    events: list[AuditEventOut]


class AuditVerifyOut(BaseModel):
    run_id: UUID
    chain_ok: bool
    broken_at: int | None = None
    event_count: int
    head_hash: str


class TamperIn(BaseModel):
    restore: bool = False


class TamperOut(BaseModel):
    run_id: UUID
    tampered: bool
    restored: bool = False
    seq: int | None = None
    chain_ok: bool


class ForkIn(BaseModel):
    from_seq: int | None = Field(default=None, ge=0)
    skip_node: str | None = Field(default=None, max_length=80)
