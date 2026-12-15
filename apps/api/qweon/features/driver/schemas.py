"""Invoer en uitvoer van de chauffeursapp. JSON in camelCase, gelijk aan de andere features."""

import datetime as dt
import uuid
from typing import Any, Literal

from pydantic import AwareDatetime, BaseModel, ConfigDict, Field
from pydantic.alias_generators import to_camel


class _In(BaseModel):
    model_config = ConfigDict(extra="forbid", populate_by_name=True, alias_generator=to_camel)


class _Out(BaseModel):
    model_config = ConfigDict(
        populate_by_name=True, serialize_by_alias=True, alias_generator=to_camel
    )


class RevisionIn(_In):
    revision: int = Field(ge=1)


class CompleteStopIn(_In):
    # Alleen gelogd: een al afgeronde stop is de idempotente uitkomst (geen aparte tabel).
    idempotency_key: uuid.UUID
    # Tijd op het toestel, voor offline inhalen; buiten [vrijgave, nu + 5 min] geldt nu.
    completed_at: AwareDatetime | None = None


class NamedOut(_Out):
    id: uuid.UUID
    name: str


class LoginOut(_Out):
    token: str
    expires_at: dt.datetime
    driver: NamedOut
    organisation: NamedOut


class DriverOut(_Out):
    id: uuid.UUID
    name: str
    email: str | None
    phone: str | None


class MeOut(_Out):
    driver: DriverOut
    organisation: NamedOut


class VehicleOut(_Out):
    id: uuid.UUID
    name: str
    plate: str | None
    # Vaste kleur (fleet/colors.py), zodat de app dezelfde kleur toont als de planner.
    color: str


class Coordinates(_Out):
    lat: float
    lng: float


class StopOut(_Out):
    id: uuid.UUID
    sequence: int
    kind: Literal["pickup", "delivery"]
    reference: str
    name: str | None
    address: str
    # Opmerking bij de opdracht (bijvoorbeeld "Code van de poort is 1684").
    note: str | None
    # Aantal pakketjes van de opdracht; leeg als de opdrachtgever het niet opgaf.
    packages: int | None
    # Aard der goederen; leeg als de opdrachtgever het niet opgaf.
    goods: str | None
    coordinates: Coordinates
    demand: Any
    load: Any
    status: Literal["pending", "completed"]
    completed_at: dt.datetime | None


class TripOut(_Out):
    id: uuid.UUID
    date: dt.date
    status: Literal["released", "in_progress", "completed"]
    revision: int
    vehicle: VehicleOut
    distance_meters: int
    duration_seconds: int
    geometry: Any
    stops: list[StopOut]


class TripEnvelope(_Out):
    trip: TripOut | None
