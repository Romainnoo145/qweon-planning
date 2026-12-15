"""Planning: routevoorstel berekenen, controleren en opslaan."""

from typing import Any
from urllib.error import URLError

import httpx
import pytest
from fastapi import FastAPI
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from qweon.core.clock import FakeClock
from qweon.features.planning.models import Proposal
from tests.fake_planner import Tamper, install
from tests.factories import make_order, make_org, make_place, make_vehicle
from tests.planning_world import DAY, URL, code, make_world, nothing_stored, propose



async def test_proposal_maps_stops_to_order_stops_and_get_returns_it(
    app: FastAPI, client: httpx.AsyncClient, db: AsyncSession, clock: FakeClock
) -> None:
    # Arrange
    world = await make_world(db, clock)
    planner = install(app)

    # Act
    created = await propose(client, world)
    fetched = await client.get(URL, headers=world.headers)

    # Assert
    assert created.status_code == 201
    body = created.json()
    assert (body["status"], body["revision"], body["dimensions"]) == ("draft", 1, ["weightKg"])
    assert body["engine"] == "Nep + test"
    first, second = body["routes"]
    assert (first["vehicleName"], first["driverName"], second["driverId"]) == ("Bus 1", "Piet", None)
    assert first["capacity"] == {"weightKg": 1000}
    assert [s["orderId"] for s in first["stops"]] == [str(world.orders[i][0].id) for i in (0, 0, 2, 2)]
    assert [s["load"] for s in first["stops"]] == [{"weightKg": w} for w in (100, 0, 100, 0)]
    order, stops = world.orders[1]
    assert [(s["orderStopId"], s["kind"], s["reference"]) for s in second["stops"]] == [
        (str(stops["pickup"].id), "pickup", "Ref SO-002"),
        (str(stops["delivery"].id), "delivery", "Ref SO-002"),
    ]
    assert second["stops"][0]["coordinates"] == {"lat": 52.01, "lng": 5.01}
    assert [(s["packages"], s["goods"]) for s in second["stops"]] == [(None, None), (None, None)]
    assert body["unassigned"] == body["notPlannable"] == []
    assert fetched.status_code == 200
    assert fetched.json() == body
    sent = planner.last("/plan")
    assert sent["orders"][1] == {
        "id": str(order.id),
        "pickup": [5.01, 52.01],
        "delivery": [5.02, 52.02],
        "demand": {"weightKg": 100},
    }
    assert sent["vehicles"][0] == {
        "id": world.van_ids[0],
        "driverId": first["driverId"],
        "capacity": {"weightKg": 1000},
        "start": [5.1, 52.1],
        "end": [5.1, 52.1],
    }
    assert len(sent["revision"]) == 64


async def test_more_than_100_ready_orders_is_refused_before_the_planner(
    app: FastAPI, client: httpx.AsyncClient, db: AsyncSession, clock: FakeClock
) -> None:
    # Arrange
    world = await make_world(db, clock, vans=1, orders=101)
    planner = install(app)

    # Act
    response = await propose(client, world)

    # Assert
    assert code(response) == (422, "PLAN_LIMIT_ORDERS")
    assert "er staan er 101 klaar" in response.json()["detail"]["message"]
    assert planner.calls == []


@pytest.mark.parametrize("count", [0, 11])
async def test_zero_or_more_than_10_vans_is_refused(
    count: int, app: FastAPI, client: httpx.AsyncClient, db: AsyncSession, clock: FakeClock
) -> None:
    # Arrange
    world = await make_world(db, clock, vans=count, orders=1)
    planner = install(app)

    # Act
    response = await propose(client, world)

    # Assert
    assert code(response) == (422, "PLAN_LIMIT_VANS")
    assert planner.calls == []


@pytest.mark.parametrize(
    ("problem", "expected"),
    [
        ("no_depot", (422, "VEHICLE_NO_DEPOT")),
        ("inactive", (422, "VEHICLE_INACTIVE")),
        ("other_org", (404, "not_found")),
    ],
)
async def test_a_van_that_cannot_drive_is_refused(
    problem: str,
    expected: tuple[int, str],
    app: FastAPI,
    client: httpx.AsyncClient,
    db: AsyncSession,
    clock: FakeClock,
) -> None:
    # Arrange
    world = await make_world(db, clock, vans=1, orders=1)
    other = await make_org(db, clock, "Transport B")
    if problem == "other_org":
        van = await make_vehicle(db, clock, other, "Bus B", depot=await make_place(db, clock, other))
    else:
        van = await make_vehicle(db, clock, world.org, "Bus X", depot=None, active=problem != "inactive")
        if problem == "no_depot":
            depot = await make_place(db, clock, world.org, "Oud", active=False)
            van.depot_id = depot.id
            await db.commit()
    world.vans.append(van)
    planner = install(app)

    # Act
    response = await propose(client, world)

    # Assert
    assert code(response) == expected
    if problem == "no_depot":
        assert response.json()["detail"]["message"] == "Kies een vertrekadres voor Bus X."
    assert planner.calls == []
    assert await nothing_stored(db)


async def test_draft_and_unselected_preferred_van_orders_are_not_sent(
    app: FastAPI, client: httpx.AsyncClient, db: AsyncSession, clock: FakeClock
) -> None:
    # Arrange
    world = await make_world(db, clock, vans=2, orders=1)
    draft, _ = await make_order(db, clock, world.org, "SO-900", DAY, weight_kg=None)
    fixed, _ = await make_order(db, clock, world.org, "SO-901", DAY, preferred_vehicle=world.vans[1])
    world.vans.pop()
    planner = install(app)

    # Act
    response = await propose(client, world)

    # Assert
    assert response.status_code == 201
    body = response.json()
    assert body["notPlannable"] == [
        {"orderId": str(draft.id), "reference": "Ref SO-900", "issues": ["Gewicht ontbreekt."]}
    ]
    assert body["unassigned"] == [
        {"orderId": str(fixed.id), "reference": "Ref SO-901", "reason": "Vast busje Bus 2 is niet geselecteerd."}
    ]
    assert [o["id"] for o in planner.last("/plan")["orders"]] == [str(world.orders[0][0].id)]


async def test_an_extra_dimension_needs_capacity_on_every_van_and_an_amount_on_orders(
    app: FastAPI, client: httpx.AsyncClient, db: AsyncSession, clock: FakeClock
) -> None:
    # Arrange
    world = await make_world(db, clock, vans=1, orders=1)
    planner = install(app)

    # Act
    missing = await propose(client, world, dimensions=["weightKg", "volumeLiters"])
    world.vans[0].capacity_liters = 8000
    await db.commit()
    measured, _ = await make_order(db, clock, world.org, "SO-500", DAY, volume_liters=1200)
    planned = await propose(client, world, dimensions=["weightKg", "volumeLiters"])

    # Assert
    assert code(missing) == (422, "VEHICLE_CAPACITY_MISSING")
    assert "Bus 1" in missing.json()["detail"]["message"]
    assert planned.status_code == 201
    assert planned.json()["unassigned"][0]["reason"] == "Vul het volume in."
    assert planner.last("/plan")["orders"] == [
        {
            "id": str(measured.id),
            "pickup": [5.01, 52.01],
            "delivery": [5.02, 52.02],
            "demand": {"weightKg": 100, "volumeLiters": 1200},
        }
    ]
    assert planned.json()["routes"][0]["capacity"] == {"weightKg": 1000, "volumeLiters": 8000}


@pytest.mark.parametrize(
    ("answer", "expected"),
    [
        (URLError(ConnectionRefusedError("geweigerd")), (503, "PLANNER_UNAVAILABLE")),
        ((503, {"error": "Stuk", "code": "PROVIDER_UNAVAILABLE"}), (503, "PLANNER_UNAVAILABLE")),
        ((422, {"error": "Busje te klein.", "code": "PLANNING_FAILED"}), (422, "PLANNER_REJECTED")),
        ((200, ["geen", "voorstel"]), (502, "PLANNER_INVALID_RESPONSE")),
    ],
)
async def test_planner_failures_store_nothing(
    answer: Any,
    expected: tuple[int, str],
    app: FastAPI,
    client: httpx.AsyncClient,
    db: AsyncSession,
    clock: FakeClock,
) -> None:
    # Arrange
    world = await make_world(db, clock)
    install(app).answers["/plan"] = answer

    # Act
    response = await propose(client, world)

    # Assert
    assert code(response) == expected
    if expected[1] == "PLANNER_REJECTED":
        assert response.json()["detail"]["message"] == "Busje te klein."
        assert response.json()["detail"]["plannerCode"] == "PLANNING_FAILED"
    if expected[0] == 503:
        assert "Uw opdrachten zijn bewaard." in response.json()["detail"]["message"]
    assert await nothing_stored(db)


def _unknown_order(result: dict[str, Any]) -> dict[str, Any]:
    result["routes"][0]["stops"][0]["orderId"] = "00000000-0000-0000-0000-000000000000"
    return result


def _split_pair(result: dict[str, Any]) -> dict[str, Any]:
    first, second = result["routes"]
    first["stops"][1], second["stops"][1] = second["stops"][1], first["stops"][1]
    return result


def _delivery_first(result: dict[str, Any]) -> dict[str, Any]:
    stops = result["routes"][0]["stops"]
    stops[0], stops[1] = stops[1], stops[0]
    return result


def _routed_and_unassigned(result: dict[str, Any]) -> dict[str, Any]:
    order_id = result["routes"][0]["stops"][0]["orderId"]
    result["unassigned"] = [{"orderId": order_id, "reason": "Past niet."}]
    return result


def _geometry(value: Any) -> Tamper:
    def tamper(result: dict[str, Any]) -> dict[str, Any]:
        result["routes"][0]["geometry"] = value
        return result

    return tamper


@pytest.mark.parametrize(
    "tamper",
    [
        _unknown_order,
        _split_pair,
        _delivery_first,
        _routed_and_unassigned,
        _geometry([[5.1, 52.0]]),
        _geometry([[5.1, 52.0], [5.2, 95.0]]),
        _geometry([[5.1, 52.0], ["5.2", 52.1]]),
        _geometry({"type": "Point", "coordinates": [5.1, 52.0]}),
    ],
)
async def test_an_inconsistent_planner_answer_is_rejected_andnothing_stored(
    tamper: Tamper, app: FastAPI, client: httpx.AsyncClient, db: AsyncSession, clock: FakeClock
) -> None:
    # Arrange
    world = await make_world(db, clock, vans=2, orders=2)
    install(app).answers["/plan"] = tamper

    # Act
    response = await propose(client, world)

    # Assert
    assert code(response) == (502, "PLANNER_INVALID_RESPONSE")
    assert await nothing_stored(db)


async def test_road_geometry_is_stored_and_returned_as_a_geojson_line(
    app: FastAPI, client: httpx.AsyncClient, db: AsyncSession, clock: FakeClock
) -> None:
    # Arrange
    world = await make_world(db, clock, vans=1, orders=1)
    install(app)

    # Act
    response = await propose(client, world)

    # Assert
    assert response.status_code == 201, response.text
    geometry = response.json()["routes"][0]["geometry"]
    assert geometry["type"] == "LineString"
    assert len(geometry["coordinates"]) == 2
    assert all(len(point) == 2 for point in geometry["coordinates"])


async def test_a_new_proposal_supersedes_the_old_draft(
    app: FastAPI, client: httpx.AsyncClient, db: AsyncSession, clock: FakeClock
) -> None:
    # Arrange
    world = await make_world(db, clock)
    install(app)
    first = (await propose(client, world)).json()

    # Act
    second = await propose(client, world)
    fetched = await client.get(URL, headers=world.headers)

    # Assert
    assert second.status_code == 201
    assert fetched.json()["id"] == second.json()["id"] != first["id"]
    statuses = (await db.execute(select(Proposal.id, Proposal.status))).all()
    assert {(str(i), s) for i, s in statuses} == {(first["id"], "superseded"), (second.json()["id"], "draft")}


