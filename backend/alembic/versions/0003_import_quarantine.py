"""allow quarantined imports

Revision ID: 0003
Revises: 0002
Create Date: 2026-12-05

Tainted imports are stored with status `quarantined` so the build node can
block and the human can still inspect the escaped text (brain/06 §3).
"""

from __future__ import annotations

from collections.abc import Sequence

from alembic import op

revision: str = "0003"
down_revision: str | None = "0002"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_CONSTRAINT = "ck_imports_status_allowed"


def upgrade() -> None:
    op.execute(f"ALTER TABLE imports DROP CONSTRAINT {_CONSTRAINT}")
    op.execute(
        f"ALTER TABLE imports ADD CONSTRAINT {_CONSTRAINT} "
        "CHECK (status in ('pending', 'parsing', 'ready', 'rejected', 'failed', 'quarantined'))"
    )


def downgrade() -> None:
    op.execute(f"ALTER TABLE imports DROP CONSTRAINT {_CONSTRAINT}")
    op.execute(
        f"ALTER TABLE imports ADD CONSTRAINT {_CONSTRAINT} "
        "CHECK (status in ('pending', 'parsing', 'ready', 'rejected', 'failed'))"
    )
