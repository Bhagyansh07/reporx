"""Platform-admin schemas (brain/07_API_CONTRACT.md §1)."""

from __future__ import annotations

from datetime import datetime
from uuid import UUID

from pydantic import BaseModel


class AdminTenantOut(BaseModel):
    id: UUID
    name: str
    plan: str
    created_at: datetime | None = None
    members: int


class AdminTenantsOut(BaseModel):
    items: list[AdminTenantOut]
    total: int
    scoped: bool
    simulated: bool
