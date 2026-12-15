"""Adresboek, busjes en chauffeurs van een organisatie.

Capaciteit in gehele eenheden, gelijk aan de plandienst: kilogram, liter en honderdste
laadmeter. Zo ontstaan geen afrondingsverschillen tussen API, plandienst en scherm.
"""

import uuid
from datetime import datetime
from decimal import Decimal

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    String,
    Uuid,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column

from qweon.core.db import Base
from qweon.core.scoping import OrgScoped


class Place(OrgScoped, Base):
    """Vast adres: vertrekpunt van busjes, of later een vast laad- of losadres.

    Hooguit één actief adres per organisatie is het standaard vertrekadres.
    """

    __tablename__ = "places"
    __table_args__ = (
        CheckConstraint("latitude BETWEEN -90 AND 90", name="latitude"),
        CheckConstraint("longitude BETWEEN -180 AND 180", name="longitude"),
        CheckConstraint("NOT is_default OR active", name="default_is_active"),
        CheckConstraint("country_code IN ('NL', 'BE')", name="country_code"),
        Index(
            "uq_places_default_per_organisation",
            "organisation_id",
            unique=True,
            postgresql_where=text("is_default"),
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    name: Mapped[str] = mapped_column(String(100))
    address: Mapped[str] = mapped_column(String(255))
    country_code: Mapped[str] = mapped_column(String(2), default="NL", server_default="NL")
    latitude: Mapped[Decimal] = mapped_column(Numeric(9, 6))
    longitude: Mapped[Decimal] = mapped_column(Numeric(9, 6))
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    is_default: Mapped[bool] = mapped_column(Boolean, default=False)
    revision: Mapped[int] = mapped_column(Integer, default=1)
    created_at: Mapped[datetime]
    updated_at: Mapped[datetime]


class Driver(OrgScoped, Base):
    """Chauffeur. Naam en contact staan hier; een login (gebruiker met rol driver) bestaat
    alleen als de chauffeur app-toegang heeft of heeft gehad."""

    __tablename__ = "drivers"
    __table_args__ = (
        CheckConstraint(
            "NOT app_access OR (email IS NOT NULL AND user_id IS NOT NULL)",
            name="app_access_needs_login",
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="RESTRICT"), unique=True
    )
    name: Mapped[str] = mapped_column(String(200))
    email: Mapped[str | None] = mapped_column(String(254))
    phone: Mapped[str | None] = mapped_column(String(30))
    app_access: Mapped[bool] = mapped_column(Boolean, default=False)
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    revision: Mapped[int] = mapped_column(Integer, default=1)
    created_at: Mapped[datetime]
    updated_at: Mapped[datetime]


class Vehicle(OrgScoped, Base):
    __tablename__ = "vehicles"
    __table_args__ = (
        CheckConstraint("capacity_kg BETWEEN 1 AND 100000", name="capacity_kg"),
        CheckConstraint(
            "capacity_liters IS NULL OR capacity_liters BETWEEN 1 AND 1000000",
            name="capacity_liters",
        ),
        CheckConstraint(
            "capacity_load_meter_hundredths IS NULL "
            "OR capacity_load_meter_hundredths BETWEEN 1 AND 10000",
            name="capacity_load_meter_hundredths",
        ),
        CheckConstraint(
            "color IN ('petrol', 'pruim', 'bos', 'roest', 'indigo', 'oker', 'framboos', "
            "'teal', 'leisteen', 'olijf')",
            name="color",
        ),
        # Een chauffeur is standaard aan hooguit één busje gekoppeld.
        Index(
            "uq_vehicles_default_driver_id",
            "default_driver_id",
            unique=True,
            postgresql_where=text("default_driver_id IS NOT NULL"),
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    name: Mapped[str] = mapped_column(String(100))
    plate: Mapped[str | None] = mapped_column(String(30))
    # Vaste kleur (colors.py): lijst, kaart en chauffeursapp tonen het busje in deze kleur.
    color: Mapped[str] = mapped_column(String(20))
    capacity_kg: Mapped[int] = mapped_column(Integer)
    capacity_liters: Mapped[int | None] = mapped_column(Integer)
    capacity_load_meter_hundredths: Mapped[int | None] = mapped_column(Integer)
    # Vertrekadres uit het adresboek; leeg betekent: het standaardadres van de organisatie.
    depot_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("places.id", ondelete="RESTRICT")
    )
    return_to_depot: Mapped[bool] = mapped_column(Boolean, default=True)
    default_driver_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("drivers.id", ondelete="SET NULL")
    )
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    revision: Mapped[int] = mapped_column(Integer, default=1)
    created_at: Mapped[datetime]
    updated_at: Mapped[datetime]
