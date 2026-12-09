"""Request-scoped database session and auth dependencies.

The session is the RLS boundary: every request that touches tenant data runs
inside one transaction and sets `app.tenant_id` / `app.user_id` as
transaction-local settings (`SET LOCAL` via set_config(..., true)). Policies in
`0002_rls` read those settings. Never use a superuser session for tenant data.
"""

from __future__ import annotations

from collections.abc import AsyncGenerator
from typing import Annotated
from uuid import NAMESPACE_URL, UUID, uuid5

from fastapi import Depends, Header, Request
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings, get_settings
from app.core.errors import ApiError
from app.core.rbac import can
from app.core.security import verify_bearer_token
from app.db.session import get_session_factory
from app.schemas.tenancy import Principal
from app.services.edge import client_ip, is_platform_admin, verify_turnstile
from app.services.tenancy import ROLE_RANK, get_tenant, resolve_membership


async def get_db() -> AsyncGenerator[AsyncSession | None, None]:
    settings = get_settings()
    factory = get_session_factory()
    if factory is None:
        # Demo mode can run without DB; endpoints decide whether they can serve.
        if settings.demo_mode:
            yield None
            return
        raise ApiError("SERVICE_UNAVAILABLE", "Database is not configured.", 503)

    async with factory() as session:
        try:
            # In local/prod app role mode, run as non-bypass role so RLS applies.
            if settings.database_app_role:
                # role identifier is controlled by config, not user input.
                await session.execute(text(f"set local role {settings.database_app_role}"))
            # Default to no tenant context. Auth dependencies narrow this.
            await session.execute(text("select set_config('app.tenant_id', '', true)"))
            await session.execute(text("select set_config('app.user_id', '', true)"))
            yield session
            await session.commit()
        except Exception:
            await session.rollback()
            raise


def _bearer_token(authorization: str | None) -> str:
    if not authorization:
        raise ApiError("UNAUTHORIZED", "Missing Authorization header.", 401)
    scheme, _, token = authorization.partition(" ")
    if scheme.lower() != "bearer" or not token.strip():
        raise ApiError("UNAUTHORIZED", "Authorization must use a Bearer token.", 401)
    return token.strip()


async def set_rls_context(
    session: AsyncSession,
    *,
    tenant_id: UUID | None,
    user_id: UUID | None,
    platform_admin: bool = False,
) -> None:
    await session.execute(
        text("select set_config('app.tenant_id', :tenant_id, true)"),
        {"tenant_id": str(tenant_id) if tenant_id else ""},
    )
    await session.execute(
        text("select set_config('app.user_id', :user_id, true)"),
        {"user_id": str(user_id) if user_id else ""},
    )
    await session.execute(
        text("select set_config('app.platform_admin', :value, true)"),
        {"value": "true" if platform_admin else "false"},
    )


def _demo_principal_from_claims(claims: dict) -> Principal:
    user_id = UUID(str(claims["sub"]))
    email = str(claims.get("email") or "").strip().lower()
    tenant_raw = claims.get("tenant_id")
    tenant_id = (
        UUID(str(tenant_raw))
        if tenant_raw
        else uuid5(NAMESPACE_URL, f"reporx-demo-tenant:{user_id}")
    )
    role = str(claims.get("app_role") or "owner")
    if role not in ROLE_RANK:
        role = "owner"
    return Principal(
        user_id=user_id,
        email=email,
        tenant_id=tenant_id,
        role=role,
        display_name=claims.get("name"),
        demo=True,
    )


async def get_current_principal(
    request: Request,
    session: Annotated[AsyncSession | None, Depends(get_db)],
    settings: Annotated[Settings, Depends(get_settings)],
    authorization: Annotated[str | None, Header()] = None,
) -> Principal:
    token = _bearer_token(authorization)
    claims = verify_bearer_token(token, settings=settings)

    user_id = UUID(str(claims["sub"]))
    email = str(claims.get("email") or "").strip().lower()
    if not email:
        raise ApiError("UNAUTHORIZED", "Token is missing email.", 401)

    requested_tenant_id: UUID | None = None
    raw_tenant = claims.get("tenant_id")
    if raw_tenant:
        requested_tenant_id = UUID(str(raw_tenant))

    # Zero-key demo path: no DB configured -> deterministic demo principal.
    if session is None:
        if not settings.demo_mode or not claims.get("_demo"):
            raise ApiError(
                "SERVICE_UNAVAILABLE",
                "Database is not configured for non-demo auth.",
                503,
            )
        principal = _demo_principal_from_claims(claims)
        request.state.principal = principal
        request.state.tenant_id = str(principal.tenant_id)
        request.state.user_id = str(principal.user_id)
        return principal

    # Resolve/ensure profile + membership (source of truth).
    #
    # RLS policies on `profiles` and `memberships` read the user context, so it
    # must be set before the bootstrap query. Without this, the profile lookup
    # returns no row under RLS and the fallback INSERT fails the
    # `profile_scope` check -- which surfaced as a 500 on the second request
    # with an otherwise valid token (e.g. a page reload).
    await set_rls_context(
        session,
        tenant_id=requested_tenant_id,
        user_id=user_id,
    )
    display_name = claims.get("name")
    user_meta = claims.get("user_metadata")
    if not display_name and isinstance(user_meta, dict):
        display_name = user_meta.get("full_name")
    membership = await resolve_membership(
        session,
        user_id=user_id,
        email=email,
        display_name=display_name,
        requested_tenant_id=requested_tenant_id,
    )

    # Now lock context to the resolved tenant. Platform admins additionally get
    # read access to all tenants, but only because this email matched the
    # server-side ADMIN_EMAILS list (never a claim or an edge header).
    await set_rls_context(
        session,
        tenant_id=membership.tenant_id,
        user_id=user_id,
        platform_admin=is_platform_admin(email),
    )

    tenant = await get_tenant(session, membership.tenant_id)
    principal = Principal(
        user_id=user_id,
        email=email,
        tenant_id=membership.tenant_id,
        role=membership.role,
        display_name=display_name,
        demo=bool(claims.get("_demo")),
    )
    # attach for handlers/logging (no secrets)
    request.state.principal = principal
    request.state.tenant_id = str(tenant.id)
    request.state.user_id = str(user_id)
    return principal


async def require_turnstile(request: Request) -> None:
    """Enforce Turnstile on write endpoints when it is configured.

    Demo mode with no secret is a labelled bypass; production with no secret
    fails closed so a missing config cannot silently disable the bot check.
    """

    token = request.headers.get("x-turnstile-token")
    result = await verify_turnstile(token, remote_ip=client_ip(request))
    if not result["passed"]:
        raise ApiError("BOT_CHECK_FAILED", str(result["note"]), 403)


def require_role(*allowed: str):
    if not allowed:
        raise ValueError("require_role needs at least one role")
    unknown = [role for role in allowed if role not in ROLE_RANK]
    if unknown:
        raise ValueError(f"unknown roles: {unknown}")

    async def _dep(
        principal: Annotated[Principal, Depends(get_current_principal)],
    ) -> Principal:
        if principal.role not in allowed:
            raise ApiError("FORBIDDEN", "You do not have permission for this action.", 403)
        return principal

    return _dep


def require_action(action: str):
    async def _dep(
        principal: Annotated[Principal, Depends(get_current_principal)],
    ) -> Principal:
        if not can(principal.role, action):
            raise ApiError("FORBIDDEN", "You do not have permission for this action.", 403)
        return principal

    return _dep


CurrentPrincipal = Annotated[Principal, Depends(get_current_principal)]
OwnerPrincipal = Annotated[Principal, Depends(require_role("owner"))]
EditorPrincipal = Annotated[Principal, Depends(require_role("owner", "editor"))]
ViewerPrincipal = Annotated[Principal, Depends(require_role("owner", "editor", "viewer"))]
DbSession = Annotated[AsyncSession | None, Depends(get_db)]
