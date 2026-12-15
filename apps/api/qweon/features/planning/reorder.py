"""Handmatige volgorde van één route in een concept-voorstel.

De plandienst rekent de route na in de opgegeven volgorde; tijdens die aanroep is er geen
transactie open. Daarna worden revisie en vingerafdruk opnieuw gecontroleerd en alleen de stops,
afstand, duur en geometrie van die route vervangen. Weigert de plandienst, dan blijft het
opgeslagen voorstel ongewijzigd.
"""

import datetime as dt
import logging
import uuid
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from qweon.core.errors import DomainError, check_revision, not_found
from qweon.core.roles import Principal
from qweon.core.scoping import get_scoped
from qweon.features.orders.planner_client import PlannerClient, routes_invalid
from qweon.features.planning.answer import parse_answer
from qweon.features.planning.models import Proposal
from qweon.features.planning.out import Routes, load_routes, proposal_out
from qweon.features.planning.schemas import ProposalOut, ReorderIn
from qweon.features.planning.service import fresh_snapshot, stale
from qweon.features.planning.snapshot import Snapshot

logger = logging.getLogger("qweon.planning")


def planner_stop_id(vehicle_id: str, order_id: str, kind: str) -> str:
    return f"{vehicle_id}:{order_id}:{kind}"


def _invalid_order() -> DomainError:
    return DomainError(
        422,
        "REORDER_INVALID",
        "Deze volgorde past niet bij de stops van dit busje. Vernieuw het voorstel.",
    )


async def _draft(
    db: AsyncSession, principal: Principal, proposal_id: uuid.UUID, *, for_update: bool = False
) -> Proposal:
    proposal = await get_scoped(db, Proposal, proposal_id, principal, for_update=for_update)
    if proposal is None:
        raise not_found("Dit voorstel")
    if proposal.status != "draft":
        raise DomainError(
            409,
            "PROPOSAL_RELEASED",
            "Dit voorstel is al vrijgegeven of vervangen en kan niet meer worden aangepast.",
        )
    return proposal


async def _snapshot(db: AsyncSession, principal: Principal, proposal: Proposal) -> Snapshot:
    return await fresh_snapshot(
        db,
        principal,
        proposal.planning_date,
        [uuid.UUID(vehicle_id) for vehicle_id in proposal.vehicle_ids],
        proposal.dimensions,
        proposal.input_fingerprint,
        proposal.round_mode,
    )


def planner_proposal(proposal: Proposal, routes: Routes, snapshot: Snapshot) -> dict[str, Any]:
    """Het opgeslagen voorstel in de vorm van de plandienst (stop-id busje:opdracht:soort)."""
    sent = snapshot.sent
    planner_routes = []
    for route, stops in routes:
        vehicle_id = str(route.vehicle_id)
        planner_route: dict[str, Any] = {
            "vehicleId": vehicle_id,
            "capacity": route.capacity,
            "stops": [
                {
                    "id": planner_stop_id(vehicle_id, str(stop.order_id), stop.kind),
                    "orderId": str(stop.order_id),
                    "kind": stop.kind,
                    "coordinates": sent[str(stop.order_id)][stop.kind],
                    "load": stop.load,
                    "remaining": stop.remaining,
                }
                for stop in stops
            ],
            "distanceMeters": route.distance_meters,
            "durationSeconds": route.duration_seconds,
            # Terug naar de vorm van de plandienst: een lijst [lng, lat]-punten (zie answer.py).
            "geometry": None,
        }
        if route.driver_id is not None:
            planner_route["driverId"] = str(route.driver_id)
        planner_routes.append(planner_route)
    return {
        "revision": snapshot.fingerprint,
        "date": proposal.planning_date.isoformat(),
        "dimensions": proposal.dimensions,
        "engine": proposal.engine,
        "calculatedAt": proposal.calculated_at.isoformat(),
        "routes": planner_routes,
        "unassigned": [entry for entry in proposal.unassigned if entry["orderId"] in sent],
    }


def _requested(routes: Routes, data: ReorderIn) -> list[tuple[str, str]]:
    """(opdracht, soort) in de gevraagde volgorde; precies de stops van dat busje."""
    stops = next((s for route, s in routes if route.vehicle_id == data.vehicle_id), None)
    if stops is None:
        raise _invalid_order()
    by_id = {stop.order_stop_id: stop for stop in stops}
    if len(data.order_stop_ids) != len(by_id) or set(data.order_stop_ids) != set(by_id):
        raise _invalid_order()
    return [(str(by_id[i].order_id), by_id[i].kind) for i in data.order_stop_ids]


async def reorder(
    db: AsyncSession,
    principal: Principal,
    planner: PlannerClient,
    now: dt.datetime,
    proposal_id: uuid.UUID,
    data: ReorderIn,
) -> ProposalOut:
    proposal = await _draft(db, principal, proposal_id)
    check_revision(data.revision, proposal.revision)
    snapshot = await _snapshot(db, principal, proposal)
    routes = await load_routes(db, principal, proposal.id)
    requested = _requested(routes, data)
    vehicle_id = str(data.vehicle_id)
    payload = {
        "input": snapshot.plan_input,
        "proposal": planner_proposal(proposal, routes, snapshot),
        "vehicleId": vehicle_id,
        "stopIds": [planner_stop_id(vehicle_id, order, kind) for order, kind in requested],
    }
    seen_revision = proposal.revision
    await db.commit()
    answer = parse_answer(await planner.reorder(payload), snapshot)
    planned = answer.route(vehicle_id)
    if planned is None or [(s.order_id, s.kind) for s in planned.stops] != requested:
        raise routes_invalid()

    db.expire_all()
    proposal = await _draft(db, principal, proposal_id, for_update=True)
    check_revision(seen_revision, proposal.revision)
    await _snapshot(db, principal, proposal)
    routes = await load_routes(db, principal, proposal.id)
    route, stops = next((r, s) for r, s in routes if r.vehicle_id == data.vehicle_id)
    by_key = {(str(stop.order_id), stop.kind): stop for stop in stops}
    if set(by_key) != set(requested):
        raise stale()
    for sequence, planned_stop in enumerate(planned.stops):
        stop = by_key[(planned_stop.order_id, planned_stop.kind)]
        stop.sequence = sequence
        stop.load, stop.remaining = planned_stop.load, planned_stop.remaining
    route.distance_meters = planned.distance_meters
    route.duration_seconds = planned.duration_seconds
    route.geometry = planned.geometry
    route.manual = True
    proposal.revision += 1
    proposal.updated_at = now
    await db.commit()
    logger.info("proposal_reordered", extra={"proposal_id": str(proposal.id)})
    return await proposal_out(db, principal, proposal)
