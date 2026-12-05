"""platform admin read widening

Revision ID: 0006
Revises: 0005
Create Date: 2026-12-05

`GET /admin/tenants` is a platform-admin surface. Until now every RLS policy
only allowed the caller's own tenant, so an admin email would have listed one
row while claiming `scoped=false`. This migration adds an explicit, server-set
`app.platform_admin` flag and widens *read* access to `tenants` and
`memberships` for it. Writes stay tenant-scoped.

Security note: the setting is transaction-local and only `get_current_principal`
sets it after the authenticated email matches `ADMIN_EMAILS`. It is never taken
from a request header or JWT claim.
"""

from __future__ import annotations

from collections.abc import Sequence

from alembic import op

revision: str = "0006"
down_revision: str | None = "0005"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

PLATFORM_ADMIN_FN = """
create or replace function app.is_platform_admin() returns boolean
language sql stable
as $$
    select coalesce(current_setting('app.platform_admin', true), 'false') = 'true'
$$;
"""

TENANTS_POLICY = """
drop policy if exists tenant_self on tenants;
create policy tenant_self on tenants
    using (id = app.current_tenant_id() or app.is_platform_admin())
    with check (id = app.current_tenant_id());
"""

MEMBERSHIPS_POLICY = """
drop policy if exists tenant_isolation on memberships;
create policy tenant_isolation on memberships
    using (
        user_id = app.current_user_id()
        or tenant_id = app.current_tenant_id()
        or app.is_platform_admin()
    )
    with check (
        user_id = app.current_user_id()
        or tenant_id = app.current_tenant_id()
    );
"""

TENANTS_POLICY_REVERT = """
drop policy if exists tenant_self on tenants;
create policy tenant_self on tenants
    using (id = app.current_tenant_id())
    with check (id = app.current_tenant_id());
"""

MEMBERSHIPS_POLICY_REVERT = """
drop policy if exists tenant_isolation on memberships;
create policy tenant_isolation on memberships
    using (user_id = app.current_user_id() or tenant_id = app.current_tenant_id())
    with check (user_id = app.current_user_id() or tenant_id = app.current_tenant_id());
"""


def upgrade() -> None:
    op.execute(PLATFORM_ADMIN_FN)
    op.execute(TENANTS_POLICY)
    op.execute(MEMBERSHIPS_POLICY)
    # The function is only useful to roles that can execute it.
    op.execute(
        """
        do $$
        begin
            if exists (select 1 from pg_roles where rolname = 'reporx_app') then
                execute 'grant execute on function app.is_platform_admin() to reporx_app';
            end if;
        end $$;
        """
    )


def downgrade() -> None:
    op.execute(TENANTS_POLICY_REVERT)
    op.execute(MEMBERSHIPS_POLICY_REVERT)
    op.execute("drop function if exists app.is_platform_admin()")
