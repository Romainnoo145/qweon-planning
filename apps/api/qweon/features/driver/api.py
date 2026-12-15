"""Endpoints voor de chauffeursapp (taak 8). Alleen een chauffeurssessie via Bearer-token;
een websessie (cookie of token) krijgt 401/403 zoals overal (zie auth/access.py)."""

import datetime as dt
import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy.ext.asyncio import AsyncSession

from qweon.core.db import DbSession
from qweon.core.roles import Principal, Role
from qweon.features.auth import service as auth_service
from qweon.features.auth.access import public, require
from qweon.features.auth.models import Organisation
from qweon.features.auth.schemas import LoginIn
from qweon.features.driver import service
from qweon.features.driver.schemas import (
    CompleteStopIn,
    Coordinates,
    DriverOut,
    LoginOut,
    MeOut,
    NamedOut,
    RevisionIn,
    StopOut,
    TripEnvelope,
    TripOut,
    VehicleOut,
)
from qweon.features.fleet.models import Driver
from qweon.features.planning.models import Trip

router = APIRouter(prefix="/api/driver", tags=["driver"])

# Opmerking, pakketjes en inhoud als een opdracht (onverwacht) niet meer te lezen is.
NO_DETAILS: tuple[str | None, int | None, str | None] = (None, None, None)

DriverPrincipal = Annotated[Principal, Depends(require(Role.DRIVER))]


async def _driver(principal: DriverPrincipal, db: DbSession) -> Driver:
    driver = await service.current_driver(db, principal)
    if driver is None:
        raise HTTPException(
            status.HTTP_401_UNAUTHORIZED,
            detail="Log opnieuw in.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return driver


CurrentDriver = Annotated[Driver, Depends(_driver)]


def _client_ip(request: Request) -> str:
    return request.client.host if request.client else "unknown"


async def _trip_out(db: AsyncSession, principal: Principal, trip: Trip) -> TripOut:
    vehicle = await service.trip_vehicle(db, principal, trip)
    stops = await service.trip_stops(db, principal, trip)
    details = await service.stop_details(db, principal, stops)
    return TripOut(
        id=trip.id,
        date=trip.planning_date,
        status=trip.status,  # type: ignore[arg-type]  # CHECK-constraint; pydantic valideert
        revision=trip.revision,
        vehicle=VehicleOut(
            id=vehicle.id, name=vehicle.name, plate=vehicle.plate, color=vehicle.color
        ),
        distance_meters=trip.distance_meters,
        duration_seconds=trip.duration_seconds,
        geometry=trip.geometry,
        stops=[
            StopOut(
                id=stop.id,
                sequence=stop.sequence,
                kind=stop.kind,  # type: ignore[arg-type]  # altijd pickup of delivery
                reference=stop.reference,
                name=stop.name,
                address=stop.address,
                note=details.get(stop.order_id, NO_DETAILS)[0],
                packages=details.get(stop.order_id, NO_DETAILS)[1],
                goods=details.get(stop.order_id, NO_DETAILS)[2],
                coordinates=Coordinates(lat=stop.lat, lng=stop.lng),
                demand=stop.demand,
                load=stop.load,
                status=stop.status,  # type: ignore[arg-type]  # pending of completed
                completed_at=stop.completed_at,
            )
            for stop in stops
        ],
    )


@router.post("/login", dependencies=[Depends(public)])
async def login(body: LoginIn, request: Request, db: DbSession) -> LoginOut:
    now = request.app.state.clock.now()
    try:
        issued, driver = await auth_service.login_driver(
            db, request.app.state.settings, now, body.email, body.password, _client_ip(request)
        )
    except auth_service.AuthError as error:
        throttled = error.code == "throttled"
        raise HTTPException(
            status.HTTP_429_TOO_MANY_REQUESTS if throttled else status.HTTP_401_UNAUTHORIZED,
            detail={"code": error.code, "message": error.message},
            headers={"Retry-After": "900"} if throttled else None,
        ) from None
    organisation = issued.identity.organisation
    assert organisation is not None  # login_driver eist een organisatie
    return LoginOut(
        token=issued.token,
        expires_at=issued.expires_at,
        driver=NamedOut(id=driver.id, name=driver.name),
        organisation=NamedOut(id=organisation.id, name=organisation.name),
    )


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
async def logout(principal: DriverPrincipal, request: Request, db: DbSession) -> None:
    await auth_service.revoke_session(db, principal.session_id, request.app.state.clock.now())


@router.get("/me")
async def me(principal: DriverPrincipal, driver: CurrentDriver, db: DbSession) -> MeOut:
    organisation = await db.get(Organisation, principal.require_organisation())
    if organisation is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, detail="Log opnieuw in.")
    return MeOut(
        driver=DriverOut(id=driver.id, name=driver.name, email=driver.email, phone=driver.phone),
        organisation=NamedOut(id=organisation.id, name=organisation.name),
    )


@router.get("/trips/today")
async def trip_today(
    principal: DriverPrincipal,
    driver: CurrentDriver,
    request: Request,
    db: DbSession,
    date: dt.date | None = None,
) -> TripEnvelope:
    day = service.resolve_day(request.app.state.clock.now(), date)
    trip = await service.trip_for_day(db, principal, driver, day)
    return TripEnvelope(trip=None if trip is None else await _trip_out(db, principal, trip))


@router.post("/trips/{trip_id}/start")
async def start_trip(
    trip_id: uuid.UUID,
    body: RevisionIn,
    principal: DriverPrincipal,
    driver: CurrentDriver,
    request: Request,
    db: DbSession,
) -> TripEnvelope:
    now = request.app.state.clock.now()
    trip = await service.start_trip(db, principal, driver, trip_id, body.revision, now)
    return TripEnvelope(trip=await _trip_out(db, principal, trip))


@router.post("/stops/{stop_id}/complete")
async def complete_stop(
    stop_id: uuid.UUID,
    body: CompleteStopIn,
    principal: DriverPrincipal,
    driver: CurrentDriver,
    request: Request,
    db: DbSession,
) -> TripEnvelope:
    now = request.app.state.clock.now()
    trip = await service.complete_stop(
        db, principal, driver, stop_id, body.idempotency_key, body.completed_at, now
    )
    return TripEnvelope(trip=await _trip_out(db, principal, trip))


@router.post("/stops/{stop_id}/undo")
async def undo_stop(
    stop_id: uuid.UUID,
    body: RevisionIn,
    principal: DriverPrincipal,
    driver: CurrentDriver,
    request: Request,
    db: DbSession,
) -> TripEnvelope:
    now = request.app.state.clock.now()
    trip = await service.undo_stop(db, principal, driver, stop_id, body.revision, now)
    return TripEnvelope(trip=await _trip_out(db, principal, trip))
