"""Planning: chauffeur per route, voorstel vrijgeven, intrekken en de ritten van een dag."""

import uuid
from typing import Any

import httpx
from fastapi import FastAPI
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from qweon.core.clock import FakeClock
from qweon.core.roles import Role
from qweon.features.orders.models import Order
from qweon.features.planning.models import Trip, TripStop
from tests.factories import make_driver, make_order, make_org, signed_in
from tests.fake_planner import install
from tests.planning_world import DAY, URL, World, add_trip, code, count_rows, make_world, propose

TRIPS = f"/api/planning/{DAY.isoformat()}/trips"


async def _proposal(
    app: FastAPI, client: httpx.AsyncClient, db: AsyncSession, clock: FakeClock, **kwargs: Any
) -> tuple[World, dict[str, Any]]:
    world = await make_world(db, clock, **kwargs)
    install(app)
    response = await propose(client, world)
    assert response.status_code == 201
    return world, response.json()


async def _act(
    client: httpx.AsyncClient, world: World, proposal: dict[str, Any], action: str, revision: int | None = None
) -> httpx.Response:
    return await client.post(
        f"/api/planning/proposals/{proposal['id']}/{action}",
        json={"revision": proposal["revision"] if revision is None else revision},
        headers=world.headers,
    )


async def _assign(
    client: httpx.AsyncClient, world: World, proposal: dict[str, Any], vehicle_id: Any, driver_id: Any
) -> httpx.Response:
    return await client.patch(
        f"/api/planning/proposals/{proposal['id']}/routes/{vehicle_id}",
        json={"revision": proposal["revision"], "driverId": None if driver_id is None else str(driver_id)},
        headers=world.headers,
    )


async def _orders(db: AsyncSession, world: World) -> list[tuple[str, int]]:
    ids = [order.id for order, _ in world.orders]
    statement = select(Order).where(Order.id.in_(ids)).order_by(Order.external_id)
    statement = statement.execution_options(populate_existing=True)
    return [(order.status, order.revision) for order in (await db.execute(statement)).scalars()]


async def test_release_creates_trips_with_a_stable_copy_of_the_stops(
    app: FastAPI, client: httpx.AsyncClient, db: AsyncSession, clock: FakeClock
) -> None:
    # Arrange
    world, proposal = await _proposal(app, client, db, clock, vans=1, orders=2)
    planned = proposal["routes"][0]
    before = await _orders(db, world)

    # Act
    response = await _act(client, world, proposal, "release")

    # Assert
    assert response.status_code == 200
    body = response.json()
    route = body["routes"][0]
    assert (body["status"], body["revision"], body["releasedAt"] is not None) == ("released", 2, True)
    trip = (await db.execute(select(Trip))).scalar_one()
    assert str(trip.id) == route["tripId"]
    assert (trip.status, trip.revision, str(trip.driver_id), str(trip.vehicle_id), trip.geometry) == (
        "released", 1, planned["driverId"], planned["vehicleId"], planned["geometry"])
    assert (trip.distance_meters, trip.duration_seconds) == (planned["distanceMeters"], planned["durationSeconds"])
    assert trip.released_at == clock.now()
    stops = (await db.execute(select(TripStop).order_by(TripStop.sequence))).scalars().all()
    assert [s.sequence for s in stops] == [1, 2, 3, 4]
    assert [
        (str(s.order_stop_id), s.kind, s.reference, s.name, s.address, s.lat, s.lng, s.load, s.status)
        for s in stops
    ] == [
        (p["orderStopId"], p["kind"], p["reference"], p["name"], p["address"],
         p["coordinates"]["lat"], p["coordinates"]["lng"], p["remaining"], "pending")
        for p in planned["stops"]
    ]
    assert all(s.demand == {"weightKg": 100} for s in stops)
    assert await _orders(db, world) == [("planned", rev + 1) for _, rev in before]
    assert (await client.get(URL, headers=world.headers)).json() == body
    trips = [(t["id"], t["vehicleName"], t["driverName"], t["status"], t["stopCount"], t["completedCount"],
              t["completedStopIds"])
             for t in (await client.get(TRIPS, headers=world.headers)).json()]
    assert trips == [(route["tripId"], "Bus 1", "Piet", "released", 4, 0, [])]


async def test_trip_progress_names_the_completed_stops_in_route_order(
    app: FastAPI, client: httpx.AsyncClient, db: AsyncSession, clock: FakeClock
) -> None:
    # Arrange
    world, proposal = await _proposal(app, client, db, clock, vans=1, orders=2)
    assert (await _act(client, world, proposal, "release")).status_code == 200
    planned = proposal["routes"][0]["stops"]
    await db.execute(
        update(TripStop).where(TripStop.sequence.in_([2, 1])).values(status="completed")
    )
    await db.commit()

    # Act
    trips = (await client.get(TRIPS, headers=world.headers)).json()

    # Assert
    assert [(t["completedCount"], t["completedStopIds"]) for t in trips] == [
        (2, [planned[0]["orderStopId"], planned[1]["orderStopId"]])
    ]


async def test_a_second_release_is_refused_without_duplicate_trips(
    app: FastAPI, client: httpx.AsyncClient, db: AsyncSession, clock: FakeClock
) -> None:
    # Arrange
    world, proposal = await _proposal(app, client, db, clock, vans=1, orders=2)
    assert (await _act(client, world, proposal, "release")).status_code == 200

    # Act
    again = await _act(client, world, proposal, "release")
    current = await _act(client, world, proposal, "release", revision=2)

    # Assert
    assert again.status_code == 409
    assert code(current) == (409, "PROPOSAL_RELEASED")
    assert (await count_rows(db, Trip), await count_rows(db, TripStop)) == (1, 4)


async def test_release_after_an_order_changed_is_stale_and_stores_nothing(
    app: FastAPI, client: httpx.AsyncClient, db: AsyncSession, clock: FakeClock
) -> None:
    # Arrange
    world, proposal = await _proposal(app, client, db, clock, vans=1, orders=2)
    order = world.orders[0][0]
    await db.execute(update(Order).where(Order.id == order.id).values(revision=Order.revision + 1))
    await db.commit()
    before = await _orders(db, world)

    # Act
    response = await _act(client, world, proposal, "release")

    # Assert
    assert code(response) == (409, "PROPOSAL_STALE")
    assert response.json()["detail"]["message"] == (
        "De opdrachten of busjes zijn gewijzigd sinds dit voorstel. Bereken opnieuw."
    )
    assert await count_rows(db, Trip) == 0
    assert await _orders(db, world) == before
    stored = (await client.get(URL, headers=world.headers)).json()
    assert (stored["status"], stored["revision"], stored["releasedAt"]) == ("draft", 1, None)


async def test_a_route_needs_a_driver_which_the_planner_can_assign(
    app: FastAPI, client: httpx.AsyncClient, db: AsyncSession, clock: FakeClock
) -> None:
    # Arrange
    world, proposal = await _proposal(app, client, db, clock, vans=2, orders=3)
    kees = await make_driver(db, clock, world.org, "Kees")
    refused = await _act(client, world, proposal, "release")

    # Act
    assigned = await _assign(client, world, proposal, world.vans[1].id, kees.id)
    released = await _act(client, world, assigned.json(), "release")

    # Assert
    assert code(refused) == (422, "ROUTE_WITHOUT_DRIVER")
    assert refused.json()["detail"]["vehicleId"] == str(world.vans[1].id)
    assert assigned.status_code == 200
    body = assigned.json()
    assert (body["revision"], body["routes"][1]["driverName"], body["routes"][1]["tripId"]) == (2, "Kees", None)
    assert released.status_code == 200
    trips = (await client.get(TRIPS, headers=world.headers)).json()
    listed = [(t["vehicleName"], t["driverName"], t["stopCount"]) for t in trips]
    assert listed == [("Bus 1", "Piet", 4), ("Bus 2", "Kees", 2)]


async def test_a_driver_moves_without_duplicate_assignment_and_rejects_invalid_choices(
    app: FastAPI, client: httpx.AsyncClient, db: AsyncSession, clock: FakeClock
) -> None:
    # Arrange
    world, proposal = await _proposal(app, client, db, clock, vans=2, orders=3)
    piet = world.vans[0].default_driver_id
    retired = await make_driver(db, clock, world.org, "Oud")
    retired.active = False
    await db.commit()

    # Act
    twice = await _assign(client, world, proposal, world.vans[1].id, piet)
    assert twice.status_code == 200
    proposal = twice.json()
    inactive = await _assign(client, world, proposal, world.vans[1].id, retired.id)
    unknown = await _assign(client, world, proposal, world.vans[1].id, uuid.uuid4())
    no_route = await _assign(client, world, proposal, uuid.uuid4(), None)

    # Assert
    assert proposal['routes'][0]['driverId'] is None
    assert proposal['routes'][1]['driverId'] == str(piet)
    assert code(inactive) == (422, "DRIVER_INACTIVE")
    assert unknown.status_code == no_route.status_code == 404
    assert (await client.get(URL, headers=world.headers)).json()["revision"] == 2


async def test_busy_drivers_and_vans_are_refused(
    app: FastAPI, client: httpx.AsyncClient, db: AsyncSession, clock: FakeClock
) -> None:
    # Arrange: voorstel A met Bus 1 vrijgegeven, daarna voorstel B met Bus 2.
    world = await make_world(db, clock, vans=2, orders=2)
    install(app)
    first = (await propose(client, world, vehicleIds=[world.van_ids[0]])).json()
    assert (await _act(client, world, first, "release")).status_code == 200
    await make_order(db, clock, world.org, "SO-101", DAY)
    second = (await propose(client, world, vehicleIds=[world.van_ids[1]])).json()
    kees = await make_driver(db, clock, world.org, "Kees")
    jan = await make_driver(db, clock, world.org, "Jan")

    # Act
    busy_driver = await _assign(client, world, second, world.vans[1].id, world.vans[0].default_driver_id)
    second = (await _assign(client, world, second, world.vans[1].id, kees.id)).json()
    other = await add_trip(db, clock, world.org, first["id"], world.vans[1].id, jan.id)
    busy_van = await _act(client, world, second, "release")
    other.vehicle_id, other.driver_id = world.vans[0].id, kees.id
    await db.commit()
    busy_kees = await _act(client, world, second, "release")

    # Assert
    assert code(busy_driver) == (409, "DRIVER_BUSY")
    assert code(busy_van) == (409, "VEHICLE_BUSY")
    assert code(busy_kees) == (409, "DRIVER_BUSY")
    assert await count_rows(db, Trip) == 2


async def test_withdraw_returns_orders_and_proposal_and_allows_a_new_release(
    app: FastAPI, client: httpx.AsyncClient, db: AsyncSession, clock: FakeClock
) -> None:
    # Arrange
    world, proposal = await _proposal(app, client, db, clock, vans=1, orders=2)
    not_released = await _act(client, world, proposal, "withdraw")
    released = (await _act(client, world, proposal, "release")).json()
    before = await _orders(db, world)

    # Act
    response = await _act(client, world, released, "withdraw")

    # Assert
    assert code(not_released) == (409, "PROPOSAL_NOT_RELEASED")
    assert response.status_code == 200
    body = response.json()
    assert (body["status"], body["revision"], body["releasedAt"]) == ("draft", 3, None)
    assert body["routes"][0]["tripId"] is None
    assert (await count_rows(db, Trip), await count_rows(db, TripStop)) == (0, 0)
    assert await _orders(db, world) == [("ready", rev + 1) for _, rev in before]
    assert (await client.get(TRIPS, headers=world.headers)).json() == []
    assert (await _act(client, world, body, "release")).status_code == 200


async def test_withdraw_after_a_trip_started_is_refused(
    app: FastAPI, client: httpx.AsyncClient, db: AsyncSession, clock: FakeClock
) -> None:
    # Arrange
    world, proposal = await _proposal(app, client, db, clock, vans=1, orders=2)
    released = (await _act(client, world, proposal, "release")).json()
    await db.execute(update(Trip).values(status="in_progress"))
    await db.commit()
    before = await _orders(db, world)

    # Act
    started = await _act(client, world, released, "withdraw")
    await db.execute(update(Trip).values(status="released"))
    await db.execute(update(TripStop).where(TripStop.sequence == 1).values(status="completed"))
    await db.commit()
    first_stop_done = await _act(client, world, released, "withdraw")

    # Assert
    assert code(started) == (409, "TRIP_STARTED")
    assert started.json()["detail"]["message"] == "Bus 1 is al onderweg; intrekken kan niet meer."
    assert code(first_stop_done) == (409, "TRIP_STARTED")
    assert (await count_rows(db, Trip), await count_rows(db, TripStop)) == (1, 4)
    assert await _orders(db, world) == before
    stored = (await client.get(URL, headers=world.headers)).json()
    assert (stored["status"], stored["revision"]) == ("released", 2)


async def test_other_organisations_get_404_and_drivers_403(
    app: FastAPI, client: httpx.AsyncClient, db: AsyncSession, clock: FakeClock
) -> None:
    # Arrange
    world, proposal = await _proposal(app, client, db, clock, vans=1, orders=2)
    other = await make_org(db, clock, "Transport B")
    _, outsider = await signed_in(db, clock, Role.PLANNER, other)
    _, driver = await signed_in(db, clock, Role.DRIVER, world.org)
    base = f"/api/planning/proposals/{proposal['id']}"
    patch = {"revision": 1, "driverId": None}

    # Act
    foreign = [
        await client.patch(f"{base}/routes/{world.van_ids[0]}", json=patch, headers=outsider),
        await client.post(f"{base}/release", json={"revision": 1}, headers=outsider),
        await client.post(f"{base}/withdraw", json={"revision": 1}, headers=outsider),
    ]
    denied = [
        await client.patch(f"{base}/routes/{world.van_ids[0]}", json=patch, headers=driver),
        await client.post(f"{base}/release", json={"revision": 1}, headers=driver),
        await client.post(f"{base}/withdraw", json={"revision": 1}, headers=driver),
        await client.get(TRIPS, headers=driver),
    ]
    assert (await _act(client, world, proposal, "release")).status_code == 200
    outsider_trips = await client.get(TRIPS, headers=outsider)

    # Assert
    assert [r.status_code for r in foreign] == [404, 404, 404]
    assert [r.status_code for r in denied] == [403, 403, 403, 403]
    assert (outsider_trips.status_code, outsider_trips.json()) == (200, [])
    assert await count_rows(db, Trip) == 1


async def test_drivers_swap_atomically_in_draft_and_unstarted_released_rounds(app, client, db, clock):
    world, proposal = await _proposal(app, client, db, clock, vans=2, orders=3)
    kees = await make_driver(db, clock, world.org, 'Kees')
    proposal = (await _assign(client, world, proposal, world.vans[1].id, kees.id)).json()
    piet = proposal['routes'][0]['driverId']
    swapped = await _assign(client, world, proposal, world.vans[0].id, kees.id)
    assert swapped.status_code == 200
    proposal = swapped.json()
    assert [r['driverId'] for r in proposal['routes']] == [str(kees.id), piet]
    released = (await _act(client, world, proposal, 'release')).json()
    response = await _assign(client, world, released, world.vans[0].id, piet)
    assert response.status_code == 200
    assert response.json()['status'] == 'released'
    trips = (await client.get(TRIPS, headers=world.headers)).json()
    assert [t['driverName'] for t in trips] == ['Piet', 'Kees']
    assert all(t['revision'] == 2 for t in trips)
    # Completion locks the trip too: a started round cannot be transferred.
    trip = (await db.execute(select(Trip).where(Trip.vehicle_id == world.vans[0].id))).scalar_one()
    trip.status = 'in_progress'
    await db.commit()
    refused = await _assign(client, world, response.json(), world.vans[0].id, kees.id)
    assert code(refused) == (409, 'TRIP_STARTED')
    stored = (await client.get(URL, headers=world.headers)).json()
    assert stored['revision'] == response.json()['revision']
    assert [r['driverId'] for r in stored['routes']] == [piet, str(kees.id)]
