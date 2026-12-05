"""Project schemas."""

from __future__ import annotations

from datetime import date, datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field


class ProjectCreateIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    template: str | None = Field(default=None, max_length=80)
    stack: dict[str, object] = Field(default_factory=dict)
    deadline: date | None = None
    team_size: int | None = Field(default=None, ge=1, le=100)


class ProjectPatchIn(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    template: str | None = Field(default=None, max_length=80)
    stack: dict[str, object] | None = None
    deadline: date | None = None
    team_size: int | None = Field(default=None, ge=1, le=100)


class ProjectOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    name: str
    template: str | None = None
    stack: dict[str, object] = Field(default_factory=dict)
    deadline: date | None = None
    team_size: int | None = None
    created_at: datetime | None = None


class DeleteOut(BaseModel):
    deleted: bool = True
