"""Planning: routevoorstel berekenen, opvragen, de volgorde en chauffeur van een route aanpassen,
vrijgeven, intrekken en de ritten van een dag opvragen (beheerder en planner)."""

import datetime as dt
import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Request, status

from qweon.core.db import DbSession
from qweon.core.roles import Principal, Role
from qweon.features.auth.access import require
from qweon.features.planning import assign, release, reorder, service, trips_out, withdraw, transfer
from qweon.features.planning.schemas import (
    ProposalIn,
    ProposalOut,
    ReorderIn,
    TransferIn,
    RevisionIn,
    RouteDriverIn,
    TripOut,
)

router = APIRouter(prefix="/api/planning", tags=["planning"])

Planner = Annotated[Principal, Depends(require(Role.ORG_ADMIN, Role.PLANNER))]


def _now(request: Request) -> dt.datetime:
    """Tijd uit de geïnjecteerde klok."""
    now: dt.datetime = request.app.state.clock.now()
    return now


@router.post("/{day}/proposal", status_code=status.HTTP_201_CREATED)
async def create_proposal(
    day: dt.date, body: ProposalIn, principal: Planner, request: Request, db: DbSession
) -> ProposalOut:
    return await service.create_proposal(
        db, principal, request.app.state.planner, _now(request), day, body
    )


@router.get("/{day}/proposal")
async def get_proposal(day: dt.date, principal: Planner, db: DbSession) -> ProposalOut:
    return await service.get_proposal(db, principal, day)


@router.post("/proposals/{proposal_id}/reorder")
async def reorder_route(
    proposal_id: uuid.UUID, body: ReorderIn, principal: Planner, request: Request, db: DbSession
) -> ProposalOut:
    return await reorder.reorder(
        db, principal, request.app.state.planner, _now(request), proposal_id, body
    )


@router.post('/proposals/{proposal_id}/transfer')
async def transfer_stop(proposal_id: uuid.UUID, body: TransferIn, principal: Planner, request: Request, db: DbSession) -> ProposalOut:
    return await transfer.transfer(db, principal, request.app.state.planner, _now(request), proposal_id, body)


@router.patch("/proposals/{proposal_id}/routes/{vehicle_id}")
async def assign_driver(
    proposal_id: uuid.UUID,
    vehicle_id: uuid.UUID,
    body: RouteDriverIn,
    principal: Planner,
    request: Request,
    db: DbSession,
) -> ProposalOut:
    return await assign.assign_driver(
        db, principal, _now(request), proposal_id, vehicle_id, body
    )


@router.post("/proposals/{proposal_id}/release")
async def release_proposal(
    proposal_id: uuid.UUID, body: RevisionIn, principal: Planner, request: Request, db: DbSession
) -> ProposalOut:
    return await release.release(db, principal, _now(request), proposal_id, body)


@router.post("/proposals/{proposal_id}/withdraw")
async def withdraw_proposal(
    proposal_id: uuid.UUID, body: RevisionIn, principal: Planner, request: Request, db: DbSession
) -> ProposalOut:
    return await withdraw.withdraw(db, principal, _now(request), proposal_id, body)


@router.get("/{day}/trips")
async def list_trips(day: dt.date, principal: Planner, db: DbSession) -> list[TripOut]:
    return await trips_out.list_trips(db, principal, day)
