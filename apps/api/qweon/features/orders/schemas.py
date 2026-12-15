"""Opdrachten valideren en hoeveelheden omrekenen naar kg, liter en honderdste laadmeter.
Ontbrekend gewicht of locatie levert een concept met een melding op."""

import math
import uuid
import datetime as dt
from decimal import Decimal
from typing import Any, Literal, Self

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from qweon.features.orders.models import MAX_PACKAGES, MAX_QUANTITY

MAX_IMPORT_ORDERS = 100
# Veld -> (factor naar gehele eenheid, naam in de melding).
SCALES = {
    "weight_kg": (1, "Gewicht"),
    "volume_m3": (1000, "Volume"),
    "load_meters": (100, "Laadmeters"),
}

StopKind = Literal["pickup", "delivery"]
Existing = Literal["same", "changed"]


class _In(BaseModel):
    model_config = ConfigDict(extra="forbid", populate_by_name=True)


class _Row(BaseModel):
    """Regel uit een bronbestand: onbekende velden worden genegeerd, zoals in de oude import."""

    model_config = ConfigDict(extra="ignore", populate_by_name=True)


class _Out(BaseModel):
    model_config = ConfigDict(populate_by_name=True, serialize_by_alias=True)


def _required(value: str) -> str:
    value = value.strip()
    if not value:
        raise ValueError("Vul dit veld in.")
    return value


def _present(value: str | None) -> str:
    """Mag worden weggelaten, maar niet leeg of null zijn."""
    if value is None:
        raise ValueError("Vul dit veld in.")
    return _required(value)


def _optional(value: str | None) -> str | None:
    if value is None:
        return None
    return value.strip() or None


def _number(value: Any) -> Any:
    """Alleen echte, eindige getallen; geen tekst of true/false."""
    if value is None:
        return None
    if isinstance(value, bool) or not isinstance(value, int | float | Decimal):
        raise ValueError("Vul een getal in.")
    if isinstance(value, float) and not math.isfinite(value):
        raise ValueError("Vul een eindig getal in.")
    return Decimal(repr(value)) if isinstance(value, float) else value


def _packages(value: Any) -> Any:
    """Aantal pakketjes: een heel getal van 1 tot en met 10.000, of leeg."""
    if value is None:
        return None
    if isinstance(value, bool) or not isinstance(value, int) or not 1 <= value <= MAX_PACKAGES:
        raise ValueError("Vul een heel aantal pakketjes in, van 1 tot 10.000.")
    return value


def _iso_date(value: Any) -> Any:
    """Alleen JJJJ-MM-DD; geen tijdstempels of getallen."""
    if isinstance(value, dt.date) and not isinstance(value, dt.datetime):
        return value
    if value is None or (isinstance(value, str) and len(value) == 10):
        return value
    raise ValueError("Vul een datum in als JJJJ-MM-DD.")


def scaled(value: Decimal | None, factor: int, label: str) -> int | None:
    """Naar gehele eenheden; meer decimalen dan de eenheid toelaat is een fout."""
    if value is None:
        return None
    if not value.is_finite() or value <= 0:
        raise ValueError(f"{label} moet een positief getal zijn.")
    whole = value * factor
    if whole != whole.to_integral_value():
        raise ValueError(f"{label} heeft meer decimalen dan toegestaan.")
    if whole > MAX_QUANTITY:
        raise ValueError(f"{label} is te groot.")
    return int(whole)


class Coordinates(_In):
    lat: float = Field(ge=-90, le=90, allow_inf_nan=False)
    lng: float = Field(ge=-180, le=180, allow_inf_nan=False)

    @field_validator("lat", "lng", mode="before")
    @classmethod
    def _numeric(cls, value: Any) -> Any:
        if isinstance(value, bool) or not isinstance(value, int | float):
            raise ValueError("Vul een getal in.")
        return value


class StopIn(_Row):
    country_code: Literal['NL', 'BE'] = Field(default='NL', alias='countryCode')
    name: str | None = Field(default=None, max_length=255)
    address: str = Field(max_length=255)
    coordinates: Coordinates | None = None

    _address = field_validator("address")(_required)
    _name = field_validator("name")(_optional)


class _Quantities(BaseModel):
    weight_kg: Decimal | None = Field(default=None, alias="weightKg")
    volume_m3: Decimal | None = Field(default=None, alias="volumeM3")
    load_meters: Decimal | None = Field(default=None, alias="loadMeters")
    packages: int | None = None

    _numbers = field_validator("weight_kg", "volume_m3", "load_meters", mode="before")(_number)
    _packages = field_validator("packages", mode="before")(_packages)

    @model_validator(mode="after")
    def _precision(self) -> Self:
        for field, (factor, label) in SCALES.items():
            if field in self.model_fields_set:
                scaled(getattr(self, field), factor, label)
        return self


class OrderRowIn(_Quantities, _Row):
    id: str = Field(max_length=100)
    reference: str | None = Field(default=None, max_length=255)
    note: str | None = Field(default=None, max_length=2000)
    goods: str | None = Field(default=None, max_length=200)
    pickup: StopIn
    delivery: StopIn

    _id = field_validator("id")(_required)
    _texts = field_validator("reference", "note", "goods")(_optional)


class ImportIn(_Row):
    date: dt.date
    orders: list[OrderRowIn] = Field(min_length=1, max_length=MAX_IMPORT_ORDERS)

    _date = field_validator("date", mode="before")(_iso_date)

    @model_validator(mode="after")
    def _unique_ids(self) -> Self:
        seen: set[str] = set()
        for row in self.orders:
            if row.id in seen:
                raise ValueError(f"Opdracht-ID {row.id} komt dubbel voor.")
            seen.add(row.id)
        return self


class OrderCreate(OrderRowIn):
    model_config = ConfigDict(extra="forbid", populate_by_name=True)

    date: dt.date
    preferred_vehicle_id: uuid.UUID | None = Field(default=None, alias="preferredVehicleId")

    _date = field_validator("date", mode="before")(_iso_date)


class StopPatch(_In):
    country_code: Literal['NL', 'BE'] = Field(default='NL', alias='countryCode')
    name: str | None = Field(default=None, max_length=255)
    address: str | None = Field(default=None, max_length=255)
    coordinates: Coordinates | None = None

    _address = field_validator("address")(_present)
    _name = field_validator("name")(_optional)


class OrderPatch(_Quantities, _In):
    """Alleen meegestuurde velden wijzigen; null wist een optioneel veld."""

    revision: int = Field(ge=1)
    id: str | None = None
    reference: str | None = Field(default=None, max_length=255)
    note: str | None = Field(default=None, max_length=2000)
    goods: str | None = Field(default=None, max_length=200)
    date: dt.date | None = None
    preferred_vehicle_id: uuid.UUID | None = Field(default=None, alias="preferredVehicleId")
    pickup: StopPatch | None = None
    delivery: StopPatch | None = None

    _texts = field_validator("reference", "note", "goods")(_optional)
    _date = field_validator("date", mode="before")(_iso_date)


class RevisionIn(_In):
    revision: int = Field(ge=1)


class ResolveIn(_In):
    address: str | None = Field(default=None, max_length=255)

    _address = field_validator("address")(_optional)


class StopSource(_Out):
    """Genormaliseerd laad- of losadres zoals het in de vingerafdruk telt."""

    country_code: Literal['NL', 'BE'] = Field(default='NL', alias='countryCode')
    name: str | None
    address: str
    coordinates: Coordinates | None


class OrderSource(_Out):
    """Genormaliseerde bronregel; de vingerafdruk is de sha256 van de canonieke JSON hiervan."""

    id: str
    reference: str
    note: str | None
    weight_kg: int | None = Field(alias="weightKg")
    volume_liters: int | None = Field(alias="volumeLiters")
    load_meter_hundredths: int | None = Field(alias="loadMeterHundredths")
    # Optionele metadata houdt oude vingerafdrukken geldig (normalise.fingerprint).
    packages: int | None = None
    goods: str | None = None
    pickup: StopSource
    delivery: StopSource


class PreviewRow(OrderSource):
    issues: list[str]
    existing: Existing | None


class PreviewSummary(_Out):
    total: int
    ready: int
    draft: int
    new: int
    same: int
    changed: int


class PreviewOut(_Out):
    date: dt.date
    orders: list[PreviewRow]
    summary: PreviewSummary


class CommitOut(_Out):
    created: list[str]
    unchanged: list[str]


class StopOut(_Out):
    country_code: Literal['NL', 'BE'] = Field(default='NL', alias='countryCode')
    kind: StopKind
    name: str | None
    address: str
    coordinates: Coordinates | None
    geocode_status: str = Field(alias="geocodeStatus")
    geocode_note: str | None = Field(alias="geocodeNote")
    candidates: Any | None


class OrderOut(_Out):
    execution_status: Literal['not_started', 'in_progress', 'completed'] | None = Field(default=None, alias='executionStatus')
    id: uuid.UUID
    external_id: str = Field(alias="externalId")
    reference: str
    note: str | None
    date: dt.date
    weight_kg: int | None = Field(alias="weightKg")
    volume_m3: float | None = Field(alias="volumeM3")
    load_meters: float | None = Field(alias="loadMeters")
    packages: int | None
    goods: str | None
    preferred_vehicle_id: uuid.UUID | None = Field(alias="preferredVehicleId")
    status: str
    issues: list[str]
    revision: int
    pickup: StopOut
    delivery: StopOut


class OrderListOut(_Out):
    date: dt.date
    counts: dict[str, int]
    orders: list[OrderOut]
