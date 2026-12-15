"""Opdrachten lezen, handmatig invoeren, corrigeren en annuleren.

Iedere query loopt via de scoping-helpers; een opdracht van een andere organisatie bestaat
voor de aanroeper niet (404).
"""

import datetime as dt
import logging
import uuid

from sqlalchemy import func
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from qweon.core.errors import DomainError, check_revision, not_found
from qweon.core.roles import Principal
from qweon.core.scoping import get_scoped, scoped_select
from qweon.features.fleet.models import Vehicle
from qweon.features.orders.execution import execution_by_order
from qweon.features.orders.models import ORDER_STATUSES, STOP_KINDS, Order, OrderStop
from qweon.features.orders.normalise import (
    fingerprint,
    order_out,
    order_source,
    row_source,
    status_for,
)
from qweon.features.orders.schemas import (
    OrderCreate,
    OrderListOut,
    OrderOut,
    OrderPatch,
    OrderSource,
    StopPatch,
    scaled,
)

logger = logging.getLogger("qweon.orders")

LOCKED = frozenset({"planned", "cancelled"})
Stops = dict[str, OrderStop]


async def stops_of(
    db: AsyncSession, principal: Principal, order_ids: list[uuid.UUID], *, for_update: bool = False
) -> dict[uuid.UUID, Stops]:
    statement = scoped_select(OrderStop, principal).where(OrderStop.order_id.in_(order_ids))
    if for_update:
        statement = statement.with_for_update()
    grouped: dict[uuid.UUID, Stops] = {}
    for stop in (await db.execute(statement)).scalars():
        grouped.setdefault(stop.order_id, {})[stop.kind] = stop
    return grouped


async def load(
    db: AsyncSession, principal: Principal, order_id: uuid.UUID, *, for_update: bool = False
) -> tuple[Order, Stops]:
    order = await get_scoped(db, Order, order_id, principal, for_update=for_update)
    if order is None:
        raise not_found("Deze opdracht")
    stops = await stops_of(db, principal, [order.id], for_update=for_update)
    return order, stops[order.id]


def editable(order: Order) -> None:
    if order.status in LOCKED:
        raise DomainError(
            409,
            "ORDER_LOCKED",
            "Deze opdracht is al ingepland of geannuleerd en kan niet meer worden gewijzigd.",
        )


def set_geocode(
    stop: OrderStop, status: str, note: str | None = None, candidates: object = None
) -> None:
    stop.geocode_status = status
    stop.geocode_note = note
    stop.candidates = candidates


def refresh(order: Order, stops: Stops, now: dt.datetime, *, source_changed: bool) -> None:
    """Na iedere wijziging: status (en bij een correctie de vingerafdruk) opnieuw bepalen."""
    source = order_source(order, stops)
    if source_changed:
        order.source_fingerprint = fingerprint(source)
    order.status = status_for(source)
    order.revision += 1
    order.updated_at = now


async def _check_vehicle(
    db: AsyncSession, principal: Principal, vehicle_id: uuid.UUID | None
) -> None:
    if vehicle_id is None:
        return
    vehicle = await get_scoped(db, Vehicle, vehicle_id, principal)
    if vehicle is None or not vehicle.active:
        raise DomainError(422, "UNKNOWN_VEHICLE", "Kies een actief busje.")


def new_order(
    principal: Principal,
    now: dt.datetime,
    source: OrderSource,
    planning_date: dt.date,
    preferred_vehicle_id: uuid.UUID | None = None,
) -> tuple[Order, list[OrderStop]]:
    """Nieuwe opdracht met stops; stops met coördinaten gelden als handmatig vastgelegd."""
    organisation_id = principal.require_organisation()
    order = Order(
        id=uuid.uuid4(),
        organisation_id=organisation_id,
        external_id=source.id,
        reference=source.reference,
        note=source.note,
        planning_date=planning_date,
        weight_kg=source.weight_kg,
        volume_liters=source.volume_liters,
        load_meter_hundredths=source.load_meter_hundredths,
        packages=source.packages,
        goods=source.goods,
        preferred_vehicle_id=preferred_vehicle_id,
        status=status_for(source),
        source_fingerprint=fingerprint(source),
        revision=1,
        created_at=now,
        updated_at=now,
    )
    stops = []
    for kind in STOP_KINDS:
        stop = getattr(source, kind)
        coordinates = stop.coordinates
        stops.append(
            OrderStop(
                id=uuid.uuid4(),
                organisation_id=organisation_id,
                order_id=order.id,
                kind=kind,
                name=stop.name,
                address=stop.address,
                country_code=stop.country_code,
                lat=None if coordinates is None else coordinates.lat,
                lng=None if coordinates is None else coordinates.lng,
                geocode_status="pending" if coordinates is None else "manual",
            )
        )
    return order, stops


def duplicate_order(external_id: str) -> DomainError:
    return DomainError(
        409, "ORDER_EXISTS", f"Opdracht {external_id} bestaat al. Wijzig die via Opdrachten."
    )


async def list_orders(
    db: AsyncSession, principal: Principal, day: dt.date, status: str | None
) -> OrderListOut:
    statement = scoped_select(Order, principal).where(Order.planning_date == day)
    counted = await db.execute(
        statement.with_only_columns(Order.status, func.count()).group_by(Order.status)
    )
    counts = dict.fromkeys(ORDER_STATUSES, 0) | {row[0]: row[1] for row in counted}
    if status is not None:
        statement = statement.where(Order.status == status)
    orders = list(
        (await db.execute(statement.order_by(Order.created_at, Order.external_id))).scalars()
    )
    stops = await stops_of(db, principal, [order.id for order in orders])
    execution = await execution_by_order(db, principal, [order.id for order in orders])
    return OrderListOut(
        date=day, counts=counts, orders=[order_out(order, stops[order.id]).model_copy(update={'execution_status':execution.get(order.id)}) for order in orders]
    )


async def get_order(db: AsyncSession, principal: Principal, order_id: uuid.UUID) -> OrderOut:
    order,stops=await load(db,principal,order_id)
    execution=await execution_by_order(db,principal,[order_id])
    return order_out(order,stops).model_copy(update={'execution_status':execution.get(order_id)})


async def create_order(
    db: AsyncSession, principal: Principal, now: dt.datetime, data: OrderCreate
) -> OrderOut:
    source = row_source(data)
    existing = await db.execute(
        scoped_select(Order, principal).where(Order.external_id == source.id)
    )
    if existing.scalar_one_or_none() is not None:
        raise duplicate_order(source.id)
    await _check_vehicle(db, principal, data.preferred_vehicle_id)
    order, stops = new_order(principal, now, source, data.date, data.preferred_vehicle_id)
    db.add(order)
    try:
        await db.flush()
        db.add_all(stops)
        await db.commit()
    except IntegrityError as exc:
        await db.rollback()
        raise duplicate_order(source.id) from exc
    logger.info("order_created", extra={"order_id": str(order.id)})
    return order_out(order, {stop.kind: stop for stop in stops})


def _patch_stop(stop: OrderStop, patch: StopPatch) -> None:
    sent = patch.model_fields_set
    if "name" in sent:
        stop.name = patch.name
    moved = ("address" in sent and patch.address is not None and patch.address != stop.address) or (
        "country_code" in sent and patch.country_code != stop.country_code
    )
    if "address" in sent and patch.address is not None:
        stop.address = patch.address  # type: ignore[assignment]  # hierboven op None gecontroleerd
    if "country_code" in sent:
        stop.country_code = patch.country_code
    if "coordinates" in sent:
        coordinates = patch.coordinates
        stop.lat = None if coordinates is None else coordinates.lat
        stop.lng = None if coordinates is None else coordinates.lng
        set_geocode(stop, "pending" if coordinates is None else "manual")
    elif moved:
        # Oude coördinaten horen bij het oude adres.
        stop.lat = stop.lng = None
        set_geocode(stop, "pending")


async def patch_order(
    db: AsyncSession, principal: Principal, now: dt.datetime, order_id: uuid.UUID, data: OrderPatch
) -> OrderOut:
    order, stops = await load(db, principal, order_id, for_update=True)
    check_revision(data.revision, order.revision)
    editable(order)
    sent = data.model_fields_set
    if data.id is not None and data.id.strip() != order.external_id:
        raise DomainError(
            422, "EXTERNAL_ID_IMMUTABLE", "Het opdracht-ID kan niet worden gewijzigd."
        )
    if "reference" in sent:
        order.reference = data.reference or order.external_id
    if "note" in sent:
        order.note = data.note
    if data.date is not None:
        order.planning_date = data.date
    if "weight_kg" in sent:
        order.weight_kg = scaled(data.weight_kg, 1, "Gewicht")
    if "volume_m3" in sent:
        order.volume_liters = scaled(data.volume_m3, 1000, "Volume")
    if "load_meters" in sent:
        order.load_meter_hundredths = scaled(data.load_meters, 100, "Laadmeters")
    if "packages" in sent:
        order.packages = data.packages
    if "goods" in sent:
        order.goods = data.goods
    if "preferred_vehicle_id" in sent and data.preferred_vehicle_id != order.preferred_vehicle_id:
        await _check_vehicle(db, principal, data.preferred_vehicle_id)
        order.preferred_vehicle_id = data.preferred_vehicle_id
    for kind in STOP_KINDS:
        patch = getattr(data, kind)
        if patch is not None:
            _patch_stop(stops[kind], patch)
    refresh(order, stops, now, source_changed=True)
    await db.commit()
    return order_out(order, stops)


async def cancel_order(
    db: AsyncSession, principal: Principal, now: dt.datetime, order_id: uuid.UUID, revision: int
) -> OrderOut:
    order, stops = await load(db, principal, order_id, for_update=True)
    check_revision(revision, order.revision)
    editable(order)
    order.status = "cancelled"
    order.revision += 1
    order.updated_at = now
    await db.commit()
    logger.info("order_cancelled", extra={"order_id": str(order.id)})
    return order_out(order, stops)
