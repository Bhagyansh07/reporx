"""Platform-admin endpoints.

`/admin` is gated twice: Cloudflare Access at the edge (when configured) and
this API check. The edge header is never trusted; the decision below uses the
authenticated email against ADMIN_EMAILS, then falls back to the tenant owner
in demo mode so the zero-key demo can still show the screen.
"""

from __future__ import annotations

from fastapi import APIRouter
from sqlalchemy import func, select

from app.api.deps import DbSession, ViewerPrincipal
from app.core.config import get_settings
from app.core.errors import ApiError
from app.models.tenancy import Membership, Tenant
from app.schemas.admin import AdminTenantOut, AdminTenantsOut
from app.services.edge import is_platform_admin

router = APIRouter()


@router.get("/admin/tenants", response_model=AdminTenantsOut)
async def list_tenants(
    session: DbSession,
    principal: ViewerPrincipal,
) -> AdminTenantsOut:
    settings = get_settings()
    platform_admin = is_platform_admin(principal.email)
    demo_owner = settings.demo_mode and principal.role == "owner"
    if not platform_admin and not demo_owner:
        raise ApiError("FORBIDDEN", "Platform admin access required.", 403)

    if session is None:
        return AdminTenantsOut(
            items=[
                AdminTenantOut(
                    id=principal.tenant_id,
                    name="Demo Workspace",
                    plan="demo",
                    created_at=None,
                    members=1,
                )
            ],
            total=1,
            scoped=True,
            simulated=True,
        )

    rows = await session.execute(select(Tenant).order_by(Tenant.created_at.desc()))
    tenants = list(rows.scalars().all())
    counts = {
        tenant_id: int(count)
        for tenant_id, count in (
            await session.execute(
                select(Membership.tenant_id, func.count(Membership.user_id)).group_by(
                    Membership.tenant_id
                )
            )
        ).all()
    }
    items = [
        AdminTenantOut(
            id=tenant.id,
            name=tenant.name,
            plan=tenant.plan,
            created_at=tenant.created_at,
            members=counts.get(tenant.id, 0),
        )
        for tenant in tenants
    ]
    return AdminTenantsOut(
        items=items,
        total=len(items),
        # RLS still applies to the session; a non-platform-admin sees less.
        scoped=not platform_admin,
        simulated=settings.demo_mode,
    )
