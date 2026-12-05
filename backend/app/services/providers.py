"""Provider registry, API mesh, usage ledger and the LLM router.

Everything works keyless. Without a key a provider reports `mock`/`unconfigured`
and health checks are clearly labelled simulated. A local Ollama endpoint that
the operator configured is real even in demo mode, so it reports `configured`
until a probe succeeds. Key material is encrypted with `PROVIDER_KEY_SECRET` and
never returned; only `key_last4` leaves the database. Cloud probes run only when
demo mode is off (brain/10_SECURITY.md, brain/05_DATA_SOURCES.md).
"""

from __future__ import annotations

import time
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from typing import Any
from uuid import UUID

import httpx
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.crypto import decrypt_secret, encrypt_secret, key_last4
from app.core.errors import ApiError
from app.models.provider import ApiCall, ApiSlot, LlmUsage, ProviderKey

LLM_TIERS = ("fast", "strong")
FAST_TIER: tuple[str, ...] = ("gemini", "groq", "openrouter", "ollama", "template")
STRONG_TIER: tuple[str, ...] = ("gemini", "openrouter", "ollama", "template")
TEMPLATE_PROVIDER = "template"
PROBE_TIMEOUT_SECONDS = 8.0

# Approximate USD per 1K tokens, used only for the in-app cost meter. Free-tier
# calls are recorded as 0 by the caller when the provider did not bill.
COST_PER_1K: dict[str, tuple[Decimal, Decimal]] = {
    "gemini-2.0-flash": (Decimal("0.0001"), Decimal("0.0004")),
    "gemini-1.5-pro": (Decimal("0.00125"), Decimal("0.005")),
    "llama-3.3-70b-versatile": (Decimal("0.00059"), Decimal("0.00079")),
    "llama-3.1-8b-instant": (Decimal("0.00005"), Decimal("0.00008")),
}
_PROVIDER_RATES: dict[str, str] = {
    "gemini": "gemini-2.0-flash",
    "groq": "llama-3.3-70b-versatile",
}


@dataclass(frozen=True)
class LlmSpec:
    name: str
    models: tuple[str, ...]
    fallback: str
    env_key: str


LLM_SPECS: tuple[LlmSpec, ...] = (
    LlmSpec(
        name="gemini",
        models=("gemini-2.0-flash", "gemini-1.5-pro"),
        fallback="groq",
        env_key="gemini_api_key",
    ),
    LlmSpec(
        name="groq",
        models=("llama-3.3-70b-versatile", "llama-3.1-8b-instant"),
        fallback="openrouter",
        env_key="groq_api_key",
    ),
    LlmSpec(
        name="openrouter",
        models=("openrouter/auto",),
        fallback="ollama",
        env_key="openrouter_api_key",
    ),
    LlmSpec(name="ollama", models=("llama3.2",), fallback="template", env_key=""),
)
LLM_BY_NAME = {spec.name: spec for spec in LLM_SPECS}


@dataclass(frozen=True)
class ServiceSpec:
    name: str
    purpose: str
    fallback: str
    quota_limit: int | None
    env_attr: str | None


SERVICE_SPECS: tuple[ServiceSpec, ...] = (
    ServiceSpec("github", "repo import", "manual ZIP", 5_000, "github_token"),
    ServiceSpec("supabase", "database, auth, storage", "read-only demo", 50_000, "supabase_url"),
    ServiceSpec("upstash", "queue, rate limit", "in-memory queue", 500_000, "upstash_redis_url"),
    ServiceSpec("sentry", "errors, traces", "log only", 5_000, "sentry_dsn"),
    ServiceSpec("resend", "build-complete email", "skip email", 3_000, "resend_api_key"),
    ServiceSpec("vercel", "preview deploy", "skip preview", 100, "vercel_token"),
)
SERVICE_BY_NAME = {spec.name: spec for spec in SERVICE_SPECS}


class CircuitBreaker:
    """5 failures in 2 minutes open the provider for 5 minutes."""

    def __init__(
        self,
        *,
        threshold: int = 5,
        window_seconds: float = 120.0,
        cooldown_seconds: float = 300.0,
    ) -> None:
        self.threshold = threshold
        self.window_seconds = window_seconds
        self.cooldown_seconds = cooldown_seconds
        self._failures: dict[str, list[float]] = {}
        self._open_until: dict[str, float] = {}

    def _recent(self, name: str, now: float) -> list[float]:
        cutoff = now - self.window_seconds
        recent = [stamp for stamp in self._failures.get(name, []) if stamp >= cutoff]
        if recent:
            self._failures[name] = recent
        else:
            self._failures.pop(name, None)
        return recent

    def is_open(self, name: str, *, now: float | None = None) -> bool:
        moment = time.time() if now is None else now
        expires = self._open_until.get(name)
        if expires is None:
            return False
        if expires > moment:
            return True
        self._open_until.pop(name, None)
        self._failures.pop(name, None)
        return False

    def record_failure(self, name: str, *, now: float | None = None) -> None:
        moment = time.time() if now is None else now
        recent = self._recent(name, moment)
        recent.append(moment)
        self._failures[name] = recent
        if len(recent) >= self.threshold:
            self._open_until[name] = moment + self.cooldown_seconds

    def record_success(self, name: str) -> None:
        self._failures.pop(name, None)
        self._open_until.pop(name, None)

    def reset(self) -> None:
        self._failures.clear()
        self._open_until.clear()


breaker = CircuitBreaker()


def reset_breaker() -> None:
    breaker.reset()


def choose_tier(*, files_touched: int = 0, prior_failures: int = 0) -> str:
    """Escalate to the strong tier for multi-file work or repeated failures."""
    return "strong" if files_touched >= 3 or prior_failures >= 2 else "fast"


def resolve_chain(
    tier: str = "fast",
    *,
    circuit: CircuitBreaker | None = None,
    now: float | None = None,
) -> list[str]:
    """Fallback chain with open providers removed; template is always last."""
    if tier not in LLM_TIERS:
        raise ValueError(f"unknown tier: {tier}")
    circuit = circuit or breaker
    base = FAST_TIER if tier == "fast" else STRONG_TIER
    chain = [
        name for name in base if name == TEMPLATE_PROVIDER or not circuit.is_open(name, now=now)
    ]
    if TEMPLATE_PROVIDER not in chain:
        chain.append(TEMPLATE_PROVIDER)
    return chain


def template_completion(prompt: str) -> str:
    """Deterministic fallback text. The demo never depends on a provider."""
    text = " ".join(prompt.split())
    return f"Template response (no provider called): {text[:280]}"


# --- crypto / keys ------------------------------------------------------


def _spec(name: str) -> LlmSpec:
    spec = LLM_BY_NAME.get(name.strip().lower())
    if spec is None:
        raise ApiError("NOT_FOUND", f"Unknown LLM provider: {name}.", 404)
    return spec


def _require_provider_secret() -> str:
    secret = get_settings().provider_key_secret
    if not secret:
        raise ApiError(
            "SERVICE_UNAVAILABLE",
            "Provider key storage is not configured (PROVIDER_KEY_SECRET).",
            503,
        )
    return secret


async def _key_row(session: AsyncSession, *, tenant_id: UUID, provider: str) -> ProviderKey | None:
    return await session.scalar(
        select(ProviderKey).where(
            ProviderKey.tenant_id == tenant_id,
            ProviderKey.provider == provider,
        )
    )


def _llm_status(spec: LlmSpec, row: ProviderKey | None, *, now: float) -> str:
    settings = get_settings()
    if breaker.is_open(spec.name, now=now):
        return "down"
    if spec.name == "ollama":
        if not settings.ollama_configured:
            return "unconfigured"
        # Demo mode keeps cloud providers labelled "mock", but a local endpoint
        # is real; "configured" means set but not yet probed.
        return "configured" if settings.demo_mode else "live"
    if row is not None and row.status == "error":
        return "down"
    if row is None or row.status != "active":
        return "mock" if settings.demo_mode else "unconfigured"
    return "live"


async def _usage_by_provider(
    session: AsyncSession, *, tenant_id: UUID
) -> dict[str, dict[str, Any]]:
    rows = await session.execute(
        select(
            LlmUsage.provider,
            func.count(LlmUsage.id),
            func.max(LlmUsage.created_at),
            func.avg(LlmUsage.latency_ms),
        )
        .where(LlmUsage.tenant_id == tenant_id)
        .group_by(LlmUsage.provider)
    )
    summary: dict[str, dict[str, Any]] = {}
    for provider, calls, last_at, latency in rows.all():
        summary[str(provider)] = {
            "calls": int(calls or 0),
            "last_call_at": last_at,
            "latency_ms": int(latency) if latency is not None else None,
        }
    return summary


async def list_providers(
    session: AsyncSession | None, *, tenant_id: UUID, now: float | None = None
) -> list[dict[str, Any]]:
    settings = get_settings()
    moment = time.time() if now is None else now
    key_rows: dict[str, ProviderKey] = {}
    usage: dict[str, dict[str, Any]] = {}
    if session is not None:
        result = await session.execute(
            select(ProviderKey).where(ProviderKey.tenant_id == tenant_id)
        )
        key_rows = {row.provider: row for row in result.scalars().all()}
        usage = await _usage_by_provider(session, tenant_id=tenant_id)

    providers: list[dict[str, Any]] = []
    for spec in LLM_SPECS:
        row = key_rows.get(spec.name)
        has_key = bool(row is not None and row.status == "active")
        key_ref: str | None = None
        if spec.name == "ollama" and settings.ollama_configured:
            key_ref = "local://ollama"
        elif has_key:
            key_ref = f"vault://providers/{spec.name}"
        status = _llm_status(spec, row, now=moment)
        provider_usage = usage.get(spec.name, {})
        providers.append(
            {
                "name": spec.name,
                "kind": "llm",
                "models": list(spec.models),
                "key_ref": key_ref,
                "has_key": has_key,
                "key_last4": row.key_last4 if row is not None and has_key else None,
                "status": status,
                "fallback": spec.fallback,
                "latency_ms": provider_usage.get("latency_ms"),
                "last_call_at": provider_usage.get("last_call_at"),
                "quota_used": int(provider_usage.get("calls", 0)),
                "quota_limit": None,
                "simulated": settings.demo_mode
                and not (spec.name == "ollama" and settings.ollama_configured),
            }
        )
    return providers


async def store_provider_key(
    session: AsyncSession,
    *,
    tenant_id: UUID,
    provider: str,
    key: str,
    label: str | None = None,
) -> ProviderKey:
    spec = _spec(provider)
    if spec.name == "ollama":
        raise ApiError(
            "VALIDATION",
            "ollama runs locally and does not use an API key.",
            422,
        )
    secret = _require_provider_secret()
    clean = key.strip()
    if not 8 <= len(clean) <= 4096:
        raise ApiError("VALIDATION", "key must be 8..4096 characters.", 422)

    row = await _key_row(session, tenant_id=tenant_id, provider=spec.name)
    ciphertext = encrypt_secret(clean, secret)
    last4 = key_last4(clean)
    if row is None:
        row = ProviderKey(
            id=uuid.uuid4(),
            tenant_id=tenant_id,
            provider=spec.name,
            key_ciphertext=ciphertext,
            key_last4=last4,
            label=label,
            status="active",
        )
        session.add(row)
    else:
        row.key_ciphertext = ciphertext
        row.key_last4 = last4
        row.label = label
        row.status = "active"
    await session.flush()
    breaker.record_success(spec.name)
    return row


async def revoke_provider_key(session: AsyncSession, *, tenant_id: UUID, provider: str) -> bool:
    spec = _spec(provider)
    row = await _key_row(session, tenant_id=tenant_id, provider=spec.name)
    if row is None:
        return False
    await session.delete(row)
    await session.flush()
    breaker.record_success(spec.name)
    return True


async def _resolve_key(
    session: AsyncSession | None, *, tenant_id: UUID, spec: LlmSpec
) -> tuple[str | None, str | None]:
    """Return (key, note). The note explains a key that cannot be used."""
    settings = get_settings()
    if session is not None:
        row = await _key_row(session, tenant_id=tenant_id, provider=spec.name)
        if row is not None and row.status == "active":
            try:
                return decrypt_secret(row.key_ciphertext, _require_provider_secret()), None
            except (ApiError, ValueError):
                return None, "Stored key cannot be decrypted; check PROVIDER_KEY_SECRET."
    if spec.env_key:
        value = getattr(settings, spec.env_key, None)
        if value:
            return str(value), None
    return None, None


async def probe_llm(name: str, key: str | None) -> tuple[bool, int | None, str]:
    """Probe a provider without ever logging the key or a URL carrying it."""
    settings = get_settings()
    try:
        async with httpx.AsyncClient(timeout=PROBE_TIMEOUT_SECONDS) as client:
            if name == "gemini":
                response = await client.get(
                    "https://generativelanguage.googleapis.com/v1beta/models",
                    params={"key": key or ""},
                )
            elif name == "groq":
                response = await client.get(
                    "https://api.groq.com/openai/v1/models",
                    headers={"Authorization": f"Bearer {key or ''}"},
                )
            elif name == "openrouter":
                response = await client.get(
                    "https://openrouter.ai/api/v1/models",
                    headers={"Authorization": f"Bearer {key or ''}"},
                )
            elif name == "ollama":
                response = await client.get(f"{settings.ollama_base_url.rstrip('/')}/api/tags")
            else:
                return False, None, "Unknown provider."
    except Exception as exc:  # noqa: BLE001 - request details may contain the key
        return False, None, f"Network error ({type(exc).__name__})."
    ok = 200 <= response.status_code < 300
    note = "Reachable." if ok else f"HTTP {response.status_code}."
    return ok, response.status_code, note


async def test_provider(
    session: AsyncSession | None, *, tenant_id: UUID, provider: str
) -> dict[str, Any]:
    spec = _spec(provider)
    settings = get_settings()
    model = spec.models[0] if spec.models else None
    if breaker.is_open(spec.name):
        return {
            "ok": False,
            "latency_ms": 0,
            "model": model,
            "note": "Circuit open; the fallback chain will be used.",
            "simulated": settings.demo_mode,
        }

    key, key_note = await _resolve_key(session, tenant_id=tenant_id, spec=spec)
    local_ollama = spec.name == "ollama" and settings.ollama_configured
    if settings.demo_mode and not local_ollama:
        breaker.record_success(spec.name)
        note = key_note or "Demo mode: simulated health check; no external call made."
        if spec.name != "ollama" and key is None and not key_note:
            note = "Demo mode: no key configured; simulated provider check."
        return {
            "ok": True,
            "latency_ms": 1,
            "model": model,
            "note": note,
            "simulated": True,
        }

    if key_note:
        return {
            "ok": False,
            "latency_ms": 0,
            "model": model,
            "note": key_note,
            "simulated": False,
        }
    if spec.name != "ollama" and not key:
        return {
            "ok": False,
            "latency_ms": 0,
            "model": model,
            "note": f"No API key configured for {spec.name}.",
            "simulated": False,
        }

    started = time.perf_counter()
    ok, status_code, note = await probe_llm(spec.name, key)
    latency_ms = max(1, int((time.perf_counter() - started) * 1000))
    if ok:
        breaker.record_success(spec.name)
    else:
        breaker.record_failure(spec.name)
    return {
        "ok": ok,
        "latency_ms": latency_ms,
        "model": model,
        "note": note,
        "simulated": False,
    }


# --- API mesh -----------------------------------------------------------


def _service_configured(spec: ServiceSpec) -> bool:
    if not spec.env_attr:
        return False
    return bool(getattr(get_settings(), spec.env_attr, None))


def _slot_status(spec: ServiceSpec, row: ApiSlot | None) -> str:
    settings = get_settings()
    if row is not None and row.status == "down":
        return "down"
    if _service_configured(spec):
        return "live"
    return "mock" if settings.demo_mode else "unconfigured"


async def _slot_row(session: AsyncSession, *, tenant_id: UUID, name: str) -> ApiSlot | None:
    return await session.scalar(
        select(ApiSlot).where(
            ApiSlot.tenant_id == tenant_id,
            ApiSlot.name == name,
        )
    )


async def list_api_slots(session: AsyncSession | None, *, tenant_id: UUID) -> list[dict[str, Any]]:
    settings = get_settings()
    rows: dict[str, ApiSlot] = {}
    if session is not None:
        result = await session.execute(select(ApiSlot).where(ApiSlot.tenant_id == tenant_id))
        rows = {row.name: row for row in result.scalars().all()}

    slots: list[dict[str, Any]] = []
    for spec in SERVICE_SPECS:
        row = rows.get(spec.name)
        configured = _service_configured(spec)
        slots.append(
            {
                "name": spec.name,
                "purpose": spec.purpose,
                "status": _slot_status(spec, row),
                "fallback": spec.fallback,
                "key_ref": (
                    row.key_ref
                    if row is not None and row.key_ref
                    else (f"vault://apis/{spec.name}" if configured else None)
                ),
                "quota_used": int(row.quota_used) if row is not None else 0,
                "quota_limit": spec.quota_limit,
                "latency_ms": row.latency_ms if row is not None else None,
                "last_call_at": row.last_call_at if row is not None else None,
                "simulated": settings.demo_mode,
            }
        )
    return slots


def _service_spec(name: str) -> ServiceSpec:
    spec = SERVICE_BY_NAME.get(name.strip().lower())
    if spec is None:
        raise ApiError("NOT_FOUND", f"Unknown API slot: {name}.", 404)
    return spec


async def _ensure_slot(session: AsyncSession, *, tenant_id: UUID, spec: ServiceSpec) -> ApiSlot:
    row = await _slot_row(session, tenant_id=tenant_id, name=spec.name)
    if row is not None:
        return row
    row = ApiSlot(
        id=uuid.uuid4(),
        tenant_id=tenant_id,
        name=spec.name,
        purpose=spec.purpose,
        status=_slot_status(spec, None),
        key_ref=f"vault://apis/{spec.name}" if _service_configured(spec) else None,
        fallback=spec.fallback,
        quota_used=0,
        quota_limit=spec.quota_limit,
        latency_ms=None,
        last_call_at=None,
    )
    session.add(row)
    await session.flush()
    return row


async def kill_slot(session: AsyncSession, *, tenant_id: UUID, name: str) -> dict[str, Any]:
    spec = _service_spec(name)
    row = await _ensure_slot(session, tenant_id=tenant_id, spec=spec)
    row.status = "down"
    await session.flush()
    return {
        "name": spec.name,
        "status": "down",
        "killed": True,
        "restored": False,
        "simulated": get_settings().demo_mode,
    }


async def restore_slot(session: AsyncSession, *, tenant_id: UUID, name: str) -> dict[str, Any]:
    spec = _service_spec(name)
    row = await _ensure_slot(session, tenant_id=tenant_id, spec=spec)
    status = _slot_status(spec, None)
    row.status = status
    await session.flush()
    return {
        "name": spec.name,
        "status": status,
        "killed": False,
        "restored": True,
        "simulated": get_settings().demo_mode,
    }


async def probe_service(name: str) -> tuple[bool, int | None, str, bool]:
    """Return (ok, status_code, note, simulated)."""
    settings = get_settings()
    headers: dict[str, str] = {"User-Agent": "RepoRx/0.1"}
    try:
        async with httpx.AsyncClient(timeout=PROBE_TIMEOUT_SECONDS) as client:
            if name == "github":
                if settings.github_token:
                    headers["Authorization"] = f"Bearer {settings.github_token}"
                response = await client.get("https://api.github.com/rate_limit", headers=headers)
            elif name == "supabase":
                if not settings.supabase_url:
                    return False, None, "Supabase URL is not configured.", False
                response = await client.get(
                    f"{settings.supabase_url.rstrip('/')}/auth/v1/health", headers=headers
                )
            elif name == "upstash":
                if not settings.upstash_redis_url:
                    return False, None, "Upstash URL is not configured.", False
                if settings.upstash_redis_token:
                    headers["Authorization"] = f"Bearer {settings.upstash_redis_token}"
                response = await client.get(
                    f"{settings.upstash_redis_url.rstrip('/')}/ping", headers=headers
                )
            elif name == "resend":
                if not settings.resend_api_key:
                    return False, None, "Resend key is not configured.", False
                headers["Authorization"] = f"Bearer {settings.resend_api_key}"
                response = await client.get("https://api.resend.com/domains", headers=headers)
            elif name == "vercel":
                if not settings.vercel_token:
                    return False, None, "Vercel token is not configured.", False
                headers["Authorization"] = f"Bearer {settings.vercel_token}"
                response = await client.get("https://api.vercel.com/v2/user", headers=headers)
            elif name == "sentry":
                # A Sentry DSN is write-only; there is no safe health probe.
                return True, None, "Sentry DSN is write-only; no live probe.", True
            else:
                return False, None, "Unknown API slot.", False
    except Exception as exc:  # noqa: BLE001 - never echo a request that may carry a token
        return False, None, f"Network error ({type(exc).__name__}).", False

    ok = 200 <= response.status_code < 300
    return ok, response.status_code, "Reachable." if ok else f"HTTP {response.status_code}.", False


async def test_slot(session: AsyncSession | None, *, tenant_id: UUID, name: str) -> dict[str, Any]:
    spec = _service_spec(name)
    settings = get_settings()
    row = (
        await _slot_row(session, tenant_id=tenant_id, name=spec.name)
        if session is not None
        else None
    )
    if row is not None and row.status == "down":
        return {
            "name": spec.name,
            "ok": False,
            "latency_ms": 0,
            "status_code": None,
            "note": f"Slot is killed; fallback '{spec.fallback}' is active.",
            "simulated": settings.demo_mode,
        }

    if settings.demo_mode:
        ok, status_code, note, simulated = (
            True,
            None,
            "Demo mode: simulated health check; no external call made.",
            True,
        )
        latency_ms = 1
    else:
        started = time.perf_counter()
        ok, status_code, note, simulated = await probe_service(spec.name)
        latency_ms = max(1, int((time.perf_counter() - started) * 1000))

    if session is not None:
        row = await _ensure_slot(session, tenant_id=tenant_id, spec=spec)
        row.quota_used = int(row.quota_used or 0) + 1
        row.latency_ms = latency_ms
        row.last_call_at = datetime.now(UTC)
        if not simulated:
            row.status = "live" if ok else "down"
        session.add(
            ApiCall(
                tenant_id=tenant_id,
                slot_name=spec.name,
                ok=ok,
                status_code=status_code,
                latency_ms=latency_ms,
                tokens=None,
                redacted_error=None if ok else note,
            )
        )
        await session.flush()

    return {
        "name": spec.name,
        "ok": ok,
        "latency_ms": latency_ms,
        "status_code": status_code,
        "note": note,
        "simulated": simulated,
    }


# --- usage ledger -------------------------------------------------------


def estimate_cost(provider: str, model: str, tokens_in: int, tokens_out: int) -> Decimal:
    rate = COST_PER_1K.get(model)
    if rate is None:
        fallback = _PROVIDER_RATES.get(provider)
        rate = COST_PER_1K.get(fallback) if fallback else None
    if rate is None:
        return Decimal("0.0000")
    input_rate, output_rate = rate
    cost = (Decimal(max(tokens_in, 0)) / Decimal(1000)) * input_rate
    cost += (Decimal(max(tokens_out, 0)) / Decimal(1000)) * output_rate
    return cost.quantize(Decimal("0.0001"))


async def record_usage(
    session: AsyncSession,
    *,
    tenant_id: UUID,
    provider: str,
    model: str,
    tokens_in: int = 0,
    tokens_out: int = 0,
    latency_ms: int = 0,
    ok: bool = True,
    run_id: UUID | None = None,
    cost_usd: Decimal | None = None,
) -> LlmUsage:
    row = LlmUsage(
        tenant_id=tenant_id,
        run_id=run_id,
        provider=provider,
        model=model,
        tokens_in=max(tokens_in, 0),
        tokens_out=max(tokens_out, 0),
        cost_usd=cost_usd
        if cost_usd is not None
        else estimate_cost(provider, model, tokens_in, tokens_out),
        latency_ms=max(latency_ms, 0),
        ok=ok,
    )
    session.add(row)
    await session.flush()
    return row


def _period_start(period: str, *, now: datetime) -> datetime | None:
    if period == "24h":
        return now - timedelta(hours=24)
    if period == "7d":
        return now - timedelta(days=7)
    if period == "30d":
        return now - timedelta(days=30)
    return None


async def usage_summary(
    session: AsyncSession | None,
    *,
    tenant_id: UUID,
    period: str = "30d",
    now: datetime | None = None,
) -> dict[str, Any]:
    settings = get_settings()
    moment = now or datetime.now(UTC)
    if period not in {"24h", "7d", "30d", "all"}:
        raise ApiError("VALIDATION", "period must be 24h, 7d, 30d or all.", 422)
    if session is None:
        return {
            "tokens_in": 0,
            "tokens_out": 0,
            "cost_usd": 0.0,
            "by_model": [],
            "period": period,
            "simulated": settings.demo_mode,
        }

    statement = (
        select(
            LlmUsage.provider,
            LlmUsage.model,
            func.coalesce(func.sum(LlmUsage.tokens_in), 0),
            func.coalesce(func.sum(LlmUsage.tokens_out), 0),
            func.coalesce(func.sum(LlmUsage.cost_usd), 0),
            func.count(LlmUsage.id),
        )
        .where(LlmUsage.tenant_id == tenant_id)
        .group_by(LlmUsage.provider, LlmUsage.model)
    )
    start = _period_start(period, now=moment)
    if start is not None:
        statement = statement.where(LlmUsage.created_at >= start)

    result = await session.execute(statement)
    by_model: list[dict[str, Any]] = []
    tokens_in = tokens_out = calls = 0
    cost = Decimal("0")
    for provider, model, sum_in, sum_out, sum_cost, count in result.all():
        by_model.append(
            {
                "provider": str(provider),
                "model": str(model),
                "tokens_in": int(sum_in or 0),
                "tokens_out": int(sum_out or 0),
                "cost_usd": float(sum_cost or 0),
                "calls": int(count or 0),
            }
        )
        tokens_in += int(sum_in or 0)
        tokens_out += int(sum_out or 0)
        calls += int(count or 0)
        cost += Decimal(str(sum_cost or 0))
    by_model.sort(key=lambda item: (-item["cost_usd"], -item["tokens_in"], item["model"]))
    return {
        "tokens_in": tokens_in,
        "tokens_out": tokens_out,
        "cost_usd": float(cost.quantize(Decimal("0.0001"))),
        "by_model": by_model,
        "period": period,
        "simulated": settings.demo_mode,
    }


__all__ = [
    "FAST_TIER",
    "LLM_SPECS",
    "SERVICE_SPECS",
    "STRONG_TIER",
    "CircuitBreaker",
    "breaker",
    "choose_tier",
    "estimate_cost",
    "kill_slot",
    "list_api_slots",
    "list_providers",
    "probe_llm",
    "probe_service",
    "record_usage",
    "reset_breaker",
    "resolve_chain",
    "restore_slot",
    "revoke_provider_key",
    "store_provider_key",
    "template_completion",
    "test_provider",
    "test_slot",
    "usage_summary",
]
