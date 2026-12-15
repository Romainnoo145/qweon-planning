"""Routevoorstel berekenen en opvragen.

De snapshot wordt alleen gelezen; tijdens de aanroep van de plandienst is er geen transactie
open. Daarna, onder een vergrendeling per organisatie en dag, wordt de snapshot opnieuw gebouwd:
wijkt de vingerafdruk af, dan 409 PROPOSAL_STALE en wordt niets opgeslagen.
"""

import datetime as dt
import logging
import uuid

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from qweon.core.errors import DomainError, not_found
from qweon.core.roles import Principal
from qweon.core.scoping import scoped_select, scoped_update
from qweon.features.orders.planner_client import PlannerClient
from qweon.features.planning.answer import PlannedAnswer, PlannedRoute, parse_answer
from qweon.features.planning.models import Proposal, ProposalRoute, ProposalStop
from qweon.features.planning.out import proposal_out
from qweon.features.planning.schemas import ProposalIn, ProposalOut
from qweon.features.planning.snapshot import Snapshot, build_snapshot

logger = logging.getLogger("qweon.planning")


def stale() -> DomainError:
    return DomainError(
        409,
        "PROPOSAL_STALE",
        "Opdrachten of busjes zijn gewijzigd tijdens de berekening. Bereken opnieuw.",
    )


async def lock_day(db: AsyncSession, principal: Principal, day: dt.date) -> None:
    """Eén schrijver per organisatie en dag, tot het einde van de transactie."""
    key = f"planning:{principal.require_organisation()}:{day.isoformat()}"
    await db.execute(text("SELECT pg_advisory_xact_lock(hashtext(:key))"), {"key": key})


async def fresh_snapshot(
    db: AsyncSession,
    principal: Principal,
    day: dt.date,
    vehicle_ids: list[uuid.UUID],
    dimensions: list[str],
    fingerprint: str,
    round_mode: str = 'paired',
) -> Snapshot:
    """Snapshot opnieuw bouwen en vergelijken; iedere afwijking maakt het voorstel verouderd."""
    try:
        snapshot = await build_snapshot(db, principal, day, vehicle_ids, dimensions, round_mode)
    except DomainError as exc:
        raise stale() from exc
    if snapshot.fingerprint != fingerprint:
        raise stale()
    return snapshot


def stop_rows(
    principal: Principal, route_id: uuid.UUID, planned: PlannedRoute, snapshot: Snapshot
) -> list[ProposalStop]:
    organisation_id = principal.require_organisation()
    rows = []
    for sequence, stop in enumerate(planned.stops):
        order_id = uuid.UUID(stop.order_id)
        rows.append(
            ProposalStop(
                id=uuid.uuid4(),
                organisation_id=organisation_id,
                route_id=route_id,
                sequence=sequence,
                order_id=order_id,
                order_stop_id=snapshot.stops[order_id][stop.kind].id,
                kind=stop.kind,
                load=stop.load,
                remaining=stop.remaining,
            )
        )
    return rows


def _store(
    db: AsyncSession,
    principal: Principal,
    proposal: Proposal,
    answer: PlannedAnswer,
    snapshot: Snapshot,
) -> None:
    dimensions: list[str] = snapshot.plan_input["dimensions"]
    for position, planned in enumerate(answer.routes):
        van = snapshot.vans[planned.vehicle_id]
        route = ProposalRoute(
            id=uuid.uuid4(),
            organisation_id=proposal.organisation_id,
            proposal_id=proposal.id,
            vehicle_id=van.vehicle.id,
            driver_id=None if van.driver is None else van.driver.id,
            position=position,
            distance_meters=planned.distance_meters,
            duration_seconds=planned.duration_seconds,
            geometry=planned.geometry,
            manual=False,
            capacity=van.capacity(dimensions),
        )
        db.add(route)
        db.add_all(stop_rows(principal, route.id, planned, snapshot))


async def create_proposal(
    db: AsyncSession,
    principal: Principal,
    planner: PlannerClient,
    now: dt.datetime,
    day: dt.date,
    data: ProposalIn,
) -> ProposalOut:
    snapshot = await build_snapshot(db, principal, day, data.vehicle_ids, data.dimensions, data.round_mode)
    await db.commit()
    answer = parse_answer(await planner.plan(snapshot.plan_input), snapshot)

    db.expire_all()
    await lock_day(db, principal, day)
    snapshot = await fresh_snapshot(
        db, principal, day, data.vehicle_ids, data.dimensions, snapshot.fingerprint, data.round_mode
    )
    await db.execute(
        scoped_update(Proposal, principal)
        .where(Proposal.planning_date == day, Proposal.status == "draft")
        .values(status="superseded", updated_at=now)
    )
    proposal = Proposal(
        id=uuid.uuid4(),
        organisation_id=principal.require_organisation(),
        planning_date=day,
        status="draft",
        revision=1,
        input_fingerprint=snapshot.fingerprint,
        dimensions=list(data.dimensions),
        round_mode=data.round_mode,
        warnings=answer.warnings,
        vehicle_ids=[str(vehicle_id) for vehicle_id in data.vehicle_ids],
        engine=answer.engine,
        calculated_at=now,
        unassigned=snapshot.pre_unassigned + answer.unassigned,
        created_at=now,
        updated_at=now,
    )
    db.add(proposal)
    await db.flush()
    _store(db, principal, proposal, answer, snapshot)
    await db.commit()
    logger.info(
        "proposal_created",
        extra={"proposal_id": str(proposal.id), "routes": len(answer.routes)},
    )
    return await proposal_out(db, principal, proposal)


async def get_proposal(db: AsyncSession, principal: Principal, day: dt.date) -> ProposalOut:
    statement = (
        scoped_select(Proposal, principal)
        .where(Proposal.planning_date == day, Proposal.status != "superseded")
        .order_by(Proposal.created_at.desc(), Proposal.calculated_at.desc())
        .limit(1)
    )
    proposal = (await db.execute(statement)).scalar_one_or_none()
    if proposal is None:
        raise not_found("Een voorstel voor deze dag")
    return await proposal_out(db, principal, proposal)
