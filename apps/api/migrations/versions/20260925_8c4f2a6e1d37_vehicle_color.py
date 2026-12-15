"""Vaste kleur per busje.

Bestaande busjes krijgen per organisatie een kleur in de volgorde waarin ze zijn aangemaakt, zodat
niets verandert aan wat de planner al kent. Terugdraaien verwijdert alleen de kolom.

Revision ID: 8c4f2a6e1d37
Revises: 7b3e9d1f2a60
Create Date: 2026-09-25
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "8c4f2a6e1d37"
down_revision: str | None = "7b3e9d1f2a60"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

# Vaste kopie van qweon/features/fleet/colors.py (een migratie mag niet meebewegen met de code).
COLORS = ("petrol", "pruim", "bos", "roest", "indigo", "oker", "framboos", "teal", "leisteen", "olijf")


def upgrade() -> None:
    op.add_column("vehicles", sa.Column("color", sa.String(length=20), nullable=True))
    palette = "ARRAY[" + ", ".join(f"'{color}'" for color in COLORS) + "]"
    op.execute(
        f"""
        UPDATE vehicles AS v SET color = ({palette})[((ranked.n - 1) % {len(COLORS)}) + 1]
        FROM (
            SELECT id, row_number() OVER (
                PARTITION BY organisation_id ORDER BY created_at, id
            ) AS n
            FROM vehicles
        ) AS ranked
        WHERE ranked.id = v.id
        """
    )
    op.alter_column("vehicles", "color", nullable=False)
    allowed = ", ".join(f"'{color}'" for color in COLORS)
    op.create_check_constraint(op.f("ck_vehicles_color"), "vehicles", f"color IN ({allowed})")


def downgrade() -> None:
    op.drop_constraint(op.f("ck_vehicles_color"), "vehicles", type_="check")
    op.drop_column("vehicles", "color")
