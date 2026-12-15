"""Adresboek (depots -> places) en chauffeurs met of zonder app-toegang.

- depots wordt places, met actief en standaard (hooguit één standaard per organisatie);
- drivers krijgt eigen naam en e-mail, app_access, en een optionele login (user_id).
Bestaande gegevens blijven behouden: chauffeurs met een login krijgen app-toegang.

Revision ID: 3c1d7e2a9b40
Revises: 79a46d3ba60e
Create Date: 2026-09-24
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "3c1d7e2a9b40"
down_revision: str | None = "79a46d3ba60e"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # depots -> places, inclusief namen van sleutels en indexen (naamconventie).
    op.rename_table("depots", "places")
    for old, new in (
        ("pk_depots", "pk_places"),
        ("ck_depots_latitude", "ck_places_latitude"),
        ("ck_depots_longitude", "ck_places_longitude"),
        ("fk_depots_organisation_id_organisations", "fk_places_organisation_id_organisations"),
    ):
        op.execute(f"ALTER TABLE places RENAME CONSTRAINT {old} TO {new}")
    op.execute("ALTER INDEX ix_depots_organisation_id RENAME TO ix_places_organisation_id")
    op.execute(
        "ALTER TABLE vehicles RENAME CONSTRAINT fk_vehicles_depot_id_depots "
        "TO fk_vehicles_depot_id_places"
    )

    op.add_column(
        "places", sa.Column("active", sa.Boolean(), nullable=False, server_default=sa.true())
    )
    op.add_column(
        "places", sa.Column("is_default", sa.Boolean(), nullable=False, server_default=sa.false())
    )
    op.alter_column("places", "active", server_default=None)
    op.alter_column("places", "is_default", server_default=None)
    op.create_check_constraint("default_is_active", "places", "NOT is_default OR active")
    op.create_index(
        "uq_places_default_per_organisation",
        "places",
        ["organisation_id"],
        unique=True,
        postgresql_where=sa.text("is_default"),
    )

    # Chauffeurs: eigen naam en e-mail, app-toegang, login optioneel.
    op.add_column("drivers", sa.Column("name", sa.String(length=200), nullable=True))
    op.add_column("drivers", sa.Column("email", sa.String(length=254), nullable=True))
    op.add_column(
        "drivers",
        sa.Column("app_access", sa.Boolean(), nullable=False, server_default=sa.false()),
    )
    op.execute(
        "UPDATE drivers SET name = users.name, email = users.email, app_access = true "
        "FROM users WHERE users.id = drivers.user_id"
    )
    op.alter_column("drivers", "name", nullable=False)
    op.alter_column("drivers", "app_access", server_default=None)
    op.alter_column("drivers", "user_id", nullable=True)
    op.create_check_constraint(
        "app_access_needs_login",
        "drivers",
        "NOT app_access OR (email IS NOT NULL AND user_id IS NOT NULL)",
    )


def downgrade() -> None:
    connection = op.get_bind()
    without_login = connection.execute(
        sa.text("SELECT count(*) FROM drivers WHERE user_id IS NULL")
    ).scalar_one()
    if without_login:
        raise RuntimeError(
            f"{without_login} chauffeur(s) zonder login; terugdraaien zou gegevens verliezen."
        )
    op.drop_constraint(op.f("ck_drivers_app_access_needs_login"), "drivers", type_="check")
    op.alter_column("drivers", "user_id", nullable=False)
    op.drop_column("drivers", "app_access")
    op.drop_column("drivers", "email")
    op.drop_column("drivers", "name")

    op.drop_index("uq_places_default_per_organisation", table_name="places")
    op.drop_constraint(op.f("ck_places_default_is_active"), "places", type_="check")
    op.drop_column("places", "is_default")
    op.drop_column("places", "active")
    op.execute(
        "ALTER TABLE vehicles RENAME CONSTRAINT fk_vehicles_depot_id_places "
        "TO fk_vehicles_depot_id_depots"
    )
    op.execute("ALTER INDEX ix_places_organisation_id RENAME TO ix_depots_organisation_id")
    for old, new in (
        ("pk_places", "pk_depots"),
        ("ck_places_latitude", "ck_depots_latitude"),
        ("ck_places_longitude", "ck_depots_longitude"),
        ("fk_places_organisation_id_organisations", "fk_depots_organisation_id_organisations"),
    ):
        op.execute(f"ALTER TABLE places RENAME CONSTRAINT {old} TO {new}")
    op.rename_table("places", "depots")
