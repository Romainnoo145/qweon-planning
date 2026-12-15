"""Planning: handmatige volgorde van een route in een concept-voorstel."""


from typing import Any

import httpx
import pytest
from fastapi import FastAPI
from sqlalchemy.ext.asyncio import AsyncSession

from qweon.core.clock import FakeClock
from qweon.core.roles import Role
from tests.fake_planner import FakePlanner, install
from tests.factories import make_org, signed_in
from tests.planning_world import URL, World, code, make_world, propose


async def _one_van_proposal(
    app: FastAPI, client: httpx.AsyncClient, db: AsyncSession, clock: FakeClock
) -> tuple[World, FakePlanner, dict[str, Any]]:
    world = await make_world(db, clock, vans=1, orders=2)
    planner = install(app)
    proposal = (await propose(client, world)).json()
    return world, planner, proposal


def _reorder_url(proposal: dict[str, Any]) -> str:
    return f"/api/planning/proposals/{proposal['id']}/reorder"


def _body(proposal: dict[str, Any], order: list[int], revision: int | None = None) -> dict[str, Any]:
    route = proposal["routes"][0]
    return {
        "revision": proposal["revision"] if revision is None else revision,
        "vehicleId": route["vehicleId"],
        "orderStopIds": [route["stops"][i]["orderStopId"] for i in order],
    }


async def test_reorder_follows_the_new_sequence_and_bumps_the_revision(
    app: FastAPI, client: httpx.AsyncClient, db: AsyncSession, clock: FakeClock
) -> None:
    # Arrange
    world, planner, proposal = await _one_van_proposal(app, client, db, clock)
    stops = proposal["routes"][0]["stops"]
    wanted = [0, 2, 3, 1]

    # Act
    response = await client.post(_reorder_url(proposal), json=_body(proposal, wanted), headers=world.headers)

    # Assert
    assert response.status_code == 200
    body = response.json()
    route = body["routes"][0]
    assert (body["revision"], route["manual"]) == (2, True)
    assert [s["orderStopId"] for s in route["stops"]] == [stops[i]["orderStopId"] for i in wanted]
    assert [s["load"]["weightKg"] for s in route["stops"]] == [100, 200, 100, 0]
    assert route["distanceMeters"] == 4007
    sent = planner.last("/reorder")
    van = world.van_ids[0]
    assert sent["stopIds"] == [f"{van}:{stops[i]['orderId']}:{stops[i]['kind']}" for i in wanted]
    assert sent["proposal"]["routes"][0]["stops"][0]["id"] == f"{van}:{stops[0]['orderId']}:pickup"
    assert (await client.get(URL, headers=world.headers)).json() == body


async def test_reorder_with_a_stale_revision_is_409(
    app: FastAPI, client: httpx.AsyncClient, db: AsyncSession, clock: FakeClock
) -> None:
    # Arrange
    world, planner, proposal = await _one_van_proposal(app, client, db, clock)

    # Act
    response = await client.post(
        _reorder_url(proposal), json=_body(proposal, [0, 2, 3, 1], revision=5), headers=world.headers
    )

    # Assert
    assert code(response) == (409, "stale_revision")
    assert planner.paths() == ["/plan"]


async def test_reorder_after_an_order_changed_is_409_proposal_stale(
    app: FastAPI, client: httpx.AsyncClient, db: AsyncSession, clock: FakeClock
) -> None:
    # Arrange
    world, planner, proposal = await _one_van_proposal(app, client, db, clock)
    order = world.orders[0][0]
    patched = await client.patch(
        f"/api/orders/{order.id}", json={"revision": 1, "note": "Bellen bij aankomst."}, headers=world.headers
    )

    # Act
    response = await client.post(_reorder_url(proposal), json=_body(proposal, [0, 2, 3, 1]), headers=world.headers)

    # Assert
    assert patched.status_code == 200
    assert code(response) == (409, "PROPOSAL_STALE")
    assert planner.paths() == ["/plan"]


async def test_a_rejected_reorder_leaves_the_stored_proposal_unchanged(
    app: FastAPI, client: httpx.AsyncClient, db: AsyncSession, clock: FakeClock
) -> None:
    # Arrange
    world, planner, proposal = await _one_van_proposal(app, client, db, clock)
    planner.answers["/reorder"] = (422, {"error": "Afleveren vóór ophalen kan niet.", "code": "PLANNING_FAILED"})

    # Act
    response = await client.post(_reorder_url(proposal), json=_body(proposal, [0, 2, 3, 1]), headers=world.headers)

    # Assert
    assert code(response) == (422, "PLANNER_REJECTED")
    assert response.json()["detail"]["message"] == "Afleveren vóór ophalen kan niet."
    assert (await client.get(URL, headers=world.headers)).json() == proposal


@pytest.mark.parametrize("problem", ["unknown", "missing", "duplicate"])
async def test_reorder_with_stops_that_do_not_match_the_van_is_422(
    problem: str, app: FastAPI, client: httpx.AsyncClient, db: AsyncSession, clock: FakeClock
) -> None:
    # Arrange
    world, planner, proposal = await _one_van_proposal(app, client, db, clock)
    body = _body(proposal, [0, 1, 2, 3])
    if problem == "unknown":
        body["orderStopIds"][3] = "00000000-0000-0000-0000-000000000000"
    elif problem == "missing":
        body["orderStopIds"].pop()
    else:
        body["orderStopIds"][3] = body["orderStopIds"][2]

    # Act
    response = await client.post(_reorder_url(proposal), json=body, headers=world.headers)

    # Assert
    assert code(response) == (422, "REORDER_INVALID")
    assert planner.paths() == ["/plan"]


async def test_another_organisation_cannot_see_or_reorder_the_proposal(
    app: FastAPI, client: httpx.AsyncClient, db: AsyncSession, clock: FakeClock
) -> None:
    # Arrange
    _, planner, proposal = await _one_van_proposal(app, client, db, clock)
    other = await make_org(db, clock, "Transport B")
    _, headers = await signed_in(db, clock, Role.ORG_ADMIN, other)

    # Act
    fetched = await client.get(URL, headers=headers)
    reordered = await client.post(_reorder_url(proposal), json=_body(proposal, [0, 2, 3, 1]), headers=headers)

    # Assert
    assert code(fetched) == code(reordered) == (404, "not_found")
    assert planner.paths() == ["/plan"]


@pytest.mark.parametrize("role", [Role.DRIVER, Role.PLATFORM_ADMIN])
async def test_drivers_and_platform_admins_cannot_plan(
    role: Role, app: FastAPI, client: httpx.AsyncClient, db: AsyncSession, clock: FakeClock
) -> None:
    # Arrange
    world = await make_world(db, clock, vans=1, orders=1)
    _, headers = await signed_in(db, clock, role, None if role == Role.PLATFORM_ADMIN else world.org)
    planner = install(app)

    # Act
    created = await client.post(URL, json={"vehicleIds": world.van_ids}, headers=headers)
    fetched = await client.get(URL, headers=headers)

    # Assert
    assert created.status_code == fetched.status_code == 403
    assert planner.calls == []
