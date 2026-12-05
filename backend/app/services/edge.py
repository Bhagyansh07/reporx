"""Edge security helpers: Turnstile, AI Gateway, R2 and admin gating.

Every function here is runtime-optional (brain/22_EDGE_SECURITY_CLOUDFLARE.md
§9). With no Cloudflare configuration the app keeps working and the status
payload says plainly that the layer is off. Nothing is faked as "enabled".
"""

from __future__ import annotations

import time
from typing import Any

import httpx

from app.core.config import get_settings
from app.core.errors import ApiError

TURNSTILE_VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify"
TURNSTILE_TIMEOUT_SECONDS = 5.0


def edge_status() -> dict[str, Any]:
    """Describe the edge layer from server config only.

    WAF/bot/cache rules live in the Cloudflare dashboard and cannot be proven
    from process env, so the payload separates `configured` (known here) from
    `verified` (must be captured as evidence in the report).
    """
    settings = get_settings()
    turnstile_configured = bool(settings.turnstile_secret)
    gateway_configured = bool(settings.cloudflare_ai_gateway_url)
    r2_configured = settings.r2_configured
    return {
        "mode": "demo" if settings.demo_mode else settings.app_env,
        "turnstile": {
            "enabled": turnstile_configured,
            "site_key_configured": bool(settings.turnstile_site_key),
            "behavior": (
                "live" if turnstile_configured else ("demo-bypass" if settings.demo_mode else "off")
            ),
            "note": (
                "Server verifies tokens with TURNSTILE_SECRET."
                if turnstile_configured
                else (
                    "Demo only: bot check is bypassed and labelled. "
                    "Set TURNSTILE_SECRET before production."
                )
            ),
        },
        "ai_gateway": {
            "enabled": gateway_configured,
            "note": (
                "LLM calls prefer the gateway and fall back to a direct provider call."
                if gateway_configured
                else "Disabled: the router calls providers directly."
            ),
        },
        "r2": {
            "enabled": r2_configured,
            "bucket_configured": bool(settings.cloudflare_r2_bucket),
            "note": (
                "Bundles are stored in R2 with a presigned GET."
                if r2_configured
                else "Disabled: the bundle download stays an inline signed response."
            ),
        },
        "origin_lock": {
            "enabled": bool(settings.origin_shared_secret),
            "note": (
                "X-Origin-Secret is required at the edge."
                if settings.origin_shared_secret
                else "No origin secret configured."
            ),
        },
        "access": {
            "enabled": bool(settings.admin_email_list),
            "admin_count": len(settings.admin_email_list),
            "note": (
                "Cloudflare Access is defense in depth; the API still checks this list."
                if settings.admin_email_list
                else "No platform admins configured."
            ),
        },
        "waf": {
            "configured": False,
            "verified": False,
            "note": "WAF/bot/cache rules are verified in the Cloudflare dashboard, not here.",
        },
        "honesty": "Only server config is reported. Edge rules require dashboard evidence.",
    }


def is_platform_admin(email: str | None) -> bool:
    if not email:
        return False
    return email.strip().lower() in get_settings().admin_email_list


async def verify_turnstile(token: str | None, *, remote_ip: str | None = None) -> dict[str, Any]:
    """Verify a Turnstile token.

    Returns `{passed, configured, simulated, note}` and never echoes the token.
    Demo without a secret passes but is labelled; production without a secret
    fails closed so a missing config cannot silently disable the check.
    """
    settings = get_settings()
    if not settings.turnstile_secret:
        if settings.demo_mode:
            return {
                "passed": True,
                "configured": False,
                "simulated": True,
                "note": "Demo mode: bot check off (demo). No token verified.",
            }
        return {
            "passed": False,
            "configured": False,
            "simulated": False,
            "note": "Turnstile is not configured (TURNSTILE_SECRET).",
        }

    if not token or not token.strip():
        return {
            "passed": False,
            "configured": True,
            "simulated": False,
            "note": "Missing Turnstile token.",
        }

    data = {"secret": settings.turnstile_secret, "response": token.strip()}
    if remote_ip:
        data["remoteip"] = remote_ip
    try:
        async with httpx.AsyncClient(timeout=TURNSTILE_TIMEOUT_SECONDS) as client:
            response = await client.post(TURNSTILE_VERIFY_URL, data=data)
        body = response.json() if response.content else {}
    except Exception as exc:  # noqa: BLE001 - never surface a token-bearing request
        return {
            "passed": False,
            "configured": True,
            "simulated": False,
            "note": f"Turnstile verification failed ({type(exc).__name__}).",
        }

    passed = response.status_code == 200 and bool(body.get("success"))
    return {
        "passed": passed,
        "configured": True,
        "simulated": False,
        "note": "Bot check passed." if passed else "Bot check failed.",
    }


async def turnstile_guard(token: str | None, *, remote_ip: str | None = None) -> None:
    result = await verify_turnstile(token, remote_ip=remote_ip)
    if not result["passed"]:
        raise ApiError("BOT_CHECK_FAILED", str(result["note"]), 403)


def gateway_provider_url(provider: str) -> str | None:
    """Build the AI Gateway provider URL, or None when unconfigured."""
    settings = get_settings()
    base = settings.cloudflare_ai_gateway_url
    if not base:
        return None
    return f"{base.rstrip('/')}/{provider}"


def bundle_storage_backend() -> str:
    """`r2`, `supabase`, or `inline`. Informational; export stays contract-shaped."""
    settings = get_settings()
    if settings.r2_configured:
        return "r2"
    if settings.supabase_url:
        return "supabase"
    return "inline"


def now_ms() -> int:
    return int(time.time() * 1000)


def client_ip(request) -> str | None:
    """Best-effort client IP. Never trust a client-supplied forwarding header."""
    return request.client.host if request.client else None


__all__ = [
    "bundle_storage_backend",
    "client_ip",
    "edge_status",
    "gateway_provider_url",
    "is_platform_admin",
    "now_ms",
    "turnstile_guard",
    "verify_turnstile",
]
