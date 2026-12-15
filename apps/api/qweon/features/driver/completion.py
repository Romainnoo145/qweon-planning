"""Complete a stop inside the caller's transaction; shared by driver and demo APIs."""
import logging
import uuid
from datetime import datetime
from sqlalchemy.ext.asyncio import AsyncSession
from qweon.core.errors import DomainError
from qweon.core.roles import Principal
from qweon.features.fleet.models import Driver
from qweon.features.planning.models import Trip

logger = logging.getLogger("qweon.driver")

async def complete_stop_in_transaction(
    db: AsyncSession,
    principal: Principal,
    driver: Driver,
    stop_id: uuid.UUID,
    idempotency_key: uuid.UUID,
    sent_completed_at: datetime | None,
    now: datetime,
) -> Trip:
    from qweon.features.driver.service import _locked_stop, _trip_completed, _completion_time, _touch

    trip, stops, stop = await _locked_stop(db, principal, driver, stop_id)
    log = {"trip_id": str(trip.id), "stop_id": str(stop.id), "idempotency_key": str(idempotency_key)}
    if stop.status == "completed":
        logger.info("driver_stop_already_completed", extra=log)
        return trip
    if trip.status == "completed":
        raise _trip_completed()
    if stop.kind == "delivery":
        open_pickup = next(
            (
                item
                for item in stops
                if item.order_id == stop.order_id
                and item.kind == "pickup"
                and item.status != "completed"
            ),
            None,
        )
        if open_pickup is not None:
            raise DomainError(
                409,
                "PICKUP_FIRST",
                f"Haal eerst {open_pickup.reference} op.",
                {"pickupStopId": str(open_pickup.id)},
            )
    stop.status = "completed"
    stop.completed_at = _completion_time(trip, sent_completed_at, now)
    if all(item.status == "completed" for item in stops):
        trip.status = "completed"
    elif trip.status == "released":
        trip.status = "in_progress"
    _touch(trip, now)
    logger.info("driver_stop_completed", extra={**log, "trip_status": trip.status})
    return trip

