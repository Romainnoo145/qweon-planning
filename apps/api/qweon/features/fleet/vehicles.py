"""Busjes: opslaan met revisiecontrole, binnen de eigen organisatie."""

import logging
import uuid
from datetime import datetime
from decimal import Decimal

from sqlalchemy import func
from sqlalchemy.ext.asyncio import AsyncSession

from qweon.core.errors import DomainError, check_revision, not_found
from qweon.core.roles import Principal
from qweon.core.scoping import get_scoped, scoped_select, scoped_update
from qweon.features.fleet.colors import next_color
from qweon.features.fleet.models import Driver, Place, Vehicle
from qweon.features.fleet.schemas import VehicleIn, VehicleOut, VehicleUpdate

logger = logging.getLogger("qweon.fleet")


def vehicle_out(vehicle: Vehicle) -> VehicleOut:
    liters = vehicle.capacity_liters
    hundredths = vehicle.capacity_load_meter_hundredths
    return VehicleOut(
        id=vehicle.id,
        name=vehicle.name,
        plate=vehicle.plate,
        color=vehicle.color,
        capacity_kg=vehicle.capacity_kg,
        volume_m3=None if liters is None else liters / 1000,
        load_meters=None if hundredths is None else hundredths / 100,
        depot_id=vehicle.depot_id,
        return_to_depot=vehicle.return_to_depot,
        default_driver_id=vehicle.default_driver_id,
        active=vehicle.active,
        revision=vehicle.revision,
    )


async def list_vehicles(db: AsyncSession, principal: Principal) -> list[VehicleOut]:
    rows = await db.execute(
        scoped_select(Vehicle, principal).order_by(func.lower(Vehicle.name), Vehicle.id)
    )
    return [vehicle_out(vehicle) for vehicle in rows.scalars()]


def _whole(value: Decimal | None, factor: int) -> int | None:
    return None if value is None else int(value * factor)


async def _check_references(
    db: AsyncSession, principal: Principal, vehicle: Vehicle, data: VehicleIn
) -> None:
    """Een nieuw gekozen vertrekadres of vaste chauffeur moet bestaan en actief zijn.
    Een eerder gekozen, inmiddels inactieve keuze blokkeert andere wijzigingen niet."""
    if data.depot_id is not None and data.depot_id != vehicle.depot_id:
        place = await get_scoped(db, Place, data.depot_id, principal)
        if place is None or not place.active:
            raise DomainError(422, "unknown_place", "Kies een actief adres uit het adresboek.")
    if data.default_driver_id is not None and data.default_driver_id != vehicle.default_driver_id:
        driver = await get_scoped(db, Driver, data.default_driver_id, principal)
        if driver is None or not driver.active:
            raise DomainError(422, "unknown_driver", "Kies een actieve chauffeur.")


async def _apply(
    db: AsyncSession, principal: Principal, vehicle: Vehicle, data: VehicleIn, now: datetime
) -> None:
    await _check_references(db, principal, vehicle, data)
    if data.default_driver_id is not None:
        # Een chauffeur hoort standaard bij één busje: haal hem bij andere busjes weg.
        await db.execute(
            scoped_update(Vehicle, principal)
            .where(
                Vehicle.default_driver_id == data.default_driver_id,
                Vehicle.id != vehicle.id,
            )
            .values(default_driver_id=None, revision=Vehicle.revision + 1, updated_at=now)
        )
    vehicle.name = data.name
    vehicle.plate = data.plate
    if data.color is not None:
        vehicle.color = data.color
    vehicle.capacity_kg = data.capacity_kg
    vehicle.capacity_liters = _whole(data.volume_m3, 1000)
    vehicle.capacity_load_meter_hundredths = _whole(data.load_meters, 100)
    vehicle.depot_id = data.depot_id
    vehicle.return_to_depot = data.return_to_depot
    vehicle.default_driver_id = data.default_driver_id
    vehicle.active = data.active
    vehicle.updated_at = now


async def create_vehicle(
    db: AsyncSession, principal: Principal, now: datetime, data: VehicleIn
) -> VehicleOut:
    in_use = await db.execute(
        scoped_select(Vehicle, principal).where(Vehicle.active.is_(True)).with_only_columns(
            Vehicle.color
        )
    )
    vehicle = Vehicle(
        id=uuid.uuid4(),
        organisation_id=principal.require_organisation(),
        color=next_color(in_use.scalars()),
        created_at=now,
    )
    await _apply(db, principal, vehicle, data, now)
    db.add(vehicle)
    await db.commit()
    logger.info("vehicle_created", extra={"vehicle_id": str(vehicle.id)})
    return vehicle_out(vehicle)


async def update_vehicle(
    db: AsyncSession,
    principal: Principal,
    now: datetime,
    vehicle_id: uuid.UUID,
    data: VehicleUpdate,
) -> VehicleOut:
    vehicle = await get_scoped(db, Vehicle, vehicle_id, principal, for_update=True)
    if vehicle is None:
        raise not_found("Dit busje")
    check_revision(data.revision, vehicle.revision)
    await _apply(db, principal, vehicle, data, now)
    vehicle.revision += 1
    await db.commit()
    return vehicle_out(vehicle)
