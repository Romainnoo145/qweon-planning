"""Aantal pakketjes per opdracht.

Leeg voor alle bestaande opdrachten: dat is "onbekend", niet nul. Terugdraaien verwijdert alleen de
kolom.

Revision ID: 3d7f1b9c2e84
Revises: 8c4f2a6e1d37
Create Date: 2026-09-28
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "3d7f1b9c2e84"
down_revision: str | None = "8c4f2a6e1d37"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("orders", sa.Column("packages", sa.Integer(), nullable=True))
    op.create_check_constraint(
        op.f("ck_orders_packages"), "orders", "packages IS NULL OR packages BETWEEN 1 AND 10000"
    )


def downgrade() -> None:
    op.drop_constraint(op.f("ck_orders_packages"), "orders", type_="check")
    op.drop_column("orders", "packages")
