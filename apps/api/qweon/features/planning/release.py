"""Een concept-voorstel vrijgeven aan de chauffeurs.

In één transactie, onder de vergrendeling per organisatie en dag: revisie en status controleren,
iedere route met stops een actieve chauffeur, geen bezet busje of bezette chauffeur, en een
vingerafdruk die nog gelijk is aan die van het voorstel. Dan per route een rit met een eigen kopie
van de stops (referentie, naam, adres, locatie, vraag en lading), zodat een latere correctie van
een opdracht de lijst van de chauffeur niet verandert. De opdrachten worden 'planned'.
"""

import datetime as dt
import logging
import uuid

from sqlalchemy.ext.asyncio import AsyncSession

from qweon.core.errors import DomainError, check_revision
from qweon.core.roles import Principal
from qweon.core.scoping import scoped_select
from qweon.features.fleet.models import Driver, Vehicle
from qweon.features.orders.models import Order, OrderStop
from qweon.features.orders.service import stops_of
from qweon.features.planning.guards import (
    check_busy,
    driver_inactive,
    driver_twice,
    fingerprint_now,
    locked_proposal,
    require_draft,
    stale,
)
from qweon.features.planning.models import Proposal, ProposalRoute, ProposalStop, Trip, TripStop
from qweon.features.planning.out import load_routes, proposal_out
from qweon.features.planning.schemas import ProposalOut, RevisionIn
from qweon.features.planning.snapshot import DEMAND

logger = logging.getLogger("qweon.planning")

Filled = list[tuple[ProposalRoute, list[ProposalStop]]]


async def _rows[T: (Vehicle, Driver)](
    db: AsyncSession, principal: Principal, model: type[T], ids: set[uuid.UUID]
) -> dict[uuid.UUID, T]:
    statement = scoped_select(model, principal).where(model.id.in_(ids))
    return {row.id: row for row in (await db.execute(statement)).scalars()}


async def _drivers(
    db: AsyncSession, principal: Principal, routes: Filled, vehicles: dict[uuid.UUID, Vehicle]
) -> dict[uuid.UUID, Driver]:
    """Chauffeur per busje: aanwezig, actief en niet twee keer in dit voorstel."""
    for route, _ in routes:
        if route.driver_id is None:
            name = vehicles[route.vehicle_id].name
            raise DomainError(
                422,
                "ROUTE_WITHOUT_DRIVER",
                f"Kies een chauffeur voor {name}.",
                {"vehicleId": str(route.vehicle_id)},
            )
    found = await _rows(db, principal, Driver, {r.driver_id for r, _ in routes if r.driver_id})
    chosen: dict[uuid.UUID, Driver] = {}
    seen: dict[uuid.UUID, uuid.UUID] = {}
    for route, _ in routes:
        assert route.driver_id is not None
        driver = found.get(route.driver_id)
        if driver is None or not driver.active:
            raise driver_inactive(driver) if driver else stale()
        if driver.id in seen:
            raise driver_twice(driver, vehicles[seen[driver.id]])
        seen[driver.id] = route.vehicle_id
        chosen[route.vehicle_id] = driver
    return chosen


async def _locked_orders(
    db: AsyncSession, principal: Principal, order_ids: set[uuid.UUID]
) -> dict[uuid.UUID, Order]:
    """Opdrachten van de routes, vergrendeld tot de commit; ze moeten nog 'ready' zijn."""
    statement = scoped_select(Order, principal).where(Order.id.in_(order_ids)).with_for_update()
    orders = {order.id: order for order in (await db.execute(statement)).scalars()}
    if set(orders) != order_ids or any(order.status != "ready" for order in orders.values()):
        raise stale()
    return orders


def _trip_stops(
    principal: Principal,
    trip_id: uuid.UUID,
    stops: list[ProposalStop],
    orders: dict[uuid.UUID, Order],
    sources: dict[uuid.UUID, dict[str, OrderStop]],
    dimensions: list[str],
) -> list[TripStop]:
    rows = []
    for sequence, stop in enumerate(stops, start=1):
        order, source = orders[stop.order_id], sources[stop.order_id][stop.kind]
        demand = {d: getattr(order, DEMAND[d]) for d in dimensions}
        if source.lat is None or source.lng is None or None in demand.values():
            raise stale()
        rows.append(
            TripStop(
                id=uuid.uuid4(),
                organisation_id=principal.require_organisation(),
                trip_id=trip_id,
                sequence=sequence,
                order_id=stop.order_id,
                order_stop_id=stop.order_stop_id,
                kind=stop.kind,
                reference=order.reference,
                name=source.name,
                address=source.address,
                lat=float(source.lat),
                lng=float(source.lng),
                demand=demand,
                load=stop.remaining,
                status="pending",
                completed_at=None,
            )
        )
    return rows


async def _store_trips(
    db: AsyncSession,
    principal: Principal,
    now: dt.datetime,
    proposal: Proposal,
    routes: Filled,
    drivers: dict[uuid.UUID, Driver],
    orders: dict[uuid.UUID, Order],
) -> None:
    sources = await stops_of(db, principal, list(orders))
    for route, stops in routes:
        trip = Trip(
            id=uuid.uuid4(),
            organisation_id=proposal.organisation_id,
            proposal_id=proposal.id,
            planning_date=proposal.planning_date,
            vehicle_id=route.vehicle_id,
            driver_id=drivers[route.vehicle_id].id,
            status="released",
            revision=1,
            distance_meters=route.distance_meters,
            duration_seconds=route.duration_seconds,
            geometry=route.geometry,
            released_at=now,
            created_at=now,
            updated_at=now,
        )
        db.add(trip)
        db.add_all(_trip_stops(principal, trip.id, stops, orders, sources, proposal.dimensions))


async def release(
    db: AsyncSession,
    principal: Principal,
    now: dt.datetime,
    proposal_id: uuid.UUID,
    data: RevisionIn,
) -> ProposalOut:
    proposal = await locked_proposal(db, principal, proposal_id)
    require_draft(proposal)
    check_revision(data.revision, proposal.revision)
    routes = [(route, stops) for route, stops in await load_routes(db, principal, proposal.id) if stops]
    if not routes:
        raise DomainError(422, "NOTHING_TO_RELEASE", "Dit voorstel heeft geen route met stops.")
    vehicles = await _rows(db, principal, Vehicle, {route.vehicle_id for route, _ in routes})
    drivers = await _drivers(db, principal, routes, vehicles)
    await check_busy(
        db,
        principal,
        proposal.planning_date,
        {vehicle.id: vehicle.name for vehicle in vehicles.values()},
        {driver.id: driver.name for driver in drivers.values()},
    )
    orders = await _locked_orders(db, principal, {s.order_id for _, stops in routes for s in stops})
    if await fingerprint_now(db, principal, proposal) != proposal.input_fingerprint:
        raise stale()

    await _store_trips(db, principal, now, proposal, routes, drivers, orders)
    for order in orders.values():
        order.status = "planned"
        order.revision += 1
        order.updated_at = now
    proposal.status = "released"
    proposal.released_at = now
    proposal.revision += 1
    proposal.updated_at = now
    await db.commit()
    logger.info(
        "proposal_released", extra={"proposal_id": str(proposal.id), "trips": len(routes)}
    )
    return await proposal_out(db, principal, proposal)
