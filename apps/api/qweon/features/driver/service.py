"""Rit van de dag voor de chauffeursapp: ophalen, starten, stops afvinken en terugdraaien.

Iedere query filtert op de organisatie (scoped_select) én op de chauffeur uit de sessie: een rit
of stop van een andere chauffeur is onvindbaar (404). Wijzigingen vergrendelen eerst de rit
(FOR UPDATE), zodat gelijktijdige verzoeken van hetzelfde toestel elkaar niet overschrijven.
"""

import logging
import uuid
from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo

from sqlalchemy.ext.asyncio import AsyncSession

from qweon.core.errors import DomainError, check_revision, not_found
from qweon.core.roles import Principal
from qweon.core.scoping import get_scoped, scoped_select
from qweon.features.fleet.models import Driver, Vehicle
from qweon.features.orders.models import Order
from qweon.features.planning.models import Trip, TripStop

logger = logging.getLogger("qweon.driver")

LOCAL_TZ = ZoneInfo("Europe/Amsterdam")
OPEN_STATUSES = ("released", "in_progress")
CLIENT_CLOCK_SLACK = timedelta(minutes=5)
UNDO_WINDOW = timedelta(minutes=10)


def local_today(now: datetime) -> date:
    return now.astimezone(LOCAL_TZ).date()


def resolve_day(now: datetime, requested: date | None) -> date:
    """Vandaag in Nederland, of een gevraagde dag binnen vandaag ± 1 dag (anders 422)."""
    today = local_today(now)
    if requested is None:
        return today
    if abs((requested - today).days) > 1:
        raise DomainError(
            422, "DATE_OUT_OF_RANGE", "Alleen gisteren, vandaag en morgen zijn beschikbaar."
        )
    return requested


async def current_driver(db: AsyncSession, principal: Principal) -> Driver | None:
    """De chauffeur bij de ingelogde gebruiker, alleen zolang die actief is met app-toegang."""
    result = await db.execute(
        scoped_select(Driver, principal).where(
            Driver.user_id == principal.user_id,
            Driver.active.is_(True),
            Driver.app_access.is_(True),
        )
    )
    return result.scalar_one_or_none()


async def trip_for_day(
    db: AsyncSession, principal: Principal, driver: Driver, day: date
) -> Trip | None:
    result = await db.execute(
        scoped_select(Trip, principal)
        .where(
            Trip.driver_id == driver.id,
            Trip.planning_date == day,
            Trip.status.in_(OPEN_STATUSES),
        )
        .order_by(Trip.released_at, Trip.id)
        .limit(1)
    )
    return result.scalar_one_or_none()


async def trip_stops(db: AsyncSession, principal: Principal, trip: Trip) -> list[TripStop]:
    result = await db.execute(
        scoped_select(TripStop, principal)
        .where(TripStop.trip_id == trip.id)
        .order_by(TripStop.sequence)
        .execution_options(populate_existing=True)
    )
    return list(result.scalars())


async def stop_details(
    db: AsyncSession, principal: Principal, stops: list[TripStop]
) -> dict[uuid.UUID, tuple[str | None, int | None, str | None]]:
    """Opmerking, aantal pakketjes en inhoud van de opdracht per order-id, voor de chauffeur. Live
    gelezen: een ingeplande opdracht is vergrendeld (ORDER_LOCKED), dus ze veranderen niet meer."""
    order_ids = {stop.order_id for stop in stops}
    if not order_ids:
        return {}
    result = await db.execute(
        scoped_select(Order, principal)
        .where(Order.id.in_(order_ids))
        .with_only_columns(Order.id, Order.note, Order.packages, Order.goods)
    )
    return {
        order_id: (note or None, packages, goods)
        for order_id, note, packages, goods in result.all()
    }


async def trip_vehicle(db: AsyncSession, principal: Principal, trip: Trip) -> Vehicle:
    vehicle = await get_scoped(db, Vehicle, trip.vehicle_id, principal)
    if vehicle is None:  # FK RESTRICT: kan niet, maar nooit een half antwoord geven.
        raise not_found("Dit busje")
    return vehicle


async def _locked_trip(
    db: AsyncSession, principal: Principal, driver: Driver, trip_id: uuid.UUID
) -> Trip:
    result = await db.execute(
        scoped_select(Trip, principal)
        .where(Trip.id == trip_id, Trip.driver_id == driver.id)
        .with_for_update()
        .execution_options(populate_existing=True)
    )
    trip = result.scalar_one_or_none()
    if trip is None:
        raise not_found("Deze rit")
    return trip


async def _locked_stop(
    db: AsyncSession, principal: Principal, driver: Driver, stop_id: uuid.UUID
) -> tuple[Trip, list[TripStop], TripStop]:
    stop = await get_scoped(db, TripStop, stop_id, principal)
    if stop is None:
        raise not_found("Deze stop")
    try:
        trip = await _locked_trip(db, principal, driver, stop.trip_id)
    except DomainError:
        raise not_found("Deze stop") from None
    stops = await trip_stops(db, principal, trip)
    current = next(item for item in stops if item.id == stop_id)
    return trip, stops, current


def _trip_completed() -> DomainError:
    return DomainError(409, "TRIP_COMPLETED", "Deze rit is al afgerond.")


def _touch(trip: Trip, now: datetime) -> None:
    trip.revision += 1
    trip.updated_at = now


async def start_trip(
    db: AsyncSession,
    principal: Principal,
    driver: Driver,
    trip_id: uuid.UUID,
    revision: int,
    now: datetime,
) -> Trip:
    trip = await _locked_trip(db, principal, driver, trip_id)
    if trip.status == "completed":
        raise _trip_completed()
    if trip.status == "in_progress":
        return trip
    check_revision(revision, trip.revision)
    trip.status = "in_progress"
    _touch(trip, now)
    await db.commit()
    logger.info("driver_trip_started", extra={"trip_id": str(trip.id)})
    return trip


def _completion_time(trip: Trip, sent: datetime | None, now: datetime) -> datetime:
    if sent is not None and trip.released_at <= sent <= now + CLIENT_CLOCK_SLACK:
        return sent
    return now


async def complete_stop(
    db: AsyncSession, principal: Principal, driver: Driver, stop_id: uuid.UUID,
    idempotency_key: uuid.UUID, sent_completed_at: datetime | None, now: datetime,
) -> Trip:
    from qweon.features.driver.completion import complete_stop_in_transaction

    trip = await complete_stop_in_transaction(db, principal, driver, stop_id, idempotency_key, sent_completed_at, now)
    await db.commit()
    return trip

async def undo_stop(
    db: AsyncSession,
    principal: Principal,
    driver: Driver,
    stop_id: uuid.UUID,
    revision: int,
    now: datetime,
) -> Trip:
    trip, stops, stop = await _locked_stop(db, principal, driver, stop_id)
    if trip.status == "completed":
        raise _trip_completed()
    if stop.status != "completed" or stop.completed_at is None:
        return trip
    check_revision(revision, trip.revision)
    if now - stop.completed_at > UNDO_WINDOW:
        raise DomainError(
            409, "UNDO_EXPIRED", "Terugdraaien kan tot 10 minuten na het afronden."
        )
    if stop.kind == "pickup" and any(
        item.order_id == stop.order_id and item.kind == "delivery" and item.status == "completed"
        for item in stops
    ):
        raise DomainError(
            409, "DELIVERY_DONE", f"{stop.reference} is al afgeleverd; draai dat eerst terug."
        )
    stop.status = "pending"
    stop.completed_at = None
    _touch(trip, now)
    await db.commit()
    logger.info("driver_stop_undone", extra={"trip_id": str(trip.id), "stop_id": str(stop.id)})
    return trip
