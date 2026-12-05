"""Tenancy and auth schemas."""

from __future__ import annotations

from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, Field


class Principal(BaseModel):
    user_id: UUID
    email: str
    tenant_id: UUID
    role: str
    display_name: str | None = None
    demo: bool = False


class TenantOut(BaseModel):
    id: UUID
    name: str
    plan: str
    created_at: datetime | None = None
    role: str


class MemberOut(BaseModel):
    user_id: UUID
    email: str
    display_name: str | None = None
    role: str


class MemberAddIn(BaseModel):
    email: str = Field(min_length=3, max_length=320)
    role: str = Field(default="viewer", pattern="^(owner|editor|viewer)$")
    display_name: str | None = None
    user_id: UUID | None = None


class MemberRolePatchIn(BaseModel):
    role: str = Field(pattern="^(owner|editor|viewer)$")


class MembersListOut(BaseModel):
    items: list[MemberOut]
    total: int
