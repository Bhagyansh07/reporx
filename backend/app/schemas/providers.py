"""Provider and API-mesh schemas (brain/07_API_CONTRACT.md §1, §5.1)."""

from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field, SecretStr, field_validator

ProviderKind = Literal["llm", "service"]
ProviderStatus = Literal["live", "configured", "mock", "down", "unconfigured"]
UsagePeriod = Literal["24h", "7d", "30d", "all"]


class ProviderOut(BaseModel):
    name: str
    kind: ProviderKind = "llm"
    models: list[str] = Field(default_factory=list)
    key_ref: str | None = None
    has_key: bool = False
    key_last4: str | None = None
    status: ProviderStatus
    fallback: str | None = None
    latency_ms: int | None = None
    last_call_at: datetime | None = None
    quota_used: int = 0
    quota_limit: int | None = None
    simulated: bool = True


class ProviderKeyIn(BaseModel):
    key: SecretStr
    label: str | None = Field(default=None, max_length=100)

    @field_validator("key")
    @classmethod
    def _key_length(cls, value: SecretStr) -> SecretStr:
        raw = value.get_secret_value()
        if not 8 <= len(raw) <= 4096:
            raise ValueError("key must be 8..4096 characters")
        return value


class ProviderKeyOut(BaseModel):
    provider: str
    has_key: bool
    key_last4: str | None = None
    status: ProviderStatus
    simulated: bool = True


class ProviderRevokeOut(BaseModel):
    provider: str
    revoked: bool
    has_key: bool = False
    status: ProviderStatus = "unconfigured"
    simulated: bool = True


class ProviderTestOut(BaseModel):
    ok: bool
    latency_ms: int = 0
    model: str | None = None
    note: str
    simulated: bool = True


class UsageModelOut(BaseModel):
    provider: str
    model: str
    tokens_in: int = 0
    tokens_out: int = 0
    cost_usd: float = 0.0
    calls: int = 0


class UsageOut(BaseModel):
    tokens_in: int = 0
    tokens_out: int = 0
    cost_usd: float = 0.0
    by_model: list[UsageModelOut] = Field(default_factory=list)
    period: str = "30d"
    simulated: bool = True


class ApiSlotOut(BaseModel):
    name: str
    purpose: str | None = None
    status: ProviderStatus
    fallback: str | None = None
    key_ref: str | None = None
    quota_used: int = 0
    quota_limit: int | None = None
    latency_ms: int | None = None
    last_call_at: datetime | None = None
    simulated: bool = True


class ApiTestOut(BaseModel):
    name: str
    ok: bool
    latency_ms: int = 0
    status_code: int | None = None
    note: str
    simulated: bool = True


class ApiActionOut(BaseModel):
    name: str
    status: ProviderStatus
    killed: bool = False
    restored: bool = False
    simulated: bool = True
