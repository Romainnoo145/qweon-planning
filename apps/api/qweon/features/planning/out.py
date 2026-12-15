"""Een opgeslagen voorstel als antwoord: routes met busje, chauffeur en stops, plus de opdrachten
die niet zijn ingepland of nog niet te plannen zijn (concepten van die dag, actueel)."""

import uuid

from sqlalchemy.ext.asyncio import AsyncSession

from qweon.core.roles import Principal
from qweon.core.scoping import scoped_select
from qweon.features.fleet.models import Driver, Vehicle
from qweon.features.orders.models import Order, OrderStop
from qweon.features.orders.normalise import issues, order_source
from qweon.features.orders.service import stops_of
from qweon.features.planning.models import Proposal, ProposalRoute, ProposalStop
from qweon.features.planning.schemas import (
    LatLng,
    NotPlannableOut,
    ProposalOut,
    ProposalStopOut,
    RouteOut,
    UnassignedOut,
)
from qweon.features.planning.trips_out import trip_ids

Routes = list[tuple[ProposalRoute, list[ProposalStop]]]


async def load_routes(db: AsyncSession, principal: Principal, proposal_id: uuid.UUID) -> Routes:
    statement = (
        scoped_select(ProposalRoute, principal)
        .where(ProposalRoute.proposal_id == proposal_id)
        .order_by(ProposalRoute.position)
    )
    routes = list((await db.execute(statement)).scalars())
    grouped: dict[uuid.UUID, list[ProposalStop]] = {route.id: [] for route in routes}
    if routes:
        stops = (
            scoped_select(ProposalStop, principal)
            .where(ProposalStop.route_id.in_(grouped))
            .order_by(ProposalStop.route_id, ProposalStop.sequence)
        )
        for stop in (await db.execute(stops)).scalars():
            grouped[stop.route_id].append(stop)
    return [(route, grouped[route.id]) for route in routes]


async def _by_id[T: (Vehicle, Driver, Order, OrderStop)](
    db: AsyncSession, principal: Principal, model: type[T], ids: set[uuid.UUID]
) -> dict[uuid.UUID, T]:
    if not ids:
        return {}
    statement = scoped_select(model, principal).where(model.id.in_(ids))
    return {row.id: row for row in (await db.execute(statement)).scalars()}


def _stop_out(stop: ProposalStop, order: Order, source: OrderStop) -> ProposalStopOut:
    has_point = source.lat is not None and source.lng is not None
    return ProposalStopOut(
        order_stop_id=stop.order_stop_id,
        order_id=stop.order_id,
        reference=order.reference,
        kind=stop.kind,
        name=source.name,
        address=source.address,
        coordinates=LatLng(lat=source.lat, lng=source.lng) if has_point else None,
        packages=order.packages,
        goods=order.goods,
        load=stop.load,
        remaining=stop.remaining,
    )


async def _not_plannable(
    db: AsyncSession, principal: Principal, proposal: Proposal
) -> list[NotPlannableOut]:
    statement = (
        scoped_select(Order, principal)
        .where(Order.planning_date == proposal.planning_date, Order.status == "draft")
        .order_by(Order.external_id)
    )
    drafts = list((await db.execute(statement)).scalars())
    stops = await stops_of(db, principal, [order.id for order in drafts])
    return [
        NotPlannableOut(
            order_id=order.id,
            reference=order.reference,
            issues=issues(order_source(order, stops[order.id])),
        )
        for order in drafts
    ]


async def proposal_out(db: AsyncSession, principal: Principal, proposal: Proposal) -> ProposalOut:
    routes = await load_routes(db, principal, proposal.id)
    all_stops = [stop for _, stops in routes for stop in stops]
    vehicles = await _by_id(db, principal, Vehicle, {route.vehicle_id for route, _ in routes})
    drivers = await _by_id(
        db, principal, Driver, {r.driver_id for r, _ in routes if r.driver_id is not None}
    )
    unassigned_ids = {uuid.UUID(entry["orderId"]) for entry in proposal.unassigned}
    orders = await _by_id(
        db, principal, Order, {stop.order_id for stop in all_stops} | unassigned_ids
    )
    sources = await _by_id(db, principal, OrderStop, {stop.order_stop_id for stop in all_stops})
    trips = await trip_ids(db, principal, proposal.id)
    route_out = []
    for route, stops in routes:
        vehicle = vehicles[route.vehicle_id]
        driver = None if route.driver_id is None else drivers.get(route.driver_id)
        route_out.append(
            RouteOut(
                vehicle_id=route.vehicle_id,
                vehicle_name=vehicle.name,
                plate=vehicle.plate,
                vehicle_color=vehicle.color,
                driver_id=route.driver_id,
                driver_name=None if driver is None else driver.name,
                capacity=route.capacity,
                distance_meters=route.distance_meters,
                duration_seconds=route.duration_seconds,
                geometry=route.geometry,
                manual=route.manual,
                stops=[
                    _stop_out(stop, orders[stop.order_id], sources[stop.order_stop_id])
                    for stop in stops
                ],
                trip_id=trips.get(route.vehicle_id),
            )
        )
    return ProposalOut(
        id=proposal.id,
        date=proposal.planning_date,
        status=proposal.status,
        revision=proposal.revision,
        dimensions=proposal.dimensions,
        round_mode=proposal.round_mode,
        warnings=proposal.warnings,
        engine=proposal.engine,
        calculated_at=proposal.calculated_at,
        released_at=proposal.released_at,
        routes=route_out,
        unassigned=[
            UnassignedOut(
                order_id=entry["orderId"],
                reference=orders[uuid.UUID(entry["orderId"])].reference,
                reason=entry["reason"],
            )
            for entry in proposal.unassigned
        ],
        not_plannable=await _not_plannable(db, principal, proposal),
    )
