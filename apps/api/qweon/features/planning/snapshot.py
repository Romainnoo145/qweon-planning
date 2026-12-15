"""Eén definitie van de invoer voor de plandienst, rechtstreeks uit de database.

Zowel een nieuwe berekening als een handmatige volgorde bouwt de invoer hier, en de
vingerafdruk (sha256 over de invoer plus de revisies van alle betrokken opdrachten, busjes,
adressen en chauffeurs) toont of een opgeslagen voorstel nog bij de gegevens past.
"""

import datetime as dt
import hashlib
import json
import uuid
from dataclasses import dataclass, field
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from qweon.core.errors import DomainError
from qweon.core.roles import Principal
from qweon.core.scoping import scoped_select
from qweon.features.fleet.models import Vehicle
from qweon.features.orders.models import Order, OrderStop
from qweon.features.orders.normalise import issues, order_source
from qweon.features.orders.service import stops_of
from qweon.features.planning.vans import Van, load_vans

MAX_ORDERS = 100
MAX_VANS = 10
DEMAND = {
    "weightKg": "weight_kg",
    "volumeLiters": "volume_liters",
    "loadMeterHundredths": "load_meter_hundredths",
}
MISSING_DEMAND = {"volumeLiters": "Vul het volume in.", "loadMeterHundredths": "Vul de laadmeters in."}


@dataclass
class Snapshot:
    plan_input: dict[str, Any]
    fingerprint: str
    not_plannable: list[dict[str, Any]]
    pre_unassigned: list[dict[str, str]]
    vans: dict[str, Van]
    # Alle opdrachten van de dag die meetellen (ook concepten en niet verzonden), per id-tekst.
    orders: dict[str, Order] = field(default_factory=dict)
    stops: dict[uuid.UUID, dict[str, OrderStop]] = field(default_factory=dict)

    @property
    def sent(self) -> dict[str, dict[str, Any]]:
        return {order["id"]: order for order in self.plan_input["orders"]}


def canonical(value: Any) -> str:
    return json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=False)


def check_van_count(count: int) -> None:
    if count < 1:
        raise DomainError(422, "PLAN_LIMIT_VANS", "Kies minstens één busje.")
    if count > MAX_VANS:
        raise DomainError(
            422,
            "PLAN_LIMIT_VANS",
            f"Een berekening telt hooguit {MAX_VANS} busjes; er zijn er {count} gekozen.",
        )


def point(stop: OrderStop) -> list[float]:
    if stop.lat is None or stop.lng is None:
        raise ValueError("stop zonder locatie")
    return [float(stop.lng), float(stop.lat)]


async def _vehicle_names(
    db: AsyncSession, principal: Principal, vehicle_ids: set[uuid.UUID]
) -> dict[uuid.UUID, Vehicle]:
    if not vehicle_ids:
        return {}
    statement = scoped_select(Vehicle, principal).where(Vehicle.id.in_(vehicle_ids))
    return {vehicle.id: vehicle for vehicle in (await db.execute(statement)).scalars()}


def _limits(count: int) -> None:
    if count > MAX_ORDERS:
        raise DomainError(
            422,
            "PLAN_LIMIT_ORDERS",
            f"Een berekening telt hooguit {MAX_ORDERS} opdrachten; er staan er {count} klaar. "
            "Plan in delen.",
        )
    if count == 0:
        raise DomainError(
            422, "NOTHING_TO_PLAN", "Er staan op deze dag geen opdrachten klaar om te plannen."
        )


async def build_snapshot(
    db: AsyncSession,
    principal: Principal,
    day: dt.date,
    vehicle_ids: list[uuid.UUID],
    dimensions: list[str],
    round_mode: str = 'paired',
) -> Snapshot:
    """Alleen lezen. Gooit DomainError als de keuze niet te plannen is."""
    check_van_count(len(vehicle_ids))
    vans = await load_vans(db, principal, day, vehicle_ids, dimensions)
    statement = (
        scoped_select(Order, principal)
        .where(Order.planning_date == day, Order.status.in_(("ready", "draft")))
        .order_by(Order.external_id)
    )
    orders = list((await db.execute(statement)).scalars())
    stops = await stops_of(db, principal, [order.id for order in orders])
    preferred = {o.preferred_vehicle_id for o in orders if o.preferred_vehicle_id is not None}
    others = await _vehicle_names(db, principal, preferred - {van.vehicle.id for van in vans.values()})

    not_plannable: list[dict[str, Any]] = []
    pre_unassigned: list[dict[str, str]] = []
    sent: list[dict[str, Any]] = []
    for order in orders:
        order_id, own = str(order.id), stops[order.id]
        found = issues(order_source(order, own))
        if order.status != "ready" or found:
            not_plannable.append({"orderId": order_id, "issues": found})
            continue
        vehicle = order.preferred_vehicle_id
        if vehicle is not None and str(vehicle) not in vans:
            reason = (
                f"Vast busje {others[vehicle].name} is niet geselecteerd."
                if vehicle in others
                else "Het vaste busje van deze opdracht is niet geselecteerd."
            )
            pre_unassigned.append({"orderId": order_id, "reason": reason})
            continue
        missing = [d for d in dimensions if getattr(order, DEMAND[d]) is None]
        if missing:
            pre_unassigned.append({"orderId": order_id, "reason": MISSING_DEMAND[missing[0]]})
            continue
        planned: dict[str, Any] = {
            "id": order_id,
            "pickup": point(own["pickup"]),
            "delivery": point(own["delivery"]),
            "demand": {d: getattr(order, DEMAND[d]) for d in dimensions},
        }
        if vehicle is not None:
            planned["vehicleId"] = str(vehicle)
        sent.append(planned)
    _limits(len(sent))

    plan_input: dict[str, Any] = {
        "date": day.isoformat(),
        "dimensions": list(dimensions),
        "orders": sent,
        "vehicles": [van.planner_input(dimensions) for van in vans.values()],
    }
    if round_mode != 'paired':
        plan_input['roundMode'] = round_mode
        depot = plan_input['vehicles'][0]['start']
        same = lambda a, b: a is not None and b is not None and all(round(x, 6) == round(y, 6) for x, y in zip(a, b))
        if any(not same(v['start'], depot) or not same(v.get('end'), depot) for v in plan_input['vehicles']):
            raise DomainError(422, 'DEPOT_ROUND_INVALID', 'Eén depotronde vereist hetzelfde vertrek- en retourdepot voor alle busjes.')
        if any(same(o['pickup'], depot) == same(o['delivery'], depot) for o in sent):
            raise DomainError(422, 'DEPOT_ROUND_INVALID', 'Iedere opdracht moet precies één laad- of losadres bij het depot hebben.')
    revisions = {
        "orders": {str(order.id): order.revision for order in orders},
        "vehicles": {
            str(vehicle.id): vehicle.revision
            for vehicle in [*(van.vehicle for van in vans.values()), *others.values()]
        },
        "places": {str(van.depot.id): van.depot.revision for van in vans.values()},
        "drivers": {
            str(van.driver.id): van.driver.revision for van in vans.values() if van.driver
        },
    }
    digest = hashlib.sha256(
        canonical({"input": plan_input, "revisions": revisions}).encode("utf-8")
    ).hexdigest()
    plan_input["revision"] = digest
    return Snapshot(
        plan_input=plan_input,
        fingerprint=digest,
        not_plannable=not_plannable,
        pre_unassigned=pre_unassigned,
        vans=vans,
        orders={str(order.id): order for order in orders},
        stops=stops,
    )
