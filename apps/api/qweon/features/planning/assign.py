"""Chauffeur kiezen of wissen voor één route van een concept-voorstel.

Een al gekoppelde chauffeur wisselt atomair met de huidige chauffeur. Vrijgegeven rondes
kunnen wisselen zolang beide nog niet gestart zijn. Een chauffeur kan nooit dubbel rijden. De vingerafdruk verandert niet: die volgt de vaste
chauffeur van het busje, niet de keuze voor deze route.
"""

import datetime as dt
import logging
import uuid

from sqlalchemy.ext.asyncio import AsyncSession

from qweon.core.errors import DomainError, check_revision, not_found
from qweon.core.roles import Principal
from qweon.core.scoping import get_scoped, scoped_select
from qweon.features.fleet.models import Driver
from qweon.features.planning.models import Trip
from qweon.features.planning.guards import (
    check_busy,
    driver_inactive,
    locked_proposal,
    require_draft,
)
from qweon.features.planning.out import load_routes, proposal_out
from qweon.features.planning.schemas import ProposalOut, RouteDriverIn

logger = logging.getLogger("qweon.planning")


async def assign_driver(
    db: AsyncSession,
    principal: Principal,
    now: dt.datetime,
    proposal_id: uuid.UUID,
    vehicle_id: uuid.UUID,
    data: RouteDriverIn,
) -> ProposalOut:
    proposal = await locked_proposal(db, principal, proposal_id)
    if proposal.status not in ('draft', 'released'):
        require_draft(proposal)
    check_revision(data.revision, proposal.revision)
    routes = [route for route, _ in await load_routes(db, principal, proposal.id)]
    route = next((r for r in routes if r.vehicle_id == vehicle_id), None)
    if route is None:
        raise not_found("Deze route")
    other = None
    if data.driver_id is not None:
        driver = await get_scoped(db, Driver, data.driver_id, principal)
        if driver is None:
            raise not_found("Deze chauffeur")
        if not driver.active:
            raise driver_inactive(driver)
        other = next((r for r in routes if r.driver_id == driver.id and r is not route), None)
        drivers = {driver.id: driver.name}
        if other is not None and route.driver_id is not None:
            current = await get_scoped(db, Driver, route.driver_id, principal)
            if current is None:
                raise not_found('Deze chauffeur')
            if not current.active:
                raise driver_inactive(current)
            drivers[current.id] = current.name
        if proposal.status == 'draft':
            await check_busy(db, principal, proposal.planning_date, {}, drivers)
    if proposal.status == 'released':
        if data.driver_id is None:
            raise DomainError(422, 'ROUTE_WITHOUT_DRIVER', 'Een vrijgegeven ronde heeft een chauffeur nodig.')
        affected = {route.vehicle_id} | ({other.vehicle_id} if other is not None else set())
        # Lock the same trip rows as stop completion before transferring a route.
        trips = list((await db.execute(scoped_select(Trip, principal)
            .where(Trip.proposal_id == proposal.id, Trip.vehicle_id.in_(affected))
            .order_by(Trip.id).with_for_update().execution_options(populate_existing=True))).scalars())
        if len(trips) != len(affected) or any(t.status != 'released' for t in trips):
            raise DomainError(409, 'TRIP_STARTED', 'Een betrokken ronde is al gestart. Wissel alleen chauffeurs van nog niet gestarte rondes.')
        busy = (await db.execute(scoped_select(Trip, principal).where(
            Trip.planning_date == proposal.planning_date, Trip.driver_id.in_(drivers),
            Trip.status.in_(['released', 'in_progress']), Trip.id.not_in([t.id for t in trips])
        ))).first()
        if busy:
            raise DomainError(409, 'DRIVER_BUSY', 'Deze chauffeur rijdt al een andere vrijgegeven ronde.')
        for trip in trips:
            trip.driver_id = data.driver_id if trip.vehicle_id == route.vehicle_id else route.driver_id
            trip.revision += 1
            trip.updated_at = now
    if other is not None:
        other.driver_id = route.driver_id
    route.driver_id = data.driver_id
    proposal.revision += 1
    proposal.updated_at = now
    await db.commit()
    logger.info("proposal_driver_assigned", extra={"proposal_id": str(proposal.id)})
    return await proposal_out(db, principal, proposal)
