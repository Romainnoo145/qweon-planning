"""Inhoud (aard der goederen) per opdracht.

Leeg voor alle bestaande opdrachten: dat is "onbekend". Terugdraaien verwijdert alleen de kolom.

Revision ID: 9a2c4e6f8b10
Revises: 3d7f1b9c2e84
Create Date: 2026-09-28
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "9a2c4e6f8b10"
down_revision: str | None = "3d7f1b9c2e84"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("orders", sa.Column("goods", sa.String(length=200), nullable=True))


def downgrade() -> None:
    op.drop_column("orders", "goods")
