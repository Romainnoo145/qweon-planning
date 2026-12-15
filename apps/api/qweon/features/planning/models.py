"""Routevoorstellen (proposals) en vrijgegeven ritten (trips) van een organisatie.

Een voorstel is een berekening van de plandienst voor één dag, met per busje een route en de
stops in volgorde. Hooguit één concept (draft) per dag; een nieuwe berekening vervangt het oude
concept (superseded). Ritten ontstaan bij vrijgeven (taak 7b) en bevatten een eigen kopie van de
stopgegevens, zodat een latere correctie van een opdracht een lopende rit niet verandert.
"""

import uuid
from datetime import date, datetime
from typing import Any

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Date,
    Double,
    ForeignKey,
    Index,
    Integer,
    String,
    UniqueConstraint,
    Uuid,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from qweon.core.db import Base
from qweon.core.scoping import OrgScoped
from qweon.features.orders.models import STOP_KINDS

PROPOSAL_STATUSES = ("draft", "released", "superseded")
TRIP_STATUSES = ("released", "in_progress", "completed")
TRIP_STOP_STATUSES = ("pending", "completed")


def _one_of(column: str, values: tuple[str, ...]) -> str:
    return f"{column} IN ({', '.join(repr(value) for value in values)})"


def _not_negative(column: str) -> CheckConstraint:
    return CheckConstraint(f"{column} >= 0", name=column)


class Proposal(OrgScoped, Base):
    """Routevoorstel voor één dag. input_fingerprint is de sha256 van de invoer voor de plandienst
    plus de revisies van alle betrokken gegevens: wijkt die af, dan is het voorstel verouderd."""

    __tablename__ = "proposals"
    __table_args__ = (
        CheckConstraint(_one_of("status", PROPOSAL_STATUSES), name="status"),
        CheckConstraint("revision >= 1", name="revision"),
        CheckConstraint("round_mode IN ('paired', 'single_depot_round')", name="round_mode"),
        CheckConstraint("input_fingerprint ~ '^[0-9a-f]{64}$'", name="input_fingerprint"),
        Index("ix_proposals_organisation_id_planning_date", "organisation_id", "planning_date"),
        Index(
            "uq_proposals_draft_per_date",
            "organisation_id",
            "planning_date",
            unique=True,
            postgresql_where=text("status = 'draft'"),
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    planning_date: Mapped[date] = mapped_column(Date)
    status: Mapped[str] = mapped_column(String(16), default="draft")
    revision: Mapped[int] = mapped_column(Integer, default=1)
    input_fingerprint: Mapped[str] = mapped_column(String(64))
    dimensions: Mapped[Any] = mapped_column(JSONB)
    round_mode: Mapped[str] = mapped_column(String(24), default='paired', server_default='paired')
    warnings: Mapped[Any] = mapped_column(JSONB, default=list, server_default='[]')
    vehicle_ids: Mapped[Any] = mapped_column(JSONB)
    engine: Mapped[str] = mapped_column(String(50))
    calculated_at: Mapped[datetime]
    unassigned: Mapped[Any] = mapped_column(JSONB)
    created_at: Mapped[datetime]
    updated_at: Mapped[datetime]
    released_at: Mapped[datetime | None]


class ProposalRoute(OrgScoped, Base):
    """Route van één busje binnen een voorstel. manual: volgorde door de planner aangepast."""

    __tablename__ = "proposal_routes"
    __table_args__ = (
        UniqueConstraint("proposal_id", "vehicle_id"),
        _not_negative("position"),
        _not_negative("distance_meters"),
        _not_negative("duration_seconds"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    proposal_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("proposals.id", ondelete="CASCADE")
    )
    vehicle_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("vehicles.id", ondelete="RESTRICT"))
    driver_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("drivers.id", ondelete="RESTRICT")
    )
    position: Mapped[int] = mapped_column(Integer)
    distance_meters: Mapped[int] = mapped_column(Integer)
    duration_seconds: Mapped[int] = mapped_column(Integer)
    geometry: Mapped[Any | None] = mapped_column(JSONB)
    manual: Mapped[bool] = mapped_column(Boolean, default=False)
    capacity: Mapped[Any] = mapped_column(JSONB)


class ProposalStop(OrgScoped, Base):
    """Laad- of losstop in een route. sequence is uniek per route, pas gecontroleerd bij commit,
    zodat een nieuwe volgorde in één transactie kan worden weggeschreven."""

    __tablename__ = "proposal_stops"
    __table_args__ = (
        UniqueConstraint(
            "route_id",
            "sequence",
            name="uq_proposal_stops_route_id_sequence",
            deferrable=True,
            initially="DEFERRED",
        ),
        UniqueConstraint("route_id", "order_stop_id", name="uq_proposal_stops_route_id_order_stop"),
        CheckConstraint(_one_of("kind", STOP_KINDS), name="kind"),
        _not_negative("sequence"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    route_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("proposal_routes.id", ondelete="CASCADE")
    )
    sequence: Mapped[int] = mapped_column(Integer)
    order_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("orders.id", ondelete="RESTRICT"))
    order_stop_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("order_stops.id", ondelete="RESTRICT")
    )
    kind: Mapped[str] = mapped_column(String(16))
    load: Mapped[Any] = mapped_column(JSONB)
    remaining: Mapped[Any] = mapped_column(JSONB)


class Trip(OrgScoped, Base):
    """Vrijgegeven rit van één busje met één chauffeur op één dag (endpoints in taak 7b)."""

    __tablename__ = "trips"
    __table_args__ = (
        CheckConstraint(_one_of("status", TRIP_STATUSES), name="status"),
        CheckConstraint("revision >= 1", name="revision"),
        _not_negative("distance_meters"),
        _not_negative("duration_seconds"),
        Index("ix_trips_organisation_id_planning_date", "organisation_id", "planning_date"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    proposal_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("proposals.id", ondelete="RESTRICT")
    )
    planning_date: Mapped[date] = mapped_column(Date)
    vehicle_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("vehicles.id", ondelete="RESTRICT"))
    driver_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("drivers.id", ondelete="RESTRICT"))
    status: Mapped[str] = mapped_column(String(16), default="released")
    revision: Mapped[int] = mapped_column(Integer, default=1)
    distance_meters: Mapped[int] = mapped_column(Integer)
    duration_seconds: Mapped[int] = mapped_column(Integer)
    geometry: Mapped[Any | None] = mapped_column(JSONB)
    released_at: Mapped[datetime]
    created_at: Mapped[datetime]
    updated_at: Mapped[datetime]


class TripStop(OrgScoped, Base):
    """Stop van een rit, met een kopie van naam, adres en locatie op het moment van vrijgeven."""

    __tablename__ = "trip_stops"
    __table_args__ = (
        UniqueConstraint("trip_id", "sequence"),
        CheckConstraint(_one_of("kind", STOP_KINDS), name="kind"),
        CheckConstraint(_one_of("status", TRIP_STOP_STATUSES), name="status"),
        CheckConstraint("lat BETWEEN -90 AND 90", name="lat"),
        CheckConstraint("lng BETWEEN -180 AND 180", name="lng"),
        _not_negative("sequence"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    trip_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("trips.id", ondelete="CASCADE"))
    sequence: Mapped[int] = mapped_column(Integer)
    order_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("orders.id", ondelete="RESTRICT"))
    order_stop_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("order_stops.id", ondelete="RESTRICT")
    )
    kind: Mapped[str] = mapped_column(String(16))
    reference: Mapped[str] = mapped_column(String(255))
    name: Mapped[str | None] = mapped_column(String(255))
    address: Mapped[str] = mapped_column(String(255))
    lat: Mapped[float] = mapped_column(Double)
    lng: Mapped[float] = mapped_column(Double)
    demand: Mapped[Any] = mapped_column(JSONB)
    load: Mapped[Any] = mapped_column(JSONB)
    status: Mapped[str] = mapped_column(String(16), default="pending")
    completed_at: Mapped[datetime | None]
