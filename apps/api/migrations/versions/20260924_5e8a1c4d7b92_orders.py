"""Opdrachten met laad- en losadres (orders, order_stops).

Terugdraaien verwijdert beide tabellen; overige gegevens blijven ongemoeid.

Revision ID: 5e8a1c4d7b92
Revises: 3c1d7e2a9b40
Create Date: 2026-09-24
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "5e8a1c4d7b92"
down_revision: str | None = "3c1d7e2a9b40"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def _quantity(column: str) -> sa.CheckConstraint:
    return sa.CheckConstraint(
        f"{column} IS NULL OR {column} BETWEEN 1 AND 100000000", name=op.f(f"ck_orders_{column}")
    )


def upgrade() -> None:
    op.create_table(
        "orders",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("external_id", sa.String(length=100), nullable=False),
        sa.Column("reference", sa.String(length=255), nullable=False),
        sa.Column("note", sa.String(length=2000), nullable=True),
        sa.Column("planning_date", sa.Date(), nullable=False),
        sa.Column("weight_kg", sa.Integer(), nullable=True),
        sa.Column("volume_liters", sa.Integer(), nullable=True),
        sa.Column("load_meter_hundredths", sa.Integer(), nullable=True),
        sa.Column("preferred_vehicle_id", sa.Uuid(), nullable=True),
        sa.Column("status", sa.String(length=16), nullable=False),
        sa.Column("source_fingerprint", sa.String(length=64), nullable=False),
        sa.Column("revision", sa.Integer(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("organisation_id", sa.Uuid(), nullable=False),
        sa.CheckConstraint(
            "status IN ('draft', 'ready', 'planned', 'cancelled')", name=op.f("ck_orders_status")
        ),
        sa.CheckConstraint("revision >= 1", name=op.f("ck_orders_revision")),
        _quantity("weight_kg"),
        _quantity("volume_liters"),
        _quantity("load_meter_hundredths"),
        sa.ForeignKeyConstraint(
            ["organisation_id"],
            ["organisations.id"],
            name=op.f("fk_orders_organisation_id_organisations"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["preferred_vehicle_id"],
            ["vehicles.id"],
            name=op.f("fk_orders_preferred_vehicle_id_vehicles"),
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_orders")),
        sa.UniqueConstraint(
            "organisation_id", "external_id", name=op.f("uq_orders_organisation_id")
        ),
    )
    op.create_index(op.f("ix_orders_organisation_id"), "orders", ["organisation_id"])
    op.create_index(
        "ix_orders_organisation_id_planning_date", "orders", ["organisation_id", "planning_date"]
    )

    op.create_table(
        "order_stops",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("order_id", sa.Uuid(), nullable=False),
        sa.Column("kind", sa.String(length=16), nullable=False),
        sa.Column("name", sa.String(length=255), nullable=True),
        sa.Column("address", sa.String(length=255), nullable=False),
        sa.Column("lat", sa.Double(), nullable=True),
        sa.Column("lng", sa.Double(), nullable=True),
        sa.Column("geocode_status", sa.String(length=16), nullable=False),
        sa.Column("geocode_note", sa.String(length=500), nullable=True),
        sa.Column("candidates", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column("organisation_id", sa.Uuid(), nullable=False),
        sa.CheckConstraint("kind IN ('pickup', 'delivery')", name=op.f("ck_order_stops_kind")),
        sa.CheckConstraint(
            "geocode_status IN ('manual', 'resolved', 'ambiguous', 'not_found', 'pending')",
            name=op.f("ck_order_stops_geocode_status"),
        ),
        sa.CheckConstraint(
            "lat IS NULL OR lat BETWEEN -90 AND 90", name=op.f("ck_order_stops_lat")
        ),
        sa.CheckConstraint(
            "lng IS NULL OR lng BETWEEN -180 AND 180", name=op.f("ck_order_stops_lng")
        ),
        sa.CheckConstraint(
            "(lat IS NULL) = (lng IS NULL)", name=op.f("ck_order_stops_coordinates_pair")
        ),
        sa.ForeignKeyConstraint(
            ["order_id"],
            ["orders.id"],
            name=op.f("fk_order_stops_order_id_orders"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["organisation_id"],
            ["organisations.id"],
            name=op.f("fk_order_stops_organisation_id_organisations"),
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_order_stops")),
        sa.UniqueConstraint("order_id", "kind", name=op.f("uq_order_stops_order_id")),
    )
    op.create_index(op.f("ix_order_stops_organisation_id"), "order_stops", ["organisation_id"])


def downgrade() -> None:
    op.drop_index(op.f("ix_order_stops_organisation_id"), table_name="order_stops")
    op.drop_table("order_stops")
    op.drop_index("ix_orders_organisation_id_planning_date", table_name="orders")
    op.drop_index(op.f("ix_orders_organisation_id"), table_name="orders")
    op.drop_table("orders")
