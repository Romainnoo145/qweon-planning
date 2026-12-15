"""Nep-plandienst voor planningtests: een kleine, voorspelbare simulator achter de injecteerbare
send van PlannerClient. /plan verdeelt de opdrachten om de beurt over de busjes (of op het vaste
busje), laden en direct daarna lossen, met oplopende lading. /reorder volgt de gegeven volgorde.
Ontvangen verzoeken worden bewaard."""

import copy
import json
from collections.abc import Callable
from typing import Any

from fastapi import FastAPI

from qweon.features.orders.planner_client import PlannerClient

BASE = "http://planner.test"
Tamper = Callable[[dict[str, Any]], dict[str, Any]]


def _stops(van: dict[str, Any], sequence: list[tuple[dict[str, Any], str]], dims: list[str]) -> list[dict[str, Any]]:
    load = dict.fromkeys(dims, 0)
    stops = []
    for order, kind in sequence:
        sign = 1 if kind == "pickup" else -1
        load = {d: load[d] + sign * order["demand"][d] for d in dims}
        stops.append(
            {
                "id": f"{van['id']}:{order['id']}:{kind}",
                "orderId": order["id"],
                "kind": kind,
                "coordinates": order[kind],
                "load": dict(load),
                "remaining": {d: van["capacity"][d] - load[d] for d in dims},
            }
        )
    return stops


def _route(van: dict[str, Any], sequence: list[tuple[dict[str, Any], str]], dims: list[str]) -> dict[str, Any]:
    stops = _stops(van, sequence, dims)
    return {
        "vehicleId": van["id"],
        "driverId": van.get("driverId"),
        "capacity": van["capacity"],
        "stops": stops,
        "distanceMeters": 1000 * len(stops),
        "durationSeconds": 60 * len(stops),
        # Zoals de echte plandienst (providers.ts roadRoute): een lijst [lng, lat]-punten.
        "geometry": [s["coordinates"] for s in stops],
    }


def simulate_plan(plan: dict[str, Any]) -> dict[str, Any]:
    vans, dims = plan["vehicles"], plan["dimensions"]
    assigned: dict[str, list[tuple[dict[str, Any], str]]] = {van["id"]: [] for van in vans}
    for index, order in enumerate(plan["orders"]):
        van_id = order.get("vehicleId") or vans[index % len(vans)]["id"]
        assigned[van_id] += [(order, "pickup"), (order, "delivery")]
    if plan.get('roundMode') == 'single_depot_round':
        depot = vans[0]['start']
        for sequence in assigned.values():
            sequence.sort(key=lambda pair: (0 if pair[1] == 'pickup' else 2) if pair[0][pair[1]] == depot else 1)
    return {
        "revision": plan["revision"],
        "date": plan["date"],
        "dimensions": dims,
        "engine": "Nep + test",
        "calculatedAt": "2026-09-24T08:00:00Z",
        "routes": [_route(van, assigned[van["id"]], dims) for van in vans if assigned[van["id"]]],
        "unassigned": [],
    }


def simulate_reorder(payload: dict[str, Any]) -> dict[str, Any]:
    plan, proposal = payload["input"], copy.deepcopy(payload["proposal"])
    orders = {order["id"]: order for order in plan["orders"]}
    van = next(v for v in plan["vehicles"] if v["id"] == payload["vehicleId"])
    sequence = []
    for stop_id in payload["stopIds"]:
        _, order_id, kind = stop_id.split(":")
        sequence.append((orders[order_id], kind))
    route = _route(van, sequence, plan["dimensions"])
    route["distanceMeters"] += 7
    route["manual"] = True
    proposal["routes"] = [
        route if r["vehicleId"] == payload["vehicleId"] else r for r in proposal["routes"]
    ]
    return proposal


class FakePlanner:
    def __init__(self) -> None:
        self.calls: list[tuple[str, dict[str, Any]]] = []
        # Per pad: vast antwoord (status, body), een uitzondering, of een functie die het
        # gesimuleerde antwoord aanpast.
        self.answers: dict[str, tuple[int, Any] | Exception | Tamper] = {}

    def paths(self) -> list[str]:
        return [path for path, _ in self.calls]

    def last(self, path: str) -> dict[str, Any]:
        return [payload for p, payload in self.calls if p == path][-1]

    async def send(self, url: str, body: bytes, *, timeout: float) -> tuple[int, bytes]:
        assert url.startswith(BASE)
        assert timeout == 120.0
        path, payload = url.removeprefix(BASE), json.loads(body)
        self.calls.append((path, payload))
        answer = self.answers.get(path)
        if isinstance(answer, Exception):
            raise answer
        if isinstance(answer, tuple):
            status, data = answer
            return status, json.dumps(data).encode()
        result = simulate_plan(payload) if path == "/plan" else simulate_reorder(payload)
        if answer is not None:
            result = answer(result)
        return 200, json.dumps(result).encode()


def install(app: FastAPI) -> FakePlanner:
    fake = FakePlanner()
    app.state.planner = PlannerClient(BASE, send=fake.send)
    return fake
