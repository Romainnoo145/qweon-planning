"""Invoer en uitvoer van routevoorstellen. Hoeveelheden in gehele eenheden, met dezelfde namen als
de plandienst: weightKg, volumeLiters en loadMeterHundredths."""

import datetime as dt
import uuid
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator
from pydantic.alias_generators import to_camel

Dimension = Literal["weightKg", "volumeLiters", "loadMeterHundredths"]
MAX_REORDER_STOPS = 200


class _In(BaseModel):
    model_config = ConfigDict(extra="forbid", populate_by_name=True, alias_generator=to_camel)


class _Out(BaseModel):
    model_config = ConfigDict(
        populate_by_name=True, serialize_by_alias=True, alias_generator=to_camel
    )


class ProposalIn(_In):
    round_mode: Literal['paired', 'single_depot_round'] = 'paired'
    # Geen maximum hier: meer dan tien busjes geeft PLAN_LIMIT_VANS in de service.
    vehicle_ids: list[uuid.UUID]
    dimensions: list[Dimension] = Field(default_factory=lambda: ["weightKg"])

    @field_validator("vehicle_ids")
    @classmethod
    def _unique_vehicles(cls, value: list[uuid.UUID]) -> list[uuid.UUID]:
        if len(set(value)) != len(value):
            raise ValueError("Kies ieder busje één keer.")
        return value

    @field_validator("dimensions")
    @classmethod
    def _weight_first(cls, value: list[str]) -> list[str]:
        if not value or value[0] != "weightKg":
            raise ValueError("Gewicht telt altijd mee en staat voorop.")
        if len(set(value)) != len(value):
            raise ValueError("Noem iedere maat één keer.")
        return value


class ReorderIn(_In):
    revision: int
    vehicle_id: uuid.UUID
    order_stop_ids: list[uuid.UUID] = Field(min_length=1, max_length=MAX_REORDER_STOPS)


class TransferIn(_In):
    revision: int
    source_vehicle_id: uuid.UUID
    target_vehicle_id: uuid.UUID
    order_ids: list[uuid.UUID] = Field(min_length=1, max_length=100)
    before_order_stop_id: uuid.UUID | None = None


class RouteDriverIn(_In):
    revision: int
    # Verplicht veld; null wist de chauffeur van deze route.
    driver_id: uuid.UUID | None


class RevisionIn(_In):
    revision: int


class LatLng(_Out):
    lat: float
    lng: float


class ProposalStopOut(_Out):
    order_stop_id: uuid.UUID
    order_id: uuid.UUID
    reference: str
    kind: str
    name: str | None
    address: str
    coordinates: LatLng | None
    # Pakketjes van de opdracht (bij ophalen erin, bij afleveren eruit); leeg als onbekend.
    packages: int | None
    # Aard der goederen; leeg als onbekend.
    goods: str | None
    load: dict[str, int]
    remaining: dict[str, int]


class RouteOut(_Out):
    vehicle_id: uuid.UUID
    vehicle_name: str
    plate: str | None
    # Vaste kleur van het busje (fleet/colors.py): lijn en stops op de kaart.
    vehicle_color: str
    driver_id: uuid.UUID | None
    driver_name: str | None
    capacity: dict[str, int]
    distance_meters: int
    duration_seconds: int
    geometry: Any | None
    manual: bool
    stops: list[ProposalStopOut]
    # Rit die bij vrijgeven voor deze route is gemaakt; null in een concept.
    trip_id: uuid.UUID | None = None


class UnassignedOut(_Out):
    order_id: uuid.UUID
    reference: str
    reason: str


class NotPlannableOut(_Out):
    order_id: uuid.UUID
    reference: str
    issues: list[str]


class ProposalOut(_Out):
    round_mode: Literal['paired', 'single_depot_round'] = 'paired'
    warnings: list[str] = Field(default_factory=list)
    id: uuid.UUID
    date: dt.date
    status: str
    revision: int
    dimensions: list[str]
    engine: str
    calculated_at: dt.datetime
    released_at: dt.datetime | None = None
    routes: list[RouteOut]
    unassigned: list[UnassignedOut]
    not_plannable: list[NotPlannableOut]


class TripOut(_Out):
    id: uuid.UUID
    vehicle_id: uuid.UUID
    vehicle_name: str
    plate: str | None
    # Vaste kleur van het busje (fleet/colors.py): lijn en stops op de kaart.
    vehicle_color: str
    driver_id: uuid.UUID
    driver_name: str
    status: str
    revision: int
    distance_meters: int
    duration_seconds: int
    released_at: dt.datetime
    stop_count: int
    completed_count: int
    # Afgemelde stops (orderStopId uit het voorstel), in rijvolgorde: vinkjes in de web-lijst.
    completed_stop_ids: list[uuid.UUID]
    geometry: Any | None
