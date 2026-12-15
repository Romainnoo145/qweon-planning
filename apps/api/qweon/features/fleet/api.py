"""Wagenparkbeheer: adresboek, busjes en chauffeurs (beheerder en planner)."""

import uuid
from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, Depends, Request, status

from qweon.core.db import DbSession
from qweon.core.roles import Principal, Role
from qweon.features.auth.access import require
from qweon.features.fleet import drivers, places, vehicles
from qweon.features.fleet.lookup import LookupIn, LookupOut, lookup_place
from qweon.features.fleet.schemas import (
    DriverIn,
    DriverOut,
    DriverUpdate,
    FleetOut,
    PlaceIn,
    PlaceOut,
    PlaceUpdate,
    RevisionIn,
    VehicleIn,
    VehicleOut,
    VehicleUpdate,
)

router = APIRouter(prefix="/api/fleet", tags=["fleet"])

Planner = Annotated[Principal, Depends(require(Role.ORG_ADMIN, Role.PLANNER))]


def _now(request: Request) -> datetime:
    """Tijd uit de geïnjecteerde klok."""
    now: datetime = request.app.state.clock.now()
    return now


@router.get("")
async def fleet(principal: Planner, db: DbSession) -> FleetOut:
    return FleetOut(
        places=await places.list_places(db, principal),
        vehicles=await vehicles.list_vehicles(db, principal),
        drivers=await drivers.list_drivers(db, principal),
    )


@router.post("/places", status_code=status.HTTP_201_CREATED)
async def create_place(
    body: PlaceIn, principal: Planner, request: Request, db: DbSession
) -> PlaceOut:
    return await places.create_place(db, principal, _now(request), body)


@router.post("/places/lookup")
async def lookup(body: LookupIn, _: Planner, request: Request) -> LookupOut:
    """Locatie van een Nederlands adres zoeken; slaat niets op."""
    return await lookup_place(request.app.state.planner, body)


@router.put("/places/{place_id}")
async def update_place(
    place_id: uuid.UUID, body: PlaceUpdate, principal: Planner, request: Request, db: DbSession
) -> PlaceOut:
    return await places.update_place(db, principal, _now(request), place_id, body)


@router.post("/vehicles", status_code=status.HTTP_201_CREATED)
async def create_vehicle(
    body: VehicleIn, principal: Planner, request: Request, db: DbSession
) -> VehicleOut:
    return await vehicles.create_vehicle(db, principal, _now(request), body)


@router.put("/vehicles/{vehicle_id}")
async def update_vehicle(
    vehicle_id: uuid.UUID,
    body: VehicleUpdate,
    principal: Planner,
    request: Request,
    db: DbSession,
) -> VehicleOut:
    return await vehicles.update_vehicle(db, principal, _now(request), vehicle_id, body)


@router.post("/drivers", status_code=status.HTTP_201_CREATED)
async def create_driver(
    body: DriverIn, principal: Planner, request: Request, db: DbSession
) -> DriverOut:
    return await drivers.create_driver(
        db, request.app.state.settings, principal, _now(request), body
    )


@router.put("/drivers/{driver_id}")
async def update_driver(
    driver_id: uuid.UUID, body: DriverUpdate, principal: Planner, request: Request, db: DbSession
) -> DriverOut:
    return await drivers.update_driver(
        db, request.app.state.settings, principal, _now(request), driver_id, body
    )


@router.post("/drivers/{driver_id}/password")
async def reset_driver_password(
    driver_id: uuid.UUID, body: RevisionIn, principal: Planner, request: Request, db: DbSession
) -> DriverOut:
    return await drivers.reset_driver_password(
        db, request.app.state.settings, principal, _now(request), driver_id, body.revision
    )
