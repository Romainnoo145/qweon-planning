"""Invoer en uitvoer van het wagenparkbeheer. Validatie aan de rand; eenheden omgerekend naar
gehele getallen (kg, liter, honderdste laadmeter)."""

import uuid
from decimal import Decimal
from typing import Any, Self, Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator, model_validator

from qweon.features.fleet.colors import VanColor


class _In(BaseModel):
    model_config = ConfigDict(extra="forbid", populate_by_name=True)


class _Out(BaseModel):
    model_config = ConfigDict(populate_by_name=True, serialize_by_alias=True)


def _text(value: str) -> str:
    value = value.strip()
    if not value:
        raise ValueError("Vul dit veld in.")
    return value


def _optional_text(value: str | None) -> str | None:
    if value is None:
        return None
    value = value.strip()
    return value or None


class PlaceIn(_In):
    country_code: Literal['NL', 'BE'] = Field(default='NL', alias='countryCode')
    name: str = Field(max_length=100)
    address: str = Field(max_length=255)
    latitude: Decimal = Field(ge=-90, le=90, max_digits=9, decimal_places=6)
    longitude: Decimal = Field(ge=-180, le=180, max_digits=9, decimal_places=6)
    active: bool = True
    is_default: bool = Field(default=False, alias="isDefault")

    _name = field_validator("name", "address")(_text)

    @model_validator(mode="after")
    def _default_is_active(self) -> Self:
        if self.is_default and not self.active:
            raise ValueError("Een inactief adres kan geen standaard vertrekadres zijn.")
        return self


class PlaceUpdate(PlaceIn):
    revision: int = Field(ge=1)


class PlaceOut(_Out):
    country_code: Literal['NL', 'BE'] = Field(default='NL', alias='countryCode')
    id: uuid.UUID
    name: str
    address: str
    latitude: float
    longitude: float
    active: bool
    is_default: bool = Field(alias="isDefault")
    revision: int


class VehicleIn(_In):
    name: str = Field(max_length=100)
    plate: str | None = Field(default=None, max_length=30)
    capacity_kg: int = Field(alias="capacityKg", ge=1, le=100_000)
    volume_m3: Decimal | None = Field(
        default=None, alias="volumeM3", ge=Decimal("0.001"), le=1000, decimal_places=3
    )
    load_meters: Decimal | None = Field(
        default=None, alias="loadMeters", ge=Decimal("0.01"), le=100, decimal_places=2
    )
    depot_id: uuid.UUID | None = Field(default=None, alias="depotId")
    return_to_depot: bool = Field(default=True, alias="returnToDepot")
    default_driver_id: uuid.UUID | None = Field(default=None, alias="defaultDriverId")
    # Weglaten: bij aanmaken de minst gebruikte kleur, bij wijzigen de huidige houden.
    color: VanColor | None = None
    active: bool = True

    _name = field_validator("name")(_text)
    _plate = field_validator("plate")(_optional_text)


class VehicleUpdate(VehicleIn):
    revision: int = Field(ge=1)


class VehicleOut(_Out):
    id: uuid.UUID
    name: str
    plate: str | None
    color: str
    capacity_kg: int = Field(alias="capacityKg")
    volume_m3: float | None = Field(alias="volumeM3")
    load_meters: float | None = Field(alias="loadMeters")
    depot_id: uuid.UUID | None = Field(alias="depotId")
    return_to_depot: bool = Field(alias="returnToDepot")
    default_driver_id: uuid.UUID | None = Field(alias="defaultDriverId")
    active: bool
    revision: int


class DriverIn(_In):
    name: str = Field(max_length=200)
    email: EmailStr | None = None
    phone: str | None = Field(default=None, max_length=30)
    active: bool = True
    app_access: bool = Field(default=False, alias="appAccess")

    _name = field_validator("name")(_text)
    _phone = field_validator("phone")(_optional_text)

    @field_validator("email", mode="before")
    @classmethod
    def _blank_email(cls, value: Any) -> Any:
        return None if isinstance(value, str) and not value.strip() else value

    @field_validator("email", mode="after")
    @classmethod
    def _email(cls, value: str | None) -> str | None:
        return None if value is None else value.strip().lower()

    @model_validator(mode="after")
    def _app_access_needs_email(self) -> Self:
        if self.app_access and self.email is None:
            raise ValueError("Vul een e-mailadres in om app-toegang te geven.")
        return self


class DriverUpdate(DriverIn):
    revision: int = Field(ge=1)


class DriverOut(_Out):
    id: uuid.UUID
    name: str
    email: str | None
    phone: str | None
    active: bool
    app_access: bool = Field(alias="appAccess")
    revision: int
    # Alleen gevuld direct nadat een login is gemaakt of vernieuwd; wordt nergens bewaard.
    initial_password: str | None = Field(default=None, alias="initialPassword")


class RevisionIn(_In):
    revision: int = Field(ge=1)


class FleetOut(_Out):
    places: list[PlaceOut]
    vehicles: list[VehicleOut]
    drivers: list[DriverOut]
