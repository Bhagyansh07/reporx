"""Tenant and membership endpoints."""

from __future__ import annotations

from uuid import UUID

from fastapi import APIRouter

from app.api.deps import CurrentPrincipal, DbSession, OwnerPrincipal, ViewerPrincipal
from app.core.errors import ApiError
from app.schemas.tenancy import (
    MemberAddIn,
    MemberOut,
    MemberRolePatchIn,
    MembersListOut,
    TenantOut,
)
from app.services.tenancy import (
    add_member,
    get_tenant,
    list_members,
    remove_member,
    update_member_role,
)

router = APIRouter()


def _to_member_out(membership, profile) -> MemberOut:
    return MemberOut(
        user_id=profile.id,
        email=profile.email,
        display_name=profile.display_name,
        role=membership.role,
    )


@router.get("/tenants/current", response_model=TenantOut)
async def get_current_tenant(
    session: DbSession,
    principal: ViewerPrincipal,
) -> TenantOut:
    if session is None:
        # Keyless demo-mode path: no DB, but still authenticated + shaped response.
        return TenantOut(
            id=principal.tenant_id,
            name="Demo Workspace",
            plan="demo",
            created_at=None,
            role=principal.role,
        )
    tenant = await get_tenant(session, principal.tenant_id)
    return TenantOut(
        id=tenant.id,
        name=tenant.name,
        plan=tenant.plan,
        created_at=tenant.created_at,
        role=principal.role,
    )


@router.get("/tenants/current/members", response_model=MembersListOut)
async def list_tenant_members(
    session: DbSession,
    principal: ViewerPrincipal,
) -> MembersListOut:
    if session is None:
        return MembersListOut(
            items=[
                MemberOut(
                    user_id=principal.user_id,
                    email=principal.email,
                    display_name=principal.display_name,
                    role=principal.role,
                )
            ],
            total=1,
        )
    rows = await list_members(session, tenant_id=principal.tenant_id)
    items = [_to_member_out(m, p) for m, p in rows]
    return MembersListOut(items=items, total=len(items))


@router.post("/tenants/current/members", response_model=MemberOut, status_code=201)
async def add_tenant_member(
    payload: MemberAddIn,
    session: DbSession,
    principal: OwnerPrincipal,
) -> MemberOut:
    if session is None:
        raise ApiError(
            "SERVICE_UNAVAILABLE",
            "Member management requires a configured database.",
            503,
        )
    email = str(payload.email).lower().strip()
    if "@" not in email or "." not in email.split("@")[-1]:
        raise ApiError("VALIDATION", "Invalid email address.", 422)
    membership, profile = await add_member(
        session,
        tenant_id=principal.tenant_id,
        email=email,
        role=payload.role,
        display_name=payload.display_name,
        user_id=payload.user_id,
    )
    return _to_member_out(membership, profile)


@router.patch("/tenants/current/members/{user_id}", response_model=MemberOut)
async def patch_tenant_member(
    user_id: UUID,
    payload: MemberRolePatchIn,
    session: DbSession,
    principal: OwnerPrincipal,
) -> MemberOut:
    if session is None:
        raise ApiError(
            "SERVICE_UNAVAILABLE",
            "Member management requires a configured database.",
            503,
        )
    _ = principal
    membership, profile = await update_member_role(
        session,
        tenant_id=principal.tenant_id,
        user_id=user_id,
        role=payload.role,
    )
    return _to_member_out(membership, profile)


@router.delete("/tenants/current/members/{user_id}", status_code=204)
async def delete_tenant_member(
    user_id: UUID,
    session: DbSession,
    principal: OwnerPrincipal,
) -> None:
    if session is None:
        raise ApiError(
            "SERVICE_UNAVAILABLE",
            "Member management requires a configured database.",
            503,
        )
    # Owner can remove others; removing self is allowed only if not last owner (service enforces).
    await remove_member(session, tenant_id=principal.tenant_id, user_id=user_id)
    return None


# Small explicit RBAC probe endpoint used by tests and smoke checks.
@router.get("/tenants/current/rbac-check")
async def rbac_check_editor(principal: CurrentPrincipal) -> dict[str, str]:
    # Any authenticated member can read; write actions use OwnerPrincipal on routes.
    # This endpoint exists to make RBAC matrix tests explicit without side effects.
    if principal.role not in {"owner", "editor", "viewer"}:
        raise ApiError("FORBIDDEN", "Unknown role.", 403)
    return {"ok": "true", "role": principal.role}
