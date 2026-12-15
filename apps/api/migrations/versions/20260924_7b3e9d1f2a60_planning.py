"""Routevoorstellen en ritten (proposals, proposal_routes, proposal_stops, trips, trip_stops).

Terugdraaien verwijdert deze vijf tabellen; opdrachten en wagenpark blijven ongemoeid.

Revision ID: 7b3e9d1f2a60
Revises: 5e8a1c4d7b92
Create Date: 2026-09-24
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql
from sqlalchemy.schema import SchemaItem

revision: str = "7b3e9d1f2a60"
down_revision: str | None = "5e8a1c4d7b92"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def _json(name: str, nullable: bool = False) -> sa.Column:
    return sa.Column(name, postgresql.JSONB(astext_type=sa.Text()), nullable=nullable)


def _organisation(table: str) -> list[SchemaItem]:
    return [
        sa.Column("organisation_id", sa.Uuid(), nullable=False),
        sa.ForeignKeyConstraint(
            ["organisation_id"],
            ["organisations.id"],
            name=op.f(f"fk_{table}_organisation_id_organisations"),
            ondelete="RESTRICT",
        ),
    ]


def _fk(table: str, column: str, target: str, ondelete: str = "RESTRICT") -> SchemaItem:
    return sa.ForeignKeyConstraint(
        [column], [f"{target}.id"], name=op.f(f"fk_{table}_{column}_{target}"), ondelete=ondelete
    )


def _check(table: str, name: str, condition: str) -> SchemaItem:
    return sa.CheckConstraint(condition, name=op.f(f"ck_{table}_{name}"))


def _not_negative(table: str, *columns: str) -> list[SchemaItem]:
    return [_check(table, column, f"{column} >= 0") for column in columns]


def upgrade() -> None:
    op.create_table(
        "proposals",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("planning_date", sa.Date(), nullable=False),
        sa.Column("status", sa.String(length=16), nullable=False),
        sa.Column("revision", sa.Integer(), nullable=False),
        sa.Column("input_fingerprint", sa.String(length=64), nullable=False),
        _json("dimensions"),
        _json("vehicle_ids"),
        sa.Column("engine", sa.String(length=50), nullable=False),
        sa.Column("calculated_at", sa.DateTime(timezone=True), nullable=False),
        _json("unassigned"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("released_at", sa.DateTime(timezone=True), nullable=True),
        *_organisation("proposals"),
        _check("proposals", "status", "status IN ('draft', 'released', 'superseded')"),
        _check("proposals", "revision", "revision >= 1"),
        _check("proposals", "input_fingerprint", "input_fingerprint ~ '^[0-9a-f]{64}$'"),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_proposals")),
    )
    op.create_index(op.f("ix_proposals_organisation_id"), "proposals", ["organisation_id"])
    op.create_index(
        "ix_proposals_organisation_id_planning_date",
        "proposals",
        ["organisation_id", "planning_date"],
    )
    op.create_index(
        "uq_proposals_draft_per_date",
        "proposals",
        ["organisation_id", "planning_date"],
        unique=True,
        postgresql_where=sa.text("status = 'draft'"),
    )

    op.create_table(
        "proposal_routes",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("proposal_id", sa.Uuid(), nullable=False),
        sa.Column("vehicle_id", sa.Uuid(), nullable=False),
        sa.Column("driver_id", sa.Uuid(), nullable=True),
        sa.Column("position", sa.Integer(), nullable=False),
        sa.Column("distance_meters", sa.Integer(), nullable=False),
        sa.Column("duration_seconds", sa.Integer(), nullable=False),
        _json("geometry", nullable=True),
        sa.Column("manual", sa.Boolean(), nullable=False),
        _json("capacity"),
        *_organisation("proposal_routes"),
        *_not_negative("proposal_routes", "position", "distance_meters", "duration_seconds"),
        _fk("proposal_routes", "proposal_id", "proposals", "CASCADE"),
        _fk("proposal_routes", "vehicle_id", "vehicles"),
        _fk("proposal_routes", "driver_id", "drivers"),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_proposal_routes")),
        sa.UniqueConstraint(
            "proposal_id", "vehicle_id", name=op.f("uq_proposal_routes_proposal_id")
        ),
    )
    op.create_index(
        op.f("ix_proposal_routes_organisation_id"), "proposal_routes", ["organisation_id"]
    )

    op.create_table(
        "proposal_stops",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("route_id", sa.Uuid(), nullable=False),
        sa.Column("sequence", sa.Integer(), nullable=False),
        sa.Column("order_id", sa.Uuid(), nullable=False),
        sa.Column("order_stop_id", sa.Uuid(), nullable=False),
        sa.Column("kind", sa.String(length=16), nullable=False),
        _json("load"),
        _json("remaining"),
        *_organisation("proposal_stops"),
        _check("proposal_stops", "kind", "kind IN ('pickup', 'delivery')"),
        *_not_negative("proposal_stops", "sequence"),
        _fk("proposal_stops", "route_id", "proposal_routes", "CASCADE"),
        _fk("proposal_stops", "order_id", "orders"),
        _fk("proposal_stops", "order_stop_id", "order_stops"),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_proposal_stops")),
        sa.UniqueConstraint(
            "route_id",
            "sequence",
            name=op.f("uq_proposal_stops_route_id_sequence"),
            deferrable=True,
            initially="DEFERRED",
        ),
        sa.UniqueConstraint(
            "route_id", "order_stop_id", name=op.f("uq_proposal_stops_route_id_order_stop")
        ),
    )
    op.create_index(
        op.f("ix_proposal_stops_organisation_id"), "proposal_stops", ["organisation_id"]
    )

    op.create_table(
        "trips",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("proposal_id", sa.Uuid(), nullable=False),
        sa.Column("planning_date", sa.Date(), nullable=False),
        sa.Column("vehicle_id", sa.Uuid(), nullable=False),
        sa.Column("driver_id", sa.Uuid(), nullable=False),
        sa.Column("status", sa.String(length=16), nullable=False),
        sa.Column("revision", sa.Integer(), nullable=False),
        sa.Column("distance_meters", sa.Integer(), nullable=False),
        sa.Column("duration_seconds", sa.Integer(), nullable=False),
        _json("geometry", nullable=True),
        sa.Column("released_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        *_organisation("trips"),
        _check("trips", "status", "status IN ('released', 'in_progress', 'completed')"),
        _check("trips", "revision", "revision >= 1"),
        *_not_negative("trips", "distance_meters", "duration_seconds"),
        _fk("trips", "proposal_id", "proposals"),
        _fk("trips", "vehicle_id", "vehicles"),
        _fk("trips", "driver_id", "drivers"),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_trips")),
    )
    op.create_index(op.f("ix_trips_organisation_id"), "trips", ["organisation_id"])
    op.create_index(
        "ix_trips_organisation_id_planning_date", "trips", ["organisation_id", "planning_date"]
    )

    op.create_table(
        "trip_stops",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("trip_id", sa.Uuid(), nullable=False),
        sa.Column("sequence", sa.Integer(), nullable=False),
        sa.Column("order_id", sa.Uuid(), nullable=False),
        sa.Column("order_stop_id", sa.Uuid(), nullable=False),
        sa.Column("kind", sa.String(length=16), nullable=False),
        sa.Column("reference", sa.String(length=255), nullable=False),
        sa.Column("name", sa.String(length=255), nullable=True),
        sa.Column("address", sa.String(length=255), nullable=False),
        sa.Column("lat", sa.Double(), nullable=False),
        sa.Column("lng", sa.Double(), nullable=False),
        _json("demand"),
        _json("load"),
        sa.Column("status", sa.String(length=16), nullable=False),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        *_organisation("trip_stops"),
        _check("trip_stops", "kind", "kind IN ('pickup', 'delivery')"),
        _check("trip_stops", "status", "status IN ('pending', 'completed')"),
        _check("trip_stops", "lat", "lat BETWEEN -90 AND 90"),
        _check("trip_stops", "lng", "lng BETWEEN -180 AND 180"),
        *_not_negative("trip_stops", "sequence"),
        _fk("trip_stops", "trip_id", "trips", "CASCADE"),
        _fk("trip_stops", "order_id", "orders"),
        _fk("trip_stops", "order_stop_id", "order_stops"),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_trip_stops")),
        sa.UniqueConstraint("trip_id", "sequence", name=op.f("uq_trip_stops_trip_id")),
    )
    op.create_index(op.f("ix_trip_stops_organisation_id"), "trip_stops", ["organisation_id"])


def downgrade() -> None:
    op.drop_index(op.f("ix_trip_stops_organisation_id"), table_name="trip_stops")
    op.drop_table("trip_stops")
    op.drop_index("ix_trips_organisation_id_planning_date", table_name="trips")
    op.drop_index(op.f("ix_trips_organisation_id"), table_name="trips")
    op.drop_table("trips")
    op.drop_index(op.f("ix_proposal_stops_organisation_id"), table_name="proposal_stops")
    op.drop_table("proposal_stops")
    op.drop_index(op.f("ix_proposal_routes_organisation_id"), table_name="proposal_routes")
    op.drop_table("proposal_routes")
    op.drop_index("uq_proposals_draft_per_date", table_name="proposals")
    op.drop_index("ix_proposals_organisation_id_planning_date", table_name="proposals")
    op.drop_index(op.f("ix_proposals_organisation_id"), table_name="proposals")
    op.drop_table("proposals")
