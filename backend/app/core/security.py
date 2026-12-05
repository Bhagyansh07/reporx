"""JWT verification and demo-token helpers.

Rules:
- JWT identifies the user (sub, email). Tenant/role come from memberships (D-025).
- Demo mode must work with zero keys: accept locally signed demo tokens.
- Never log tokens or secrets.
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import time
from typing import Any
from uuid import UUID

from app.core.config import Settings, get_settings
from app.core.errors import ApiError

DEMO_ISSUER = "reporx-demo"
DEMO_AUDIENCE = "reporx"
DEFAULT_DEMO_SECRET = "reporx-demo-secret-not-for-production"  # noqa: S105 - explicit demo-only fallback


def _b64url_decode(data: str) -> bytes:
    padded = data + "=" * (-len(data) % 4)
    return base64.urlsafe_b64decode(padded.encode("ascii"))


def _b64url_encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _json_loads(data: bytes) -> dict[str, Any]:
    try:
        value = json.loads(data.decode("utf-8"))
    except Exception as exc:  # noqa: BLE001
        raise ApiError("UNAUTHORIZED", "Invalid token.", 401) from exc
    if not isinstance(value, dict):
        raise ApiError("UNAUTHORIZED", "Invalid token.", 401)
    return value


def _demo_secret(settings: Settings) -> str:
    # Use an explicit secret when configured; otherwise a stable demo-only secret.
    return settings.supabase_jwt_secret or settings.provider_key_secret or DEFAULT_DEMO_SECRET


def mint_demo_token(
    *,
    user_id: UUID | str,
    email: str,
    tenant_id: UUID | str | None = None,
    role: str = "authenticated",
    app_role: str | None = None,
    expires_in_seconds: int = 3600,
    secret: str | None = None,
    issuer: str = DEMO_ISSUER,
    audience: str = DEMO_AUDIENCE,
    now: int | None = None,
) -> str:
    """Mint a local HS256 demo token (zero external keys)."""
    issued_at = int(time.time()) if now is None else now
    payload: dict[str, Any] = {
        "sub": str(user_id),
        "email": email,
        "role": role,
        "iss": issuer,
        "aud": audience,
        "iat": issued_at,
        "exp": issued_at + expires_in_seconds,
    }
    if tenant_id is not None:
        payload["tenant_id"] = str(tenant_id)
    if app_role is not None:
        payload["app_role"] = app_role
    header = {"alg": "HS256", "typ": "JWT"}
    head = _b64url_encode(json.dumps(header, separators=(",", ":")).encode("utf-8"))
    body = _b64url_encode(json.dumps(payload, separators=(",", ":")).encode("utf-8"))
    signing_input = f"{head}.{body}".encode("ascii")
    key = (secret or _demo_secret(get_settings())).encode("utf-8")
    sig = hmac.new(key, signing_input, hashlib.sha256).digest()
    return f"{head}.{body}.{_b64url_encode(sig)}"


def _verify_hs256(token: str, *, secret: str) -> dict[str, Any]:
    parts = token.split(".")
    if len(parts) != 3:
        raise ApiError("UNAUTHORIZED", "Invalid token.", 401)
    head_b, body_b, sig_b = parts
    try:
        header = _json_loads(_b64url_decode(head_b))
    except ApiError:
        raise
    except Exception as exc:  # noqa: BLE001
        raise ApiError("UNAUTHORIZED", "Invalid token.", 401) from exc

    alg = header.get("alg")
    if alg != "HS256":
        raise ApiError("UNAUTHORIZED", "Unsupported token algorithm.", 401)

    signing_input = f"{head_b}.{body_b}".encode("ascii")
    expected = hmac.new(secret.encode("utf-8"), signing_input, hashlib.sha256).digest()
    try:
        actual = _b64url_decode(sig_b)
    except Exception as exc:  # noqa: BLE001
        raise ApiError("UNAUTHORIZED", "Invalid token.", 401) from exc
    if not hmac.compare_digest(expected, actual):
        raise ApiError("UNAUTHORIZED", "Invalid token signature.", 401)

    payload = _json_loads(_b64url_decode(body_b))
    return payload


def _validate_claims(payload: dict[str, Any], *, settings: Settings, demo: bool) -> dict[str, Any]:
    sub = payload.get("sub")
    email = payload.get("email")
    if not sub or not isinstance(sub, str):
        raise ApiError("UNAUTHORIZED", "Token is missing subject.", 401)
    try:
        UUID(sub)
    except Exception as exc:  # noqa: BLE001
        raise ApiError("UNAUTHORIZED", "Token subject is invalid.", 401) from exc
    if not email or not isinstance(email, str):
        raise ApiError("UNAUTHORIZED", "Token is missing email.", 401)

    now = int(time.time())
    exp = payload.get("exp")
    if exp is None:
        raise ApiError("UNAUTHORIZED", "Token is missing expiry.", 401)
    try:
        exp_int = int(exp)
    except Exception as exc:  # noqa: BLE001
        raise ApiError("UNAUTHORIZED", "Token expiry is invalid.", 401) from exc
    if exp_int < now:
        raise ApiError("UNAUTHORIZED", "Token has expired.", 401)

    nbf = payload.get("nbf")
    if nbf is not None:
        try:
            if int(nbf) > now + 30:
                raise ApiError("UNAUTHORIZED", "Token is not active yet.", 401)
        except ApiError:
            raise
        except Exception as exc:  # noqa: BLE001
            raise ApiError("UNAUTHORIZED", "Token nbf is invalid.", 401) from exc

    if demo:
        if payload.get("iss") != DEMO_ISSUER:
            raise ApiError("UNAUTHORIZED", "Invalid demo token issuer.", 401)
        aud = payload.get("aud")
        if aud not in (DEMO_AUDIENCE, None):
            raise ApiError("UNAUTHORIZED", "Invalid demo token audience.", 401)
    else:
        # For Supabase tokens, validate issuer/audience when configured.
        if settings.supabase_url:
            expected_iss = settings.supabase_url.rstrip("/") + "/auth/v1"
            iss = payload.get("iss")
            if iss and iss != expected_iss:
                raise ApiError("UNAUTHORIZED", "Invalid token issuer.", 401)
        aud = payload.get("aud")
        if aud and aud not in ("authenticated", "anon", "service_role"):
            # allow custom but don't hard-fail on unknown string; real supabase uses these.
            pass

    tenant_claim = payload.get("tenant_id")
    if tenant_claim is not None:
        if not isinstance(tenant_claim, str):
            raise ApiError("UNAUTHORIZED", "tenant_id claim must be a string.", 401)
        try:
            UUID(tenant_claim)
        except Exception as exc:  # noqa: BLE001
            raise ApiError("UNAUTHORIZED", "tenant_id claim is invalid.", 401) from exc

    return payload


def verify_bearer_token(token: str, *, settings: Settings | None = None) -> dict[str, Any]:
    """Verify a bearer token and return its claims.

    Accepts:
    - Supabase HS256 JWTs when SUPABASE_JWT_SECRET is configured.
    - Local demo HS256 JWTs when demo_mode is enabled (or secret missing in demo).
    """
    settings = settings or get_settings()
    if not token or not token.strip():
        raise ApiError("UNAUTHORIZED", "Missing bearer token.", 401)
    token = token.strip()

    errors: list[str] = []

    # 1) Supabase secret path
    if settings.supabase_jwt_secret:
        try:
            payload = _verify_hs256(token, secret=settings.supabase_jwt_secret)
            return _validate_claims(payload, settings=settings, demo=False)
        except ApiError:
            # fall through to demo path when demo mode is on
            if not settings.demo_mode:
                raise
            errors.append("supabase")

    # 2) Demo path (zero-key)
    if settings.demo_mode or not settings.supabase_jwt_secret:
        try:
            payload = _verify_hs256(token, secret=_demo_secret(settings))
            payload["_demo"] = True
            return _validate_claims(payload, settings=settings, demo=True)
        except ApiError:
            if not settings.supabase_jwt_secret:
                raise
            errors.append("demo")

    if settings.supabase_jwt_secret and not settings.demo_mode:
        raise ApiError("UNAUTHORIZED", "Invalid token.", 401)
    raise ApiError("UNAUTHORIZED", "Invalid token.", 401)
