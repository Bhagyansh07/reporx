"""Demo sign-in.

A public deployment that runs in `DEMO_MODE` must be usable by anyone with a
browser and no keys. This endpoint mints the same local HS256 demo token the
tests use, scoped to a stable per-browser user and tenant. It is disabled the
moment `DEMO_MODE` is off, so it can never be used against a real Supabase
deployment.
"""

from __future__ import annotations

from uuid import NAMESPACE_URL, UUID, uuid5

from fastapi import APIRouter

from app.api.deps import CurrentPrincipal, DbSession, set_rls_context
from app.core.config import get_settings
from app.core.errors import ApiError
from app.core.security import mint_demo_token
from app.schemas.auth import DemoTokenIn, DemoTokenOut, SessionUserOut
from app.services.tenancy import resolve_membership

router = APIRouter()

_DEMO_EMAIL_DOMAIN = "reporx.local"


def _ids_for(client_id: str) -> tuple[UUID, UUID]:
    user_id = uuid5(NAMESPACE_URL, f"reporx-demo-user:{client_id}")
    tenant_id = uuid5(NAMESPACE_URL, f"reporx-demo-tenant:{client_id}")
    return user_id, tenant_id


@router.post("/auth/demo-token", response_model=DemoTokenOut)
async def create_demo_token(payload: DemoTokenIn, session: DbSession) -> DemoTokenOut:
    settings = get_settings()
    if not settings.demo_mode:
        raise ApiError(
            "FORBIDDEN",
            "Demo sign-in is disabled on this deployment. Use Supabase auth.",
            403,
        )

    user_id, fallback_tenant_id = _ids_for(payload.client_id)
    email = f"demo-{payload.client_id[:12].lower()}@{_DEMO_EMAIL_DOMAIN}"
    display_name = (payload.display_name or "Demo Operator").strip()[:80] or "Demo Operator"

    # With a database, the membership table is the source of truth (D-025).
    # Resolving here means the first sign-in also bootstraps the workspace, and
    # the token carries the real tenant instead of a client-side guess.
    if session is None:
        tenant_id = fallback_tenant_id
        role = "owner"
    else:
        await set_rls_context(session, tenant_id=None, user_id=user_id)
        membership = await resolve_membership(
            session,
            user_id=user_id,
            email=email,
            display_name=display_name,
        )
        tenant_id = membership.tenant_id
        role = membership.role

    expires_in = max(300, int(settings.demo_token_ttl_seconds))
    token = mint_demo_token(
        user_id=str(user_id),
        email=email,
        tenant_id=str(tenant_id),
        app_role=role,
        expires_in_seconds=expires_in,
    )
    return DemoTokenOut(
        access_token=token,
        expires_in=expires_in,
        user=SessionUserOut(
            id=user_id,
            email=email,
            display_name=display_name,
            tenant_id=tenant_id,
            role=role,
            demo=True,
        ),
    )


@router.get("/auth/me", response_model=SessionUserOut)
async def read_me(principal: CurrentPrincipal) -> SessionUserOut:
    return SessionUserOut(
        id=principal.user_id,
        email=principal.email,
        display_name=principal.display_name,
        tenant_id=principal.tenant_id,
        role=principal.role,
        demo=principal.demo,
    )
