"""row level security (tenant isolation)

Every table that carries `tenant_id` enforces the same predicate. The tenant is
read from the `app.tenant_id` session setting, which the API sets per request
(`SET LOCAL app.tenant_id = ...`). This works on a plain Postgres instance, on
Supabase, and in CI — unlike `auth.jwt()`, which only exists on Supabase.

`app.user_id` is also set per request so a user can list their own memberships
before choosing a tenant. Two helper functions centralise the casts.

A non-login role `reporx_app` is created so the isolation test can `SET ROLE`
and prove the policies actually apply (a superuser would bypass them).

Downgrade removes the policies and the role. It never drops data.
"""

from __future__ import annotations

from collections.abc import Sequence

from alembic import op

revision: str = "0002"
down_revision: str | None = "0001"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

# Tables that carry tenant_id and therefore get the standard policy.
TENANT_TABLES = (
    "memberships",
    "projects",
    "imports",
    "spec_documents",
    "constitution_rules",
    "runs",
    "run_nodes",
    "run_events",
    "approvals",
    "security_findings",
    "scans",
    "dependency_verdicts",
    "provider_keys",
    "llm_usage",
    "api_slots",
    "api_calls",
    "audit_events",
    "proof_reports",
    "bundles",
    "traces",
)

HELPERS = """
create schema if not exists app;

create or replace function app.current_tenant_id() returns uuid
language sql stable
as $$ select nullif(current_setting('app.tenant_id', true), '')::uuid $$;

create or replace function app.current_user_id() returns uuid
language sql stable
as $$ select nullif(current_setting('app.user_id', true), '')::uuid $$;
"""

ROLE = """
do $$
begin
    if not exists (select 1 from pg_roles where rolname = 'reporx_app') then
        begin
            create role reporx_app nologin noinherit;
        exception when insufficient_privilege then
            raise notice 'reporx_app not created (insufficient privilege)';
        end;
    end if;
end $$;
"""

GRANTS = """
do $$
begin
    if exists (select 1 from pg_roles where rolname = 'reporx_app') then
        execute 'grant usage on schema public to reporx_app';
        execute 'grant usage on schema app to reporx_app';
        execute 'grant select, insert, update, delete on all tables in schema public to reporx_app';
        execute 'grant usage, select on all sequences in schema public to reporx_app';
        execute 'alter default privileges in schema public '
                'grant select, insert, update, delete on tables to reporx_app';
        execute 'alter default privileges in schema public '
                'grant usage, select on sequences to reporx_app';
    end if;
end $$;
"""


def upgrade() -> None:
    op.execute(HELPERS)
    op.execute(ROLE)
    op.execute(GRANTS)

    # Standard tenant predicate for every tenant-scoped table.
    for table in TENANT_TABLES:
        if table == "memberships":
            predicate = "user_id = app.current_user_id() or tenant_id = app.current_tenant_id()"
        else:
            predicate = "tenant_id = app.current_tenant_id()"

        op.execute(f"alter table {table} enable row level security")
        op.execute(f"alter table {table} force row level security")
        op.execute(f"drop policy if exists tenant_isolation on {table}")
        op.execute(
            f"create policy tenant_isolation on {table} "
            f"using ({predicate}) with check ({predicate})"
        )

    # The tenant row itself is visible only in its own context.
    op.execute("alter table tenants enable row level security")
    op.execute("alter table tenants force row level security")
    op.execute("drop policy if exists tenant_self on tenants")
    op.execute(
        "create policy tenant_self on tenants "
        "using (id = app.current_tenant_id()) "
        "with check (id = app.current_tenant_id())"
    )

    # A profile is visible to itself and to members of the same tenant.
    op.execute("alter table profiles enable row level security")
    op.execute("alter table profiles force row level security")
    op.execute("drop policy if exists profile_scope on profiles")
    op.execute(
        "create policy profile_scope on profiles "
        "using ("
        "  id = app.current_user_id()"
        "  or id in ("
        "    select user_id from memberships "
        "    where tenant_id = app.current_tenant_id()"
        "  )"
        ") "
        "with check (id = app.current_user_id() or app.current_tenant_id() is not null)"
    )


def downgrade() -> None:
    for table in (*TENANT_TABLES, "tenants", "profiles"):
        op.execute(f"drop policy if exists tenant_isolation on {table}")
        op.execute(f"drop policy if exists tenant_self on {table}")
        op.execute(f"drop policy if exists profile_scope on {table}")
        op.execute(f"alter table {table} no force row level security")
        op.execute(f"alter table {table} disable row level security")

    op.execute("drop function if exists app.current_user_id()")
    op.execute("drop function if exists app.current_tenant_id()")
    op.execute("drop schema if exists app")
    op.execute(
        """
        do $$
        begin
            if exists (select 1 from pg_roles where rolname = 'reporx_app') then
                begin
                    execute 'alter default privileges in schema public '
                            'revoke all on tables from reporx_app';
                    execute 'alter default privileges in schema public '
                            'revoke all on sequences from reporx_app';
                    execute 'revoke all on all tables in schema public from reporx_app';
                    execute 'revoke all on all sequences in schema public from reporx_app';
                    execute 'revoke usage on schema public from reporx_app';
                    execute 'drop role reporx_app';
                exception when others then
                    raise notice 'reporx_app kept: %', sqlerrm;
                end;
            end if;
        end $$;
        """
    )
