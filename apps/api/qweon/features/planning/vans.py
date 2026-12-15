"""Gekozen busjes voor een berekening: actief, met vertrekadres, beschikbare chauffeur en de
capaciteit voor iedere gekozen maat. Deel van de snapshot (zie snapshot.py)."""

import datetime as dt
import uuid
from dataclasses import dataclass
from typing import Any

from sqlalchemy import or_
from sqlalchemy.ext.asyncio import AsyncSession

from qweon.core.errors import DomainError, not_found
from qweon.core.roles import Principal
from qweon.core.scoping import get_scoped, scoped_select
from qweon.features.fleet.models import Driver, Place, Vehicle
from qweon.features.planning.models import Trip

CAPACITY = {
    "weightKg": "capacity_kg",
    "volumeLiters": "capacity_liters",
    "loadMeterHundredths": "capacity_load_meter_hundredths",
}
CAPACITY_LABEL = {"volumeLiters": "het volume", "loadMeterHundredths": "de laadmeters"}
BUSY = ("released", "in_progress")


@dataclass
class Van:
    vehicle: Vehicle
    depot: Place
    driver: Driver | None

    def capacity(self, dimensions: list[str]) -> dict[str, int]:
        return {d: int(getattr(self.vehicle, CAPACITY[d])) for d in dimensions}

    def planner_input(self, dimensions: list[str]) -> dict[str, Any]:
        start = [float(self.depot.longitude), float(self.depot.latitude)]
        van: dict[str, Any] = {
            "id": str(self.vehicle.id),
            "capacity": self.capacity(dimensions),
            "start": start,
        }
        if self.driver is not None:
            van["driverId"] = str(self.driver.id)
        if self.vehicle.return_to_depot:
            van["end"] = start
        return van


async def _depot(
    db: AsyncSession, principal: Principal, vehicle: Vehicle, default: list[Place | None]
) -> Place:
    """Eigen vertrekadres, of anders het standaardadres van de organisatie."""
    if vehicle.depot_id is not None:
        place = await get_scoped(db, Place, vehicle.depot_id, principal)
    else:
        if not default:
            statement = scoped_select(Place, principal).where(Place.is_default)
            default.append((await db.execute(statement)).scalar_one_or_none())
        place = default[0]
    if place is None or not place.active:
        raise DomainError(
            422, "VEHICLE_NO_DEPOT", f"Kies een vertrekadres voor {vehicle.name}."
        )
    return place


async def _driver(db: AsyncSession, principal: Principal, vehicle: Vehicle) -> Driver | None:
    if vehicle.default_driver_id is None:
        return None
    driver = await get_scoped(db, Driver, vehicle.default_driver_id, principal)
    if driver is None or not driver.active:
        raise DomainError(
            422,
            "DRIVER_INACTIVE",
            f"De chauffeur van {vehicle.name} is niet actief. Kies een andere chauffeur.",
        )
    return driver


def _capacity(vehicle: Vehicle, dimensions: list[str]) -> None:
    for dimension in dimensions[1:]:
        if getattr(vehicle, CAPACITY[dimension]) is None:
            raise DomainError(
                422,
                "VEHICLE_CAPACITY_MISSING",
                f"Vul {CAPACITY_LABEL[dimension]} in bij {vehicle.name}, "
                "of reken zonder deze maat.",
            )


async def _busy(db: AsyncSession, principal: Principal, day: dt.date, vans: list[Van]) -> None:
    vehicles = {van.vehicle.id: van for van in vans}
    drivers = {van.driver.id: van for van in vans if van.driver is not None}
    statement = scoped_select(Trip, principal).where(
        Trip.planning_date == day,
        Trip.status.in_(BUSY),
        or_(Trip.vehicle_id.in_(vehicles), Trip.driver_id.in_(drivers)),
    )
    for trip in (await db.execute(statement)).scalars():
        if trip.vehicle_id in vehicles:
            name = vehicles[trip.vehicle_id].vehicle.name
            raise DomainError(
                409, "VEHICLE_BUSY", f"{name} heeft op deze dag al een vrijgegeven rit."
            )
        driver = drivers[trip.driver_id].driver
        raise DomainError(
            409,
            "DRIVER_BUSY",
            f"{driver.name if driver else 'De chauffeur'} rijdt op deze dag al een vrijgegeven rit.",
        )


async def load_vans(
    db: AsyncSession,
    principal: Principal,
    day: dt.date,
    vehicle_ids: list[uuid.UUID],
    dimensions: list[str],
) -> dict[str, Van]:
    """Busjes in de gekozen volgorde, per id-tekst. Alleen lezen."""
    default: list[Place | None] = []
    vans: list[Van] = []
    for vehicle_id in vehicle_ids:
        vehicle = await get_scoped(db, Vehicle, vehicle_id, principal)
        if vehicle is None:
            raise not_found("Dit busje")
        if not vehicle.active:
            raise DomainError(422, "VEHICLE_INACTIVE", f"{vehicle.name} is niet actief.")
        depot = await _depot(db, principal, vehicle, default)
        driver = await _driver(db, principal, vehicle)
        _capacity(vehicle, dimensions)
        vans.append(Van(vehicle=vehicle, depot=depot, driver=driver))
    await _busy(db, principal, day, vans)
    return {str(van.vehicle.id): van for van in vans}
