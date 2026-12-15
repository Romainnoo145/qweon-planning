"""Vrijgegeven ritten van één dag voor het scherm Dagplanning, op naam van het busje."""

import datetime as dt
import uuid

from sqlalchemy.ext.asyncio import AsyncSession

from qweon.core.roles import Principal
from qweon.core.scoping import scoped_select
from qweon.features.fleet.models import Driver, Vehicle
from qweon.features.planning.models import Trip, TripStop
from qweon.features.planning.schemas import TripOut


async def _rows[T: (Vehicle, Driver)](
    db: AsyncSession, principal: Principal, model: type[T], ids: set[uuid.UUID]
) -> dict[uuid.UUID, T]:
    if not ids:
        return {}
    statement = scoped_select(model, principal).where(model.id.in_(ids))
    return {row.id: row for row in (await db.execute(statement)).scalars()}


async def trip_ids(
    db: AsyncSession, principal: Principal, proposal_id: uuid.UUID
) -> dict[uuid.UUID, uuid.UUID]:
    """Rit per busje van één voorstel (leeg voor een concept)."""
    statement = scoped_select(Trip, principal).where(Trip.proposal_id == proposal_id)
    return {trip.vehicle_id: trip.id for trip in (await db.execute(statement)).scalars()}


async def list_trips(db: AsyncSession, principal: Principal, day: dt.date) -> list[TripOut]:
    statement = scoped_select(Trip, principal).where(Trip.planning_date == day)
    trips = list((await db.execute(statement)).scalars())
    vehicles = await _rows(db, principal, Vehicle, {trip.vehicle_id for trip in trips})
    drivers = await _rows(db, principal, Driver, {trip.driver_id for trip in trips})
    counts: dict[uuid.UUID, int] = {trip.id: 0 for trip in trips}
    completed: dict[uuid.UUID, list[uuid.UUID]] = {trip.id: [] for trip in trips}
    if trips:
        stops = (
            scoped_select(TripStop, principal)
            .where(TripStop.trip_id.in_(counts))
            .order_by(TripStop.trip_id, TripStop.sequence)
        )
        for stop in (await db.execute(stops)).scalars():
            counts[stop.trip_id] += 1
            if stop.status == "completed":
                completed[stop.trip_id].append(stop.order_stop_id)
    trips.sort(key=lambda trip: (vehicles[trip.vehicle_id].name.casefold(), trip.released_at))
    return [
        TripOut(
            id=trip.id,
            vehicle_id=trip.vehicle_id,
            vehicle_name=vehicles[trip.vehicle_id].name,
            plate=vehicles[trip.vehicle_id].plate,
            vehicle_color=vehicles[trip.vehicle_id].color,
            driver_id=trip.driver_id,
            driver_name=drivers[trip.driver_id].name,
            status=trip.status,
            revision=trip.revision,
            distance_meters=trip.distance_meters,
            duration_seconds=trip.duration_seconds,
            released_at=trip.released_at,
            stop_count=counts[trip.id],
            completed_count=len(completed[trip.id]),
            completed_stop_ids=completed[trip.id],
            geometry=trip.geometry,
        )
        for trip in trips
    ]
