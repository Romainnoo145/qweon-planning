"""Opdrachten (een laad- en een losadres) van een organisatie.

Hoeveelheden in gehele eenheden, gelijk aan het wagenpark en de plandienst: kilogram, liter en
honderdste laadmeter. Coördinaten in double precision, zodat een vingerafdruk na opslaan gelijk
blijft aan die bij het importeren.
"""

import uuid
from datetime import date, datetime
from typing import Any

from sqlalchemy import (
    CheckConstraint,
    Date,
    Double,
    ForeignKey,
    Index,
    Integer,
    String,
    UniqueConstraint,
    Uuid,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from qweon.core.db import Base
from qweon.core.scoping import OrgScoped

ORDER_STATUSES = ("draft", "ready", "planned", "cancelled")
STOP_KINDS = ("pickup", "delivery")
GEOCODE_STATUSES = ("manual", "resolved", "ambiguous", "not_found", "pending")
MAX_QUANTITY = 100_000_000
# Aantal pakketjes (colli) per opdracht: informatie voor planner en chauffeur, geen plancapaciteit.
MAX_PACKAGES = 10_000


def _one_of(column: str, values: tuple[str, ...]) -> str:
    return f"{column} IN ({', '.join(repr(value) for value in values)})"


def _quantity(column: str) -> CheckConstraint:
    return CheckConstraint(
        f"{column} IS NULL OR {column} BETWEEN 1 AND {MAX_QUANTITY}", name=column
    )


class Order(OrgScoped, Base):
    """Een opdracht. external_id is het ID uit het bronbestand, uniek per organisatie."""

    __tablename__ = "orders"
    __table_args__ = (
        UniqueConstraint("organisation_id", "external_id"),
        CheckConstraint(_one_of("status", ORDER_STATUSES), name="status"),
        CheckConstraint("revision >= 1", name="revision"),
        _quantity("weight_kg"),
        _quantity("volume_liters"),
        _quantity("load_meter_hundredths"),
        CheckConstraint(f"packages IS NULL OR packages BETWEEN 1 AND {MAX_PACKAGES}", name="packages"),
        Index("ix_orders_organisation_id_planning_date", "organisation_id", "planning_date"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    external_id: Mapped[str] = mapped_column(String(100))
    reference: Mapped[str] = mapped_column(String(255))
    note: Mapped[str | None] = mapped_column(String(2000))
    planning_date: Mapped[date] = mapped_column(Date)
    weight_kg: Mapped[int | None] = mapped_column(Integer)
    volume_liters: Mapped[int | None] = mapped_column(Integer)
    load_meter_hundredths: Mapped[int | None] = mapped_column(Integer)
    packages: Mapped[int | None] = mapped_column(Integer)
    # Aard der goederen (zoals op een CMR-vrachtbrief): "Koffiebonen", "Drukwerk op pallets".
    goods: Mapped[str | None] = mapped_column(String(200))
    # Busje moet van dezelfde organisatie zijn; dat bewaakt de service.
    preferred_vehicle_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("vehicles.id", ondelete="SET NULL")
    )
    status: Mapped[str] = mapped_column(String(16), default="draft")
    # sha256 van de canonieke JSON van de genormaliseerde bronregel.
    source_fingerprint: Mapped[str] = mapped_column(String(64))
    revision: Mapped[int] = mapped_column(Integer, default=1)
    created_at: Mapped[datetime]
    updated_at: Mapped[datetime]


class OrderStop(OrgScoped, Base):
    """Laad- of losadres van een opdracht, met de uitkomst van de adrescontrole."""

    __tablename__ = "order_stops"
    __table_args__ = (
        UniqueConstraint("order_id", "kind"),
        CheckConstraint(_one_of("kind", STOP_KINDS), name="kind"),
        CheckConstraint(_one_of("geocode_status", GEOCODE_STATUSES), name="geocode_status"),
        CheckConstraint("country_code IN ('NL', 'BE')", name="country_code"),
        CheckConstraint("lat IS NULL OR lat BETWEEN -90 AND 90", name="lat"),
        CheckConstraint("lng IS NULL OR lng BETWEEN -180 AND 180", name="lng"),
        CheckConstraint("(lat IS NULL) = (lng IS NULL)", name="coordinates_pair"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    order_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("orders.id", ondelete="CASCADE"))
    kind: Mapped[str] = mapped_column(String(16))
    name: Mapped[str | None] = mapped_column(String(255))
    address: Mapped[str] = mapped_column(String(255))
    country_code: Mapped[str] = mapped_column(String(2), default="NL", server_default="NL")
    lat: Mapped[float | None] = mapped_column(Double)
    lng: Mapped[float | None] = mapped_column(Double)
    geocode_status: Mapped[str] = mapped_column(String(16), default="pending")
    geocode_note: Mapped[str | None] = mapped_column(String(500))
    candidates: Mapped[Any | None] = mapped_column(JSONB)
