"""Opdrachten: import, lijst per dag, handmatig invoeren, corrigeren, annuleren en adrescontrole
(beheerder en planner)."""

import datetime as dt
import uuid
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Query, Request, status

from qweon.core.db import DbSession
from qweon.core.roles import Principal, Role
from qweon.features.auth.access import require
from qweon.features.orders import imports, resolve, service
from qweon.features.orders.schemas import (
    CommitOut,
    OrderCreate,
    OrderListOut,
    OrderOut,
    OrderPatch,
    PreviewOut,
    ResolveIn,
    RevisionIn,
    StopKind,
)

router = APIRouter(prefix="/api/orders", tags=["orders"])

Planner = Annotated[Principal, Depends(require(Role.ORG_ADMIN, Role.PLANNER))]
OrderStatus = Literal["draft", "ready", "planned", "cancelled"]


def _now(request: Request) -> dt.datetime:
    """Tijd uit de geïnjecteerde klok."""
    now: dt.datetime = request.app.state.clock.now()
    return now


@router.get("")
async def list_orders(
    principal: Planner,
    db: DbSession,
    day: Annotated[dt.date, Query(alias="date")],
    state: Annotated[OrderStatus | None, Query(alias="status")] = None,
) -> OrderListOut:
    return await service.list_orders(db, principal, day, state)


@router.post("/imports/preview")
async def preview_import(principal: Planner, request: Request, db: DbSession) -> PreviewOut:
    return await imports.preview(db, principal, await imports.read_import(request))


@router.post("/imports/commit")
async def commit_import(principal: Planner, request: Request, db: DbSession) -> CommitOut:
    data = await imports.read_import(request)
    return await imports.commit(db, principal, _now(request), data)


@router.post("", status_code=status.HTTP_201_CREATED)
async def create_order(
    body: OrderCreate, principal: Planner, request: Request, db: DbSession
) -> OrderOut:
    return await service.create_order(db, principal, _now(request), body)


@router.get("/{order_id}")
async def get_order(order_id: uuid.UUID, principal: Planner, db: DbSession) -> OrderOut:
    return await service.get_order(db, principal, order_id)


@router.patch("/{order_id}")
async def patch_order(
    order_id: uuid.UUID, body: OrderPatch, principal: Planner, request: Request, db: DbSession
) -> OrderOut:
    return await service.patch_order(db, principal, _now(request), order_id, body)


@router.post("/{order_id}/cancel")
async def cancel_order(
    order_id: uuid.UUID, body: RevisionIn, principal: Planner, request: Request, db: DbSession
) -> OrderOut:
    return await service.cancel_order(db, principal, _now(request), order_id, body.revision)


@router.post("/{order_id}/stops/{kind}/resolve")
async def resolve_stop(
    order_id: uuid.UUID,
    kind: StopKind,
    principal: Planner,
    request: Request,
    db: DbSession,
    body: ResolveIn | None = None,
) -> OrderOut:
    return await resolve.resolve_stop(
        db,
        principal,
        request.app.state.planner,
        _now(request),
        order_id,
        kind,
        None if body is None else body.address,
    )
