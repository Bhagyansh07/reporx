"""per-tenant security policy

Revision ID: 0005
Revises: 0004
Create Date: 2026-12-05

`GET/PATCH /security/policy` needs somewhere to keep the egress allowlist,
scan policy and approval rules. One row per tenant, protected by the same
tenant predicate as every other scoped table (brain/10_SECURITY.md §3).
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0005"
down_revision: str | None = "0004"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "security_policies",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            server_default=sa.text("gen_random_uuid()"),
            nullable=False,
        ),
        sa.Column("tenant_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column(
            "egress_allowlist",
            postgresql.JSONB(astext_type=sa.Text()),
            server_default=sa.text("'[]'::jsonb"),
            nullable=False,
        ),
        sa.Column(
            "scan_policy",
            postgresql.JSONB(astext_type=sa.Text()),
            server_default=sa.text("'{}'::jsonb"),
            nullable=False,
        ),
        sa.Column(
            "approval_rules",
            postgresql.JSONB(astext_type=sa.Text()),
            server_default=sa.text("'{}'::jsonb"),
            nullable=False,
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["tenant_id"],
            ["tenants.id"],
            name=op.f("fk_security_policies_tenant_id_tenants"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_security_policies")),
        sa.UniqueConstraint("tenant_id", name="uq_security_policies_tenant"),
    )

    op.execute("alter table security_policies enable row level security")
    op.execute("alter table security_policies force row level security")
    op.execute(
        "create policy tenant_isolation on security_policies "
        "using (tenant_id = app.current_tenant_id()) "
        "with check (tenant_id = app.current_tenant_id())"
    )
    op.execute(
        """
        do $$
        begin
            if exists (select 1 from pg_roles where rolname = 'reporx_app') then
                execute 'grant select, insert, update, delete on security_policies to reporx_app';
            end if;
        end $$;
        """
    )


def downgrade() -> None:
    op.execute("drop policy if exists tenant_isolation on security_policies")
    op.drop_table("security_policies")
