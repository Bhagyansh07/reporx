"""Auth schemas for the zero-key demo sign-in."""

from __future__ import annotations

from uuid import UUID

from pydantic import BaseModel, Field


class DemoTokenIn(BaseModel):
    # A browser-generated, stable id. It scopes the demo workspace so a reload
    # keeps the same projects; it is not a credential and carries no secrets.
    client_id: str = Field(min_length=8, max_length=64, pattern=r"^[A-Za-z0-9._-]+$")
    display_name: str | None = Field(default=None, max_length=80)


class SessionUserOut(BaseModel):
    id: UUID
    email: str
    display_name: str | None = None
    tenant_id: UUID
    role: str
    demo: bool = True


class DemoTokenOut(BaseModel):
    access_token: str
    token_type: str = "bearer"  # noqa: S105 - OAuth label, not a secret
    expires_in: int
    demo: bool = True
    user: SessionUserOut
