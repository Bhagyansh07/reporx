"""Real LLM completion with an honest fallback chain.

Providers are tried in order. With no key and no local Ollama the deterministic
template is used and every result says `simulated=True`. The router never logs a
key, never returns one, and skips a provider whose circuit is open.

Local (self-host):  Ollama at `OLLAMA_BASE_URL`, model `OLLAMA_MODEL`.
Cloud (SaaS):       Gemini / Groq / OpenRouter API keys (env or per-tenant vault).
"""

from __future__ import annotations

import json
import time
from dataclasses import dataclass
from typing import Any
from uuid import UUID

import httpx
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.errors import ApiError
from app.services.providers import (
    LLM_BY_NAME,
    TEMPLATE_PROVIDER,
    breaker,
    record_usage,
    template_completion,
)

PROVIDER_ORDER: tuple[str, ...] = ("ollama", "gemini", "groq", "openrouter", TEMPLATE_PROVIDER)
CLOUD_ORDER: tuple[str, ...] = ("gemini", "groq", "openrouter", TEMPLATE_PROVIDER)
MODES = {"auto", "cloud", "ollama", "template"}
MAX_PROMPT_CHARS = 24_000
_OLLAMA_PROBE_TTL = 30.0
_ollama_probe: tuple[float, bool] | None = None


@dataclass(frozen=True)
class LlmResult:
    text: str
    provider: str
    model: str
    latency_ms: int
    tokens_in: int
    tokens_out: int
    simulated: bool
    fallback_used: bool
    note: str | None = None

    def as_dict(self) -> dict[str, object]:
        return {
            "provider": self.provider,
            "model": self.model,
            "latency_ms": self.latency_ms,
            "tokens_in": self.tokens_in,
            "tokens_out": self.tokens_out,
            "simulated": self.simulated,
            "fallback_used": self.fallback_used,
        }


def _order(mode: str) -> tuple[str, ...]:
    if mode not in MODES:
        raise ApiError("VALIDATION", f"Unknown LLM mode: {mode}.", 422)
    if mode == "template":
        return (TEMPLATE_PROVIDER,)
    if mode == "ollama":
        return ("ollama", TEMPLATE_PROVIDER)
    if mode == "cloud":
        return CLOUD_ORDER
    return PROVIDER_ORDER


def _model_for(provider: str) -> str:
    settings = get_settings()
    if provider == "ollama":
        return settings.ollama_model
    spec = LLM_BY_NAME.get(provider)
    return spec.models[0] if spec else "unknown"


async def _ollama_reachable() -> bool:
    """Cache a short negative probe so keyless tests never stall."""
    global _ollama_probe
    settings = get_settings()
    now = time.monotonic()
    if _ollama_probe is not None and now - _ollama_probe[0] < _OLLAMA_PROBE_TTL:
        return _ollama_probe[1]
    ok = False
    if settings.ollama_base_url:
        try:
            async with httpx.AsyncClient(timeout=2.5) as client:
                response = await client.get(f"{settings.ollama_base_url.rstrip('/')}/api/tags")
                ok = response.status_code == 200
        except Exception:  # noqa: BLE001 - absence is expected on cloud/keyless
            ok = False
    _ollama_probe = (now, ok)
    return ok


def reset_llm_probe() -> None:
    global _ollama_probe
    _ollama_probe = None


async def _key_for(
    session: AsyncSession | None, *, tenant_id: UUID | None, provider: str
) -> str | None:
    settings = get_settings()
    spec = LLM_BY_NAME.get(provider)
    if spec is None or not spec.env_key:
        return None
    if session is not None and tenant_id is not None:
        from app.services.providers import _resolve_key  # noqa: PLC0415 - avoid cycle at import

        key, _note = await _resolve_key(session, tenant_id=tenant_id, spec=spec)
        if key:
            return key
    value = getattr(settings, spec.env_key, None)
    return str(value) if value else None


async def _call_ollama(
    prompt: str, *, system: str | None, max_tokens: int, temperature: float
) -> tuple[str, int, int]:
    settings = get_settings()
    payload: dict[str, Any] = {
        "model": settings.ollama_model,
        "prompt": prompt,
        "stream": False,
        "options": {"temperature": temperature, "num_predict": max_tokens},
    }
    if system:
        payload["system"] = system
    async with httpx.AsyncClient(timeout=settings.llm_timeout_seconds) as client:
        response = await client.post(
            f"{settings.ollama_base_url.rstrip('/')}/api/generate", json=payload
        )
    if response.status_code >= 400:
        raise RuntimeError(f"ollama HTTP {response.status_code}")
    data = response.json() if response.content else {}
    text = str(data.get("response") or "").strip()
    if not text:
        raise RuntimeError("ollama returned an empty response")
    return (
        text,
        int(data.get("prompt_eval_count") or 0),
        int(data.get("eval_count") or 0),
    )


async def _call_gemini(
    prompt: str, *, system: str | None, max_tokens: int, temperature: float
) -> tuple[str, int, int]:
    settings = get_settings()
    key = await _key_for(None, tenant_id=None, provider="gemini")
    key = key or settings.gemini_api_key
    if not key:
        raise RuntimeError("no key")
    model = _model_for("gemini")
    body: dict[str, Any] = {
        "contents": [{"role": "user", "parts": [{"text": prompt}]}],
        "generationConfig": {"temperature": temperature, "maxOutputTokens": max_tokens},
    }
    if system:
        body["systemInstruction"] = {"parts": [{"text": system}]}
    async with httpx.AsyncClient(timeout=settings.llm_timeout_seconds) as client:
        response = await client.post(
            f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent",
            params={"key": key},
            json=body,
        )
    if response.status_code >= 400:
        raise RuntimeError(f"gemini HTTP {response.status_code}")
    data = response.json()
    candidates = data.get("candidates") or []
    if not candidates:
        raise RuntimeError("gemini returned no candidates")
    parts = (((candidates[0] or {}).get("content") or {}).get("parts")) or []
    text = "".join(str(part.get("text") or "") for part in parts if isinstance(part, dict)).strip()
    if not text:
        raise RuntimeError("gemini returned an empty response")
    usage = data.get("usageMetadata") or {}
    return (
        text,
        int(usage.get("promptTokenCount") or 0),
        int(usage.get("candidatesTokenCount") or 0),
    )


async def _call_openai_compatible(
    provider: str, prompt: str, *, system: str | None, max_tokens: int, temperature: float
) -> tuple[str, int, int]:
    settings = get_settings()
    key = await _key_for(None, tenant_id=None, provider=provider)
    if not key:
        raise RuntimeError("no key")
    base = {
        "groq": "https://api.groq.com/openai/v1",
        "openrouter": "https://openrouter.ai/api/v1",
    }[provider]
    messages: list[dict[str, str]] = []
    if system:
        messages.append({"role": "system", "content": system})
    messages.append({"role": "user", "content": prompt})
    body: dict[str, Any] = {
        "model": _model_for(provider),
        "messages": messages,
        "temperature": temperature,
        "max_tokens": max_tokens,
    }
    headers = {"Authorization": f"Bearer {key}"}
    if provider == "openrouter":
        headers["HTTP-Referer"] = "https://reporx.app"
        headers["X-Title"] = "RepoRx"
    async with httpx.AsyncClient(timeout=settings.llm_timeout_seconds) as client:
        response = await client.post(f"{base}/chat/completions", headers=headers, json=body)
    if response.status_code >= 400:
        raise RuntimeError(f"{provider} HTTP {response.status_code}")
    data = response.json()
    choices = data.get("choices") or []
    if not choices:
        raise RuntimeError(f"{provider} returned no choices")
    text = str(((choices[0] or {}).get("message") or {}).get("content") or "").strip()
    if not text:
        raise RuntimeError(f"{provider} returned an empty response")
    usage = data.get("usage") or {}
    return (
        text,
        int(usage.get("prompt_tokens") or 0),
        int(usage.get("completion_tokens") or 0),
    )


async def complete(
    session: AsyncSession | None,
    *,
    tenant_id: UUID | None,
    prompt: str,
    system: str | None = None,
    tier: str = "fast",
    max_tokens: int | None = None,
    temperature: float = 0.2,
    run_id: UUID | None = None,
    provider_mode: str = "auto",
) -> LlmResult:
    """Call an available configured provider, constrained by the request mode."""
    settings = get_settings()
    clean = prompt.strip()[:MAX_PROMPT_CHARS]
    if not clean:
        raise ApiError("VALIDATION", "Prompt is required.", 422)
    limit = max(32, min(max_tokens or settings.llm_max_tokens, 8192))

    if not settings.llm_live:
        return LlmResult(
            text=template_completion(clean),
            provider=TEMPLATE_PROVIDER,
            model="template",
            latency_ms=0,
            tokens_in=0,
            tokens_out=0,
            simulated=True,
            fallback_used=True,
            note="LLM_LIVE is disabled.",
        )

    order = _order(settings.llm_mode)
    if provider_mode != "auto":
        requested = _order(provider_mode)
        order = tuple(provider for provider in order if provider in requested)
    attempted: list[str] = []
    for provider in order:
        if provider == TEMPLATE_PROVIDER:
            continue
        if breaker.is_open(provider):
            continue
        if provider == "ollama":
            if not await _ollama_reachable():
                continue
            caller = lambda: _call_ollama(  # noqa: E731 - tiny adapter
                clean, system=system, max_tokens=limit, temperature=temperature
            )
            model = _model_for(provider)
        elif provider == "gemini":
            key = await _key_for(session, tenant_id=tenant_id, provider=provider)
            if not key:
                continue
            caller = lambda p=provider: _call_gemini(  # noqa: E731
                clean, system=system, max_tokens=limit, temperature=temperature
            )
            model = _model_for(provider)
        else:
            key = await _key_for(session, tenant_id=tenant_id, provider=provider)
            if not key:
                continue
            caller = lambda p=provider: _call_openai_compatible(  # noqa: E731
                p, clean, system=system, max_tokens=limit, temperature=temperature
            )
            model = _model_for(provider)

        attempted.append(provider)
        started = time.perf_counter()
        try:
            text, tokens_in, tokens_out = await caller()
        except Exception:  # noqa: BLE001 - never echo provider payloads
            breaker.record_failure(provider)
            await _safe_record(
                session,
                tenant_id=tenant_id,
                provider=provider,
                model=model,
                latency_ms=int((time.perf_counter() - started) * 1000),
                ok=False,
                run_id=run_id,
            )
            continue
        latency_ms = max(1, int((time.perf_counter() - started) * 1000))
        breaker.record_success(provider)
        await _safe_record(
            session,
            tenant_id=tenant_id,
            provider=provider,
            model=model,
            tokens_in=tokens_in,
            tokens_out=tokens_out,
            latency_ms=latency_ms,
            ok=True,
            run_id=run_id,
        )
        return LlmResult(
            text=text,
            provider=provider,
            model=model,
            latency_ms=latency_ms,
            tokens_in=tokens_in,
            tokens_out=tokens_out,
            simulated=False,
            fallback_used=False,
        )

    note = "No live provider available; deterministic template used."
    if attempted:
        note = f"Providers failed ({', '.join(attempted)}); deterministic template used."
    return LlmResult(
        text=template_completion(clean),
        provider=TEMPLATE_PROVIDER,
        model="template",
        latency_ms=0,
        tokens_in=0,
        tokens_out=0,
        simulated=True,
        fallback_used=bool(attempted),
        note=note,
    )


async def _safe_record(
    session: AsyncSession | None,
    *,
    tenant_id: UUID | None,
    provider: str,
    model: str,
    tokens_in: int = 0,
    tokens_out: int = 0,
    latency_ms: int = 0,
    ok: bool = True,
    run_id: UUID | None = None,
) -> None:
    if session is None or tenant_id is None:
        return
    try:
        await record_usage(
            session,
            tenant_id=tenant_id,
            provider=provider,
            model=model,
            tokens_in=tokens_in,
            tokens_out=tokens_out,
            latency_ms=latency_ms,
            ok=ok,
            run_id=run_id,
        )
    except Exception:  # noqa: BLE001 - a ledger failure must not break generation
        return


def parse_json_object(text: str) -> dict[str, Any] | None:
    clean = text.strip()
    if clean.startswith("```"):
        clean = clean.split("\n", 1)[-1] if "\n" in clean else clean
        if clean.endswith("```"):
            clean = clean[:-3]
        clean = clean.strip()
    start = clean.find("{")
    end = clean.rfind("}")
    if start < 0 or end <= start:
        return None
    try:
        value = json.loads(clean[start : end + 1])
    except json.JSONDecodeError:
        return None
    return value if isinstance(value, dict) else None


async def complete_json(
    session: AsyncSession | None,
    *,
    tenant_id: UUID | None,
    prompt: str,
    system: str | None = None,
    max_tokens: int | None = None,
    temperature: float = 0.1,
    run_id: UUID | None = None,
) -> tuple[dict[str, Any] | None, LlmResult]:
    result = await complete(
        session,
        tenant_id=tenant_id,
        prompt=prompt,
        system=system,
        max_tokens=max_tokens,
        temperature=temperature,
        run_id=run_id,
    )
    return parse_json_object(result.text), result


__all__ = [
    "LlmResult",
    "complete",
    "complete_json",
    "parse_json_object",
    "reset_llm_probe",
]
