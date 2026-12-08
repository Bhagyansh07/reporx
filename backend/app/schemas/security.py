"""Security gate schemas (brain/07_API_CONTRACT.md §1, §5.5)."""

from __future__ import annotations

from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field

Severity = Literal["critical", "high", "medium", "low", "info"]
Scanner = Literal["semgrep", "gitleaks", "deps", "rls"]
FindingStatus = Literal["open", "fixed", "ignored"]


class FindingOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    run_id: UUID
    node_key: str | None = None
    scanner: str
    severity: str
    rule: str
    file: str | None = None
    line: int | None = None
    snippet: str | None = None
    message: str
    fix_prompt_preview: str | None = None
    status: str
    created_at: datetime


class FindingDetailOut(FindingOut):
    fix_prompt: str | None = None


class ScanIn(BaseModel):
    scope: Literal["changed", "full", "run", "workspace"] = "full"

    @property
    def normalized_scope(self) -> str:
        # Backward compat: older clients sent "run"/"workspace".
        if self.scope in ("run", "workspace"):
            return "full"
        return self.scope


class ScanOut(BaseModel):
    scan_id: UUID
    run_id: UUID
    scope: str
    status: str
    findings: int = 0
    critical: int = 0
    high: int = 0
    medium: int = 0
    low: int = 0
    duration_ms: int = 0
    blocked: bool = False
    simulated: bool = True
    scanners: list[dict[str, object]] = Field(default_factory=list)


class FixPromptOut(BaseModel):
    prompt: str
    target_files: list[str] = Field(default_factory=list)


class DepsCheckIn(BaseModel):
    manifest: Literal["package.json", "requirements.txt"]
    content: str = Field(min_length=1, max_length=262_144)


class DependencyVerdictOut(BaseModel):
    ecosystem: str
    name: str
    declared_version: str | None = None
    exists: bool = False
    age_days: int | None = None
    downloads: int | None = None
    publisher: str | None = None
    typosquat_score: float | None = None
    verdict: Literal["ok", "unknown", "suspicious"] = "unknown"
    reason: str | None = None
    simulated: bool = True


class RlsTestIn(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    schema_name: str | None = Field(default=None, alias="schema", max_length=63)


class RlsTestOut(BaseModel):
    passed: bool
    tables_checked: int = 0
    violations: list[str] = Field(default_factory=list)
    simulated: bool = True


class PolicyOut(BaseModel):
    egress_allowlist: list[str]
    scan_policy: dict[str, object]
    approval_rules: dict[str, object]
    updated_at: datetime | None = None
    simulated: bool = True


class PolicyPatchIn(BaseModel):
    egress_allowlist: list[str] | None = None
    scan_policy: dict[str, object] | None = None
    approval_rules: dict[str, object] | None = None


class PolicyUpdateOut(BaseModel):
    updated: bool


class IsolationCheckOut(BaseModel):
    rows_visible: int = 0
    tenants_checked: int = 2
    tables_checked: int = 0
    passed: bool = True
    simulated: bool = True


class FindingStatusPatchIn(BaseModel):
    status: Literal["open", "fixed", "ignored", "false_positive", "accepted_risk", "needs_review"]
    reason: str | None = Field(default=None, max_length=1000)


class FindingStatusOut(BaseModel):
    id: UUID
    status: str
    reason: str | None = None
    updated: bool = True


class ScanHistoryOut(BaseModel):
    id: UUID
    run_id: UUID
    scope: str
    status: str
    high: int
    medium: int
    low: int
    duration_ms: int
    created_at: datetime


class SbomComponentOut(BaseModel):
    name: str
    version: str | None = None
    ecosystem: str
    purl: str | None = None
    license: str | None = None


class SbomOut(BaseModel):
    format: Literal["cyclonedx-json"] = "cyclonedx-json"
    spec_version: str = "1.5"
    project_id: UUID
    import_id: UUID | None = None
    component_count: int = 0
    components: list[SbomComponentOut] = Field(default_factory=list)
    generated_at: datetime
    simulated: bool = False
