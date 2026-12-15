"""Een vrijgegeven voorstel intrekken, zolang nog geen rit is begonnen.

De ritten en hun stops verdwijnen, de opdrachten worden weer 'ready' en het voorstel weer een
concept. Een ander concept van die dag wordt vervangen (hooguit één concept per dag). Bleef
verder alles gelijk, dan krijgt het voorstel de vingerafdruk van nu, zodat het opnieuw kan worden
vrijgegeven; anders blijft het verouderd en volgt een nieuwe berekening.
"""

import datetime as dt
import logging
import uuid

from sqlalchemy.ext.asyncio import AsyncSession

from qweon.core.errors import DomainError, check_revision
from qweon.core.roles import Principal
from qweon.core.scoping import get_scoped, scoped_select, scoped_update
from qweon.features.fleet.models import Vehicle
from qweon.features.orders.models import Order
from qweon.features.planning.guards import fingerprint_now, locked_proposal
from qweon.features.planning.models import Proposal, Trip, TripStop
from qweon.features.planning.out import proposal_out
from qweon.features.planning.schemas import ProposalOut, RevisionIn

logger = logging.getLogger("qweon.planning")

STARTED = ("in_progress", "completed")


async def _started(db: AsyncSession, principal: Principal, trip: Trip) -> DomainError:
    vehicle = await get_scoped(db, Vehicle, trip.vehicle_id, principal)
    name = "Dit busje" if vehicle is None else vehicle.name
    return DomainError(409, "TRIP_STARTED", f"{name} is al onderweg; intrekken kan niet meer.")


async def _refresh_fingerprint(
    db: AsyncSession, principal: Principal, proposal: Proposal, orders: list[Order]
) -> None:
    """Vingerafdruk vergelijken met de stand bij de berekening (revisie van vóór vrijgeven, die
    alleen binnen deze transactie bestaat) en bij gelijkheid vervangen door die van nu."""
    for order in orders:
        order.revision -= 1
    await db.flush()
    unchanged = await fingerprint_now(db, principal, proposal) == proposal.input_fingerprint
    for order in orders:
        order.revision += 2
    await db.flush()
    if unchanged:
        current = await fingerprint_now(db, principal, proposal)
        if current is not None:
            proposal.input_fingerprint = current


async def withdraw(
    db: AsyncSession,
    principal: Principal,
    now: dt.datetime,
    proposal_id: uuid.UUID,
    data: RevisionIn,
) -> ProposalOut:
    proposal = await locked_proposal(db, principal, proposal_id)
    if proposal.status != "released":
        raise DomainError(409, "PROPOSAL_NOT_RELEASED", "Dit voorstel is niet vrijgegeven.")
    check_revision(data.revision, proposal.revision)
    trips_query = (
        scoped_select(Trip, principal)
        .where(Trip.proposal_id == proposal.id)
        .order_by(Trip.released_at)
        .with_for_update()
    )
    trips = list((await db.execute(trips_query)).scalars())
    stops_query = scoped_select(TripStop, principal).where(
        TripStop.trip_id.in_([trip.id for trip in trips])
    )
    stops = list((await db.execute(stops_query)).scalars())
    for trip in trips:
        if trip.status in STARTED or any(
            s.trip_id == trip.id and s.status == "completed" for s in stops
        ):
            raise await _started(db, principal, trip)

    order_ids = {stop.order_id for stop in stops}
    orders_query = scoped_select(Order, principal).where(Order.id.in_(order_ids)).with_for_update()
    orders = [o for o in (await db.execute(orders_query)).scalars() if o.status == "planned"]
    for stop in stops:
        await db.delete(stop)
    await db.flush()
    for trip in trips:
        await db.delete(trip)
    await db.execute(
        scoped_update(Proposal, principal)
        .where(
            Proposal.planning_date == proposal.planning_date,
            Proposal.status == "draft",
            Proposal.id != proposal.id,
        )
        .values(status="superseded", updated_at=now)
    )
    for order in orders:
        order.status = "ready"
        order.updated_at = now
    await _refresh_fingerprint(db, principal, proposal, orders)
    proposal.status = "draft"
    proposal.released_at = None
    proposal.revision += 1
    proposal.updated_at = now
    await db.commit()
    logger.info("proposal_withdrawn", extra={"proposal_id": str(proposal.id)})
    return await proposal_out(db, principal, proposal)
