"""Spec system schemas."""

from __future__ import annotations

from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field


class ClarifyIn(BaseModel):
    brief: str = Field(min_length=1, max_length=20000)
    template: str | None = Field(default=None, max_length=40)


class QuestionOut(BaseModel):
    id: str
    question: str
    why: str
    options: list[str]
    default: str


class ClarifyOut(BaseModel):
    questions: list[QuestionOut]


class GenerateIn(BaseModel):
    brief: str = Field(min_length=1, max_length=20000)
    answers: dict[str, str] = Field(default_factory=dict)
    template: str | None = Field(default=None, max_length=40)
    constraints: str | list[str] | None = None
    # The written contract omits this, but generating without a project would
    # make SpecBundle.project_id meaningless. Optional: omit to auto-create.
    project_id: UUID | None = None


class SpecBundleOut(BaseModel):
    project_id: UUID
    requirements_md: str
    design_md: str
    tasks_md: str
    entities: list[object] = Field(default_factory=list)
    screens: list[str] = Field(default_factory=list)
    api_map: list[object] = Field(default_factory=list)
    risks: list[object] = Field(default_factory=list)
    open_questions: list[object] = Field(default_factory=list)
    readiness: int
    version: int
    simulated: bool = False


class SpecPatchIn(BaseModel):
    requirements_md: str | None = None
    design_md: str | None = None
    tasks_md: str | None = None
    entities: list[object] | None = None
    screens: list[str] | None = None
    api_map: list[object] | None = None
    risks: list[object] | None = None
    open_questions: list[object] | None = None


class ConstitutionIn(BaseModel):
    rules: list[str] = Field(default_factory=list, max_length=50)


class ConstitutionRuleOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    rule: str
    category: str
    active: bool


class ConstitutionOut(BaseModel):
    project_id: UUID
    rules: list[ConstitutionRuleOut]


class ExportIn(BaseModel):
    format: Literal["cursorrules", "agents", "skill", "claude", "prompt"]


class ExportOut(BaseModel):
    filename: str
    content: str


class CheckOut(BaseModel):
    id: str
    label: str
    status: Literal["pass", "warn", "fail"]
    detail: str
    evidence: dict[str, object]


class ChecksOut(BaseModel):
    project_id: UUID
    readiness: int
    checks: list[CheckOut]
