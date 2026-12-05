"""Tenancy and membership service.

Source of truth for tenant + role is the `memberships` table (D-025).
"""

from __future__ import annotations

from uuid import UUID, uuid4

from sqlalchemy import func, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import ApiError
from app.models.tenancy import Membership, Profile, Tenant

ROLE_RANK = {"viewer": 1, "editor": 2, "owner": 3}


def _slug_email_name(email: str) -> str:
    name = email.split("@", 1)[0].replace(".", " ").replace("_", " ").strip()
    return name.title() or "RepoRx User"


async def _set_rls_context(
    session: AsyncSession, *, tenant_id: UUID | None, user_id: UUID | None
) -> None:
    await session.execute(
        text("select set_config('app.tenant_id', :tenant_id, true)"),
        {"tenant_id": str(tenant_id) if tenant_id else ""},
    )
    await session.execute(
        text("select set_config('app.user_id', :user_id, true)"),
        {"user_id": str(user_id) if user_id else ""},
    )


async def get_profile(session: AsyncSession, user_id: UUID) -> Profile | None:
    return await session.get(Profile, user_id)


async def ensure_profile(
    session: AsyncSession,
    *,
    user_id: UUID,
    email: str,
    display_name: str | None = None,
) -> Profile:
    profile = await session.get(Profile, user_id)
    if profile:
        # Keep email fresh if provider says so; don't churn other fields.
        if email and profile.email != email:
            profile.email = email
        if display_name and not profile.display_name:
            profile.display_name = display_name
        await session.flush()
        return profile

    # Email is unique in schema; if a row exists for same email with different id,
    # do not merge silently (would break identity). Fail loudly.
    existing = await session.scalar(select(Profile).where(Profile.email == email))
    if existing is not None and existing.id != user_id:
        raise ApiError(
            "CONFLICT",
            "A profile with this email already exists with a different identity.",
            409,
        )

    profile = Profile(
        id=user_id,
        email=email,
        display_name=display_name or _slug_email_name(email),
    )
    session.add(profile)
    await session.flush()
    return profile


async def list_memberships_for_user(session: AsyncSession, *, user_id: UUID) -> list[Membership]:
    result = await session.execute(
        select(Membership).where(Membership.user_id == user_id).order_by(Membership.tenant_id)
    )
    return list(result.scalars().all())


async def ensure_default_tenant_for_user(
    session: AsyncSession,
    *,
    user_id: UUID,
    email: str,
    display_name: str | None = None,
) -> Membership:
    """Bootstrap a personal workspace on first login (idempotent)."""
    await ensure_profile(session, user_id=user_id, email=email, display_name=display_name)

    memberships = await list_memberships_for_user(session, user_id=user_id)
    if memberships:
        # Prefer owner membership if any.
        for membership in memberships:
            if membership.role == "owner":
                return membership
        return memberships[0]

    tenant_id = uuid4()
    # Tenant RLS insert requires current tenant context to match the new row id.
    await _set_rls_context(session, tenant_id=tenant_id, user_id=user_id)

    tenant = Tenant(id=tenant_id, name=f"{_slug_email_name(email)} Workspace", plan="demo")
    session.add(tenant)
    await session.flush()

    membership = Membership(tenant_id=tenant.id, user_id=user_id, role="owner")
    session.add(membership)
    await session.flush()
    return membership


async def resolve_membership(
    session: AsyncSession,
    *,
    user_id: UUID,
    email: str,
    display_name: str | None = None,
    requested_tenant_id: UUID | None = None,
) -> Membership:
    """Resolve the active membership for a user.

    - If requested_tenant_id is given, it must belong to the user.
    - If not given, bootstrap/select a default membership.
    """
    await ensure_profile(session, user_id=user_id, email=email, display_name=display_name)

    if requested_tenant_id is not None:
        membership = await session.scalar(
            select(Membership).where(
                Membership.user_id == user_id,
                Membership.tenant_id == requested_tenant_id,
            )
        )
        if membership is None:
            # Either tenant doesn't exist or user isn't a member. Don't leak existence.
            raise ApiError("FORBIDDEN", "You do not have access to this tenant.", 403)
        return membership

    return await ensure_default_tenant_for_user(
        session, user_id=user_id, email=email, display_name=display_name
    )


async def get_tenant(session: AsyncSession, tenant_id: UUID) -> Tenant:
    tenant = await session.get(Tenant, tenant_id)
    if tenant is None:
        raise ApiError("NOT_FOUND", "Tenant not found.", 404)
    return tenant


async def list_members(
    session: AsyncSession, *, tenant_id: UUID
) -> list[tuple[Membership, Profile]]:
    result = await session.execute(
        select(Membership, Profile)
        .join(Profile, Profile.id == Membership.user_id)
        .where(Membership.tenant_id == tenant_id)
        .order_by(Membership.role.desc(), Profile.email.asc())
    )
    return list(result.all())


async def count_owners(session: AsyncSession, *, tenant_id: UUID) -> int:
    value = await session.scalar(
        select(func.count())
        .select_from(Membership)
        .where(Membership.tenant_id == tenant_id, Membership.role == "owner")
    )
    return int(value or 0)


async def add_member(
    session: AsyncSession,
    *,
    tenant_id: UUID,
    email: str,
    role: str,
    display_name: str | None = None,
    user_id: UUID | None = None,
) -> tuple[Membership, Profile]:
    if role not in ROLE_RANK:
        raise ApiError("VALIDATION", "Invalid role.", 422)

    profile = await session.scalar(select(Profile).where(Profile.email == email))
    if profile is None:
        profile = Profile(
            id=user_id or uuid4(),
            email=email,
            display_name=display_name or _slug_email_name(email),
        )
        session.add(profile)
        await session.flush()
    elif user_id and profile.id != user_id:
        raise ApiError(
            "CONFLICT",
            "A profile with this email already exists with a different identity.",
            409,
        )

    existing = await session.scalar(
        select(Membership).where(
            Membership.tenant_id == tenant_id,
            Membership.user_id == profile.id,
        )
    )
    if existing is not None:
        raise ApiError("CONFLICT", "User is already a member of this tenant.", 409)

    membership = Membership(tenant_id=tenant_id, user_id=profile.id, role=role)
    session.add(membership)
    await session.flush()
    return membership, profile


async def update_member_role(
    session: AsyncSession,
    *,
    tenant_id: UUID,
    user_id: UUID,
    role: str,
) -> tuple[Membership, Profile]:
    if role not in ROLE_RANK:
        raise ApiError("VALIDATION", "Invalid role.", 422)

    row = await session.execute(
        select(Membership, Profile)
        .join(Profile, Profile.id == Membership.user_id)
        .where(Membership.tenant_id == tenant_id, Membership.user_id == user_id)
    )
    result = row.first()
    if result is None:
        raise ApiError("NOT_FOUND", "Member not found.", 404)
    membership, profile = result

    if membership.role == "owner" and role != "owner":
        owners = await count_owners(session, tenant_id=tenant_id)
        if owners <= 1:
            raise ApiError("CONFLICT", "Tenant must keep at least one owner.", 409)

    membership.role = role
    await session.flush()
    return membership, profile


async def remove_member(session: AsyncSession, *, tenant_id: UUID, user_id: UUID) -> None:
    membership = await session.scalar(
        select(Membership).where(Membership.tenant_id == tenant_id, Membership.user_id == user_id)
    )
    if membership is None:
        raise ApiError("NOT_FOUND", "Member not found.", 404)

    if membership.role == "owner":
        owners = await count_owners(session, tenant_id=tenant_id)
        if owners <= 1:
            raise ApiError("CONFLICT", "Tenant must keep at least one owner.", 409)

    await session.delete(membership)
    await session.flush()
