"""Public config for the UI.

Reports what is actually enabled, never a secret. The UI must not claim a
protection that this endpoint says is off (brain/22_EDGE_SECURITY_CLOUDFLARE.md).
"""

from __future__ import annotations

from shutil import which

from fastapi import APIRouter

from app.core.config import get_settings
from app.services.edge import bundle_storage_backend, edge_status

router = APIRouter()

API_SLOTS = [
    "Gemini",
    "Groq",
    "OpenRouter",
    "Ollama",
    "GitHub",
    "Supabase",
    "Upstash",
    "Sentry",
    "Resend",
    "Vercel",
]
LLM_PROVIDERS = ["gemini", "groq", "openrouter", "ollama"]
SERVICE_SLOTS = ["github", "supabase", "upstash", "sentry", "resend", "vercel"]


@router.get("/meta/config")
async def meta_config() -> dict[str, object]:
    settings = get_settings()
    return {
        "app": settings.app_name,
        "version": settings.app_version,
        "env": settings.app_env,
        "demo_mode": settings.demo_mode,
        "features": {
            "auth": bool(settings.supabase_url and settings.supabase_anon_key),
            "database": settings.database_configured,
            "queue": bool(settings.upstash_redis_url),
            "inline_worker": settings.worker_inline,
            "turnstile": bool(settings.turnstile_site_key),
            "ai_gateway": bool(settings.cloudflare_ai_gateway_url),
            "r2": settings.r2_configured,
            "sentry": bool(settings.sentry_dsn),
            "rate_limits": settings.rate_limit_enabled,
        },
        "auth": {
            "provider": "supabase"
            if (settings.supabase_url and settings.supabase_anon_key)
            else "demo",
            "supabase_url": settings.supabase_url
            if (settings.supabase_url and settings.supabase_anon_key)
            else None,
            "supabase_anon_key": settings.supabase_anon_key
            if (settings.supabase_url and settings.supabase_anon_key)
            else None,
            "demo_mode": settings.demo_mode,
        },
        "providers": {
            "gemini": bool(settings.gemini_api_key),
            "groq": bool(settings.groq_api_key),
            "openrouter": bool(settings.openrouter_api_key),
            "ollama": settings.ollama_configured,
            "github": bool(settings.github_token),
        },
        "scanners": {
            "builtin_sast": True,
            "gitleaks": bool(which("gitleaks") or settings.gitleaks_path),
            "semgrep": bool(which("semgrep") or settings.semgrep_path),
            "trivy": bool(which("trivy") or which("docker")),
            "osv_scanner": bool(which("osv-scanner")),
            "trivy_mode": "binary"
            if which("trivy")
            else ("docker" if which("docker") else "not_configured"),
        },
        "limits": {
            "requests_per_minute": settings.rate_limit_per_minute,
            "runs_per_hour": settings.runs_per_hour,
            "imports_per_hour": settings.imports_per_hour,
        },
        "edge": edge_status(),
        "storage": bundle_storage_backend(),
        "llm": {
            "mode": settings.llm_mode,
            "live": settings.llm_live,
            "ollama_configured": settings.ollama_configured,
            "ollama_model": settings.ollama_model,
        },
        "api_slots": API_SLOTS,
        "llm_providers": LLM_PROVIDERS,
        "service_slots": SERVICE_SLOTS,
        "policy": "keys server-side only · allowlist · fallback · health-check",
    }


@router.get("/meta/edge")
async def meta_edge() -> dict[str, object]:
    """Edge-only view for the UI badges (brain/22 §9)."""
    return edge_status()
