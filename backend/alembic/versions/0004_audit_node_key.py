"""add node_key to audit events

Revision ID: 0004
Revises: 0003
Create Date: 2026-12-05

The audit hash covers `node_key`, so the column has to be stored alongside the
payload (MASTER §8.10). Old rows keep a nullable column and are re-hashed by
the backfill path when a run has no chain yet.
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0004"
down_revision: str | None = "0003"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("audit_events", sa.Column("node_key", sa.Text(), nullable=True))


def downgrade() -> None:
    op.drop_column("audit_events", "node_key")
