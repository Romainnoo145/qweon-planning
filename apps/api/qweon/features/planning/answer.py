"""Controle van een antwoord van de plandienst, vóór er iets wordt opgeslagen.

Iedere stop hoort bij een verzonden opdracht en een gekozen busje; een ingeplande opdracht heeft
precies één laad- en één losstop in hetzelfde busje, laden eerst (zoals VROOM paren eist); geen
opdracht is tegelijk ingepland en niet ingepland, en geen verzonden opdracht ontbreekt. Klopt
iets niet, dan 502 PLANNER_INVALID_RESPONSE en blijft alles ongewijzigd.
"""

import logging
import math
from dataclasses import dataclass, field
from typing import Any

from qweon.features.orders.models import STOP_KINDS
from qweon.features.orders.planner_client import routes_invalid
from qweon.features.planning.snapshot import Snapshot

logger = logging.getLogger("qweon.planning")


@dataclass
class PlannedStop:
    order_id: str
    kind: str
    load: dict[str, int]
    remaining: dict[str, int]


@dataclass
class PlannedRoute:
    vehicle_id: str
    stops: list[PlannedStop]
    distance_meters: int
    duration_seconds: int
    geometry: Any


@dataclass
class PlannedAnswer:
    engine: str
    routes: list[PlannedRoute]
    unassigned: list[dict[str, str]]
    warnings: list[str] = field(default_factory=list)

    def route(self, vehicle_id: str) -> PlannedRoute | None:
        return next((r for r in self.routes if r.vehicle_id == vehicle_id), None)


class _Invalid(Exception):
    """Interne reden (zonder inhoud van het verzoek) waarom het antwoord onbruikbaar is."""


def _whole(value: Any) -> int:
    if isinstance(value, bool) or not isinstance(value, int | float):
        raise _Invalid("number")
    if not math.isfinite(value) or value < 0:
        raise _Invalid("number")
    return int(round(value))


MAX_GEOMETRY_POINTS = 50_000


def _point(value: Any) -> list[float]:
    if not isinstance(value, list) or len(value) != 2:
        raise _Invalid("geometry_point")
    lng, lat = value
    for number, limit in ((lng, 180), (lat, 90)):
        if isinstance(number, bool) or not isinstance(number, int | float):
            raise _Invalid("geometry_point")
        if not math.isfinite(number) or abs(number) > limit:
            raise _Invalid("geometry_point")
    return [float(lng), float(lat)]


def _geometry(value: Any) -> dict[str, Any] | None:
    """De plandienst geeft de weg als lijst [lng, lat]-punten (OSRM, providers.ts roadRoute);
    opgeslagen en teruggegeven als GeoJSON LineString, zodat de kaart hem direct kan tekenen."""
    if value is None:
        return None
    if not isinstance(value, list) or not 2 <= len(value) <= MAX_GEOMETRY_POINTS:
        raise _Invalid("geometry")
    return {"type": "LineString", "coordinates": [_point(point) for point in value]}


def _quantities(value: Any, dimensions: list[str]) -> dict[str, int]:
    if not isinstance(value, dict):
        raise _Invalid("quantities")
    if any(isinstance(value.get(d), bool) or not isinstance(value.get(d), int) or value[d] < 0 for d in dimensions):
        raise _Invalid('quantities')
    return {dimension: value[dimension] for dimension in dimensions}


def _route(raw: Any, snapshot: Snapshot, dimensions: list[str]) -> PlannedRoute:
    if not isinstance(raw, dict) or raw.get("vehicleId") not in snapshot.vans:
        raise _Invalid("vehicle")
    vehicle_id, stops = raw["vehicleId"], raw.get("stops")
    if not isinstance(stops, list):
        raise _Invalid("stops")
    sent, planned = snapshot.sent, []
    capacity = snapshot.vans[vehicle_id].capacity(dimensions)
    load = dict.fromkeys(dimensions, 0)
    single = snapshot.plan_input.get('roundMode') == 'single_depot_round'
    depot = snapshot.plan_input['vehicles'][0]['start']
    stage = 0
    for stop in stops:
        if not isinstance(stop, dict) or stop.get("orderId") not in sent:
            raise _Invalid("order")
        if stop.get("kind") not in STOP_KINDS:
            raise _Invalid("kind")
        if sent[stop["orderId"]].get("vehicleId", vehicle_id) != vehicle_id:
            raise _Invalid("preferred_vehicle")
        order = sent[stop['orderId']]
        if single:
            at_depot = all(round(a, 6) == round(b, 6) for a, b in zip(order[stop['kind']], depot))
            next_stage = (0 if stop['kind'] == 'pickup' else 2) if at_depot else 1
            if next_stage < stage:
                raise _Invalid('intermediate_depot')
            stage = next_stage
        sign = 1 if stop['kind'] == 'pickup' else -1
        load = {d: load[d] + sign * order['demand'][d] for d in dimensions}
        if any(load[d] < 0 or load[d] > capacity[d] for d in dimensions):
            raise _Invalid('capacity')
        if _quantities(stop.get('load'), dimensions) != load or _quantities(stop.get('remaining'), dimensions) != {d: capacity[d] - load[d] for d in dimensions}:
            raise _Invalid('forged_load')
        planned.append(
            PlannedStop(
                order_id=stop["orderId"],
                kind=stop["kind"],
                load=_quantities(stop.get("load"), dimensions),
                remaining=_quantities(stop.get("remaining"), dimensions),
            )
        )
    if any(load.values()):
        raise _Invalid('remaining_cargo')
    return PlannedRoute(
        vehicle_id=vehicle_id,
        stops=planned,
        distance_meters=_whole(raw.get("distanceMeters")),
        duration_seconds=_whole(raw.get("durationSeconds")),
        geometry=_geometry(raw.get("geometry")),
    )


def _pairs(routes: list[PlannedRoute]) -> set[str]:
    """Iedere ingeplande opdracht: één laad- en één losstop, zelfde busje, laden eerst."""
    places: dict[str, dict[str, tuple[str, int]]] = {}
    for route in routes:
        for index, stop in enumerate(route.stops):
            kinds = places.setdefault(stop.order_id, {})
            if stop.kind in kinds:
                raise _Invalid("duplicate_stop")
            kinds[stop.kind] = (route.vehicle_id, index)
    for kinds in places.values():
        if set(kinds) != set(STOP_KINDS):
            raise _Invalid("unpaired")
        (pickup_van, pickup_at), (delivery_van, delivery_at) = kinds["pickup"], kinds["delivery"]
        if pickup_van != delivery_van:
            raise _Invalid("split_pair")
        if pickup_at > delivery_at:
            raise _Invalid("delivery_before_pickup")
    return set(places)


def _unassigned(raw: Any, snapshot: Snapshot, routed: set[str]) -> list[dict[str, str]]:
    if raw is None:
        raw = []
    if not isinstance(raw, list):
        raise _Invalid("unassigned")
    found: list[dict[str, str]] = []
    for item in raw:
        order_id = item.get("orderId") if isinstance(item, dict) else None
        reason = item.get("reason") if isinstance(item, dict) else None
        if order_id not in snapshot.sent or order_id in routed:
            raise _Invalid("unassigned_order")
        if any(entry["orderId"] == order_id for entry in found):
            raise _Invalid("unassigned_duplicate")
        if not isinstance(reason, str) or not reason.strip():
            raise _Invalid("unassigned_reason")
        found.append({"orderId": order_id, "reason": reason.strip()[:500]})
    return found


def parse_answer(answer: dict[str, Any], snapshot: Snapshot) -> PlannedAnswer:
    dimensions: list[str] = snapshot.plan_input["dimensions"]
    try:
        raw_routes = answer.get("routes")
        if not isinstance(raw_routes, list):
            raise _Invalid("routes")
        routes = [_route(raw, snapshot, dimensions) for raw in raw_routes]
        if len({route.vehicle_id for route in routes}) != len(routes):
            raise _Invalid("duplicate_vehicle")
        routed = _pairs(routes)
        unassigned = _unassigned(answer.get("unassigned"), snapshot, routed)
        warnings = answer.get('warnings', [])
        if not isinstance(warnings, list) or len(warnings) > 10 or any(not isinstance(w, str) or len(w) > 500 for w in warnings):
            raise _Invalid('warnings')
        if routed | {entry["orderId"] for entry in unassigned} != set(snapshot.sent):
            raise _Invalid("missing_order")
    except _Invalid as exc:
        logger.warning("planner_answer_rejected", extra={"reason": str(exc)})
        raise routes_invalid() from exc
    engine = answer.get("engine")
    return PlannedAnswer(
        engine=engine.strip()[:50] if isinstance(engine, str) and engine.strip() else "onbekend",
        routes=routes,
        unassigned=unassigned,
        warnings=warnings,
    )
