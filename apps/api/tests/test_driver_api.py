"""Chauffeursapp (taak 8): inloggen, rit van vandaag, starten, stops afvinken en terugdraaien."""

from datetime import timedelta

import httpx
import pytest
from sqlalchemy.ext.asyncio import AsyncSession

from qweon.core.clock import FakeClock
from qweon.core.roles import Role
from qweon.features.orders.models import Order
from tests.driver_world import (
    TODAY,
    code,
    complete,
    driver_headers,
    driver_login,
    make_app_driver,
    make_driver_world,
    make_trip,
)
from tests.factories import bearer, login, make_org, make_session, make_user, signed_in

TODAY_URL = "/api/driver/trips/today"


# --- inloggen -------------------------------------------------------------------------------


async def test_login_returns_a_bearer_token_that_works_on_me(
    client: httpx.AsyncClient, db: AsyncSession, clock: FakeClock
) -> None:
    # Arrange
    world = await make_driver_world(db, clock)

    # Act
    response = await driver_login(client, "piet@a.nl")
    body = response.json()
    me = await client.get("/api/driver/me", headers=bearer(body["token"]))

    # Assert
    assert response.status_code == 200
    assert "set-cookie" not in response.headers
    assert body["driver"] == {"id": str(world.driver.id), "name": "Piet"}
    assert body["organisation"] == {"id": str(world.org.id), "name": world.org.name}
    assert body["expiresAt"].startswith("2026-10-24")
    assert me.status_code == 200
    assert me.json() == {
        "driver": {
            "id": str(world.driver.id),
            "name": "Piet",
            "email": "piet@a.nl",
            "phone": "+31612345678",
        },
        "organisation": {"id": str(world.org.id), "name": world.org.name},
    }


async def test_wrong_password_gives_401(
    client: httpx.AsyncClient, db: AsyncSession, clock: FakeClock
) -> None:
    # Arrange
    await make_driver_world(db, clock)

    # Act
    response = await driver_login(client, "piet@a.nl", "fout-wachtwoord-123")

    # Assert
    assert code(response) == (401, "invalid_credentials")


@pytest.mark.parametrize("role", [Role.PLANNER, Role.ORG_ADMIN])
async def test_web_roles_get_the_generic_401_on_driver_login(
    role: Role, client: httpx.AsyncClient, db: AsyncSession, clock: FakeClock
) -> None:
    # Arrange
    org = await make_org(db, clock)
    await make_user(db, clock, email="web@a.nl", role=role, organisation=org)

    # Act
    response = await driver_login(client, "web@a.nl")

    # Assert
    assert code(response) == (401, "invalid_credentials")


@pytest.mark.parametrize(("app_access", "active"), [(False, True), (True, False)])
async def test_driver_without_app_access_or_inactive_gets_401(
    app_access: bool, active: bool, client: httpx.AsyncClient, db: AsyncSession, clock: FakeClock
) -> None:
    # Arrange
    org = await make_org(db, clock)
    await make_app_driver(db, clock, org, "piet@a.nl", app_access=app_access, active=active)

    # Act
    response = await driver_login(client, "piet@a.nl")

    # Assert
    assert code(response) == (401, "invalid_credentials")


async def test_driver_on_web_login_is_still_sent_to_the_app(
    client: httpx.AsyncClient, db: AsyncSession, clock: FakeClock
) -> None:
    # Arrange
    await make_driver_world(db, clock)

    # Act
    response = await login(client, "piet@a.nl")

    # Assert
    assert code(response) == (403, "driver_uses_app")


async def test_throttle_is_shared_with_the_web_login(
    client: httpx.AsyncClient, db: AsyncSession, clock: FakeClock
) -> None:
    # Arrange
    await make_driver_world(db, clock)
    for _ in range(5):
        await login(client, "piet@a.nl", "fout-wachtwoord-123")

    # Act
    blocked = await driver_login(client, "piet@a.nl")
    clock.advance(timedelta(minutes=16))
    after_window = await driver_login(client, "piet@a.nl")

    # Assert
    assert code(blocked) == (429, "throttled")
    assert blocked.headers["retry-after"] == "900"
    assert after_window.status_code == 200


async def test_logout_revokes_the_token(
    client: httpx.AsyncClient, db: AsyncSession, clock: FakeClock
) -> None:
    # Arrange
    await make_driver_world(db, clock)
    headers = await driver_headers(client, "piet@a.nl")

    # Act
    logout = await client.post("/api/driver/logout", headers=headers)
    me = await client.get("/api/driver/me", headers=headers)

    # Assert
    assert logout.status_code == 204
    assert me.status_code == 401


async def test_web_sessions_cannot_read_the_driver_trip(
    client: httpx.AsyncClient, db: AsyncSession, clock: FakeClock
) -> None:
    # Arrange
    world = await make_driver_world(db, clock)
    _, planner_headers = await signed_in(db, clock, Role.PLANNER, world.org)
    driver_web_token = await make_session(db, clock, world.user, kind="web")
    await make_user(db, clock, email="planner2@a.nl", role=Role.PLANNER, organisation=world.org)
    await login(client, "planner2@a.nl")  # zet de webcookie op de client

    # Act
    by_planner_token = await client.get(TODAY_URL, headers=planner_headers)
    by_driver_web_session = await client.get(TODAY_URL, headers=bearer(driver_web_token))
    by_cookie = await client.get(TODAY_URL)

    # Assert
    assert by_planner_token.status_code == 403
    assert by_driver_web_session.status_code == 401
    assert by_cookie.status_code == 403


# --- rit van vandaag ------------------------------------------------------------------------


async def test_today_returns_own_trip_with_stops_in_sequence(
    client: httpx.AsyncClient, db: AsyncSession, clock: FakeClock
) -> None:
    # Arrange
    world = await make_driver_world(db, clock)
    trip, stops = await make_trip(db, clock, world)
    headers = await driver_headers(client, "piet@a.nl")

    # Act
    response = await client.get(TODAY_URL, headers=headers)
    body = response.json()["trip"]

    # Assert
    assert response.status_code == 200
    assert body["id"] == str(trip.id)
    assert body["date"] == TODAY.isoformat()
    assert (body["status"], body["revision"]) == ("released", 1)
    assert body["vehicle"] == {
        "id": str(world.vehicle.id),
        "name": world.vehicle.name,
        "plate": world.vehicle.plate,
        "color": world.vehicle.color,
    }
    assert (body["distanceMeters"], body["durationSeconds"]) == (12_000, 1_800)
    assert body["geometry"]["type"] == "LineString"
    assert [stop["id"] for stop in body["stops"]] == [str(stop.id) for stop in stops]
    assert [stop["sequence"] for stop in body["stops"]] == [0, 1, 2, 3]
    first = body["stops"][0]
    assert first["kind"] == "pickup"
    assert first["coordinates"] == {"lat": stops[0].lat, "lng": stops[0].lng}
    assert (first["status"], first["completedAt"]) == ("pending", None)
    assert first["note"] is None
    assert set(first) == {
        "id", "sequence", "kind", "reference", "name", "address", "note", "packages", "goods",
        "coordinates", "demand", "load", "status", "completedAt",
    }


async def test_today_shows_the_order_note_as_instruction_on_both_stops(
    client: httpx.AsyncClient, db: AsyncSession, clock: FakeClock
) -> None:
    # Arrange
    world = await make_driver_world(db, clock)
    _, stops = await make_trip(db, clock, world, orders=1)
    order = await db.get(Order, stops[0].order_id)
    assert order is not None
    order.note = "Code van de poort is 1684"
    await db.commit()
    headers = await driver_headers(client, "piet@a.nl")

    # Act
    response = await client.get(TODAY_URL, headers=headers)

    # Assert
    notes = [stop["note"] for stop in response.json()["trip"]["stops"]]
    assert notes == ["Code van de poort is 1684", "Code van de poort is 1684"]


async def test_today_shows_packages_and_goods_on_both_stops(
    client: httpx.AsyncClient, db: AsyncSession, clock: FakeClock
) -> None:
    # Arrange
    world = await make_driver_world(db, clock)
    _, stops = await make_trip(db, clock, world, orders=2)
    order = await db.get(Order, stops[0].order_id)
    assert order is not None
    order.packages = 4
    order.goods = "Koffiebonen"
    await db.commit()
    headers = await driver_headers(client, "piet@a.nl")

    # Act
    response = await client.get(TODAY_URL, headers=headers)

    # Assert: eerste opdracht 4 pakketjes koffiebonen (ophalen en afleveren), tweede onbekend.
    shown = [(s["packages"], s["goods"]) for s in response.json()["trip"]["stops"]]
    assert shown == [(4, "Koffiebonen"), (None, None), (4, "Koffiebonen"), (None, None)]


async def test_today_never_shows_another_drivers_trip(
    client: httpx.AsyncClient, db: AsyncSession, clock: FakeClock
) -> None:
    # Arrange
    piet = await make_driver_world(db, clock)
    await make_driver_world(db, clock, org=piet.org, email="kees@a.nl", name="Kees")
    await make_trip(db, clock, piet)
    kees_headers = await driver_headers(client, "kees@a.nl")

    # Act
    response = await client.get(TODAY_URL, headers=kees_headers)

    # Assert
    assert response.status_code == 200
    assert response.json() == {"trip": None}


async def test_today_without_trip_or_with_completed_trip_is_null(
    client: httpx.AsyncClient, db: AsyncSession, clock: FakeClock
) -> None:
    # Arrange
    world = await make_driver_world(db, clock)
    await make_trip(db, clock, world, status="completed")
    headers = await driver_headers(client, "piet@a.nl")

    # Act
    response = await client.get(TODAY_URL, headers=headers)

    # Assert
    assert response.json() == {"trip": None}


async def test_today_accepts_a_date_only_within_one_day(
    client: httpx.AsyncClient, db: AsyncSession, clock: FakeClock
) -> None:
    # Arrange
    world = await make_driver_world(db, clock)
    tomorrow = TODAY + timedelta(days=1)
    trip, _ = await make_trip(db, clock, world, day=tomorrow)
    headers = await driver_headers(client, "piet@a.nl")

    # Act
    within = await client.get(TODAY_URL, params={"date": tomorrow.isoformat()}, headers=headers)
    too_far = await client.get(
        TODAY_URL, params={"date": (TODAY + timedelta(days=2)).isoformat()}, headers=headers
    )
    yesterday = await client.get(
        TODAY_URL, params={"date": (TODAY - timedelta(days=1)).isoformat()}, headers=headers
    )
    too_early = await client.get(
        TODAY_URL, params={"date": (TODAY - timedelta(days=2)).isoformat()}, headers=headers
    )
    malformed = await client.get(TODAY_URL, params={"date": "morgen"}, headers=headers)

    # Assert
    assert within.json()["trip"]["id"] == str(trip.id)
    assert yesterday.json() == {"trip": None}
    assert code(too_far) == (422, "DATE_OUT_OF_RANGE")
    assert code(too_early) == (422, "DATE_OUT_OF_RANGE")
    assert malformed.status_code == 422


async def test_today_uses_the_amsterdam_date_around_midnight_utc(
    client: httpx.AsyncClient, db: AsyncSession, clock: FakeClock
) -> None:
    # Arrange
    world = await make_driver_world(db, clock)
    await make_trip(db, clock, world, day=TODAY)
    tomorrow_trip, _ = await make_trip(db, clock, world, day=TODAY + timedelta(days=1))
    headers = await driver_headers(client, "piet@a.nl")
    clock.advance(timedelta(hours=14, minutes=30))  # 22:30 UTC = 00:30 in Amsterdam (CEST)

    # Act
    response = await client.get(TODAY_URL, headers=headers)

    # Assert
    assert response.json()["trip"]["id"] == str(tomorrow_trip.id)


async def test_today_picks_the_earliest_released_trip(
    client: httpx.AsyncClient, db: AsyncSession, clock: FakeClock
) -> None:
    # Arrange
    world = await make_driver_world(db, clock)
    await make_trip(db, clock, world, released_at=clock.now())
    earlier, _ = await make_trip(db, clock, world, released_at=clock.now() - timedelta(hours=1))
    headers = await driver_headers(client, "piet@a.nl")

    # Act
    response = await client.get(TODAY_URL, headers=headers)

    # Assert
    assert response.json()["trip"]["id"] == str(earlier.id)


# --- rit starten ----------------------------------------------------------------------------


async def test_start_moves_released_to_in_progress_and_is_idempotent(
    client: httpx.AsyncClient, db: AsyncSession, clock: FakeClock
) -> None:
    # Arrange
    world = await make_driver_world(db, clock)
    trip, _ = await make_trip(db, clock, world)
    headers = await driver_headers(client, "piet@a.nl")
    url = f"/api/driver/trips/{trip.id}/start"

    # Act
    first = await client.post(url, json={"revision": 1}, headers=headers)
    again = await client.post(url, json={"revision": 1}, headers=headers)

    # Assert
    assert first.status_code == 200
    assert (first.json()["trip"]["status"], first.json()["trip"]["revision"]) == (
        "in_progress",
        2,
    )
    assert again.status_code == 200
    assert again.json() == first.json()


async def test_start_rejects_a_stale_revision(
    client: httpx.AsyncClient, db: AsyncSession, clock: FakeClock
) -> None:
    # Arrange
    world = await make_driver_world(db, clock)
    trip, _ = await make_trip(db, clock, world)
    headers = await driver_headers(client, "piet@a.nl")

    # Act
    response = await client.post(
        f"/api/driver/trips/{trip.id}/start", json={"revision": 7}, headers=headers
    )

    # Assert
    assert code(response) == (409, "stale_revision")


async def test_start_on_a_completed_trip_gives_409(
    client: httpx.AsyncClient, db: AsyncSession, clock: FakeClock
) -> None:
    # Arrange
    world = await make_driver_world(db, clock)
    trip, _ = await make_trip(db, clock, world, status="completed")
    headers = await driver_headers(client, "piet@a.nl")

    # Act
    response = await client.post(
        f"/api/driver/trips/{trip.id}/start", json={"revision": 1}, headers=headers
    )

    # Assert
    assert code(response) == (409, "TRIP_COMPLETED")


async def test_start_on_another_drivers_trip_gives_404(
    client: httpx.AsyncClient, db: AsyncSession, clock: FakeClock
) -> None:
    # Arrange
    piet = await make_driver_world(db, clock)
    await make_driver_world(db, clock, org=piet.org, email="kees@a.nl", name="Kees")
    trip, _ = await make_trip(db, clock, piet)
    kees_headers = await driver_headers(client, "kees@a.nl")

    # Act
    response = await client.post(
        f"/api/driver/trips/{trip.id}/start", json={"revision": 1}, headers=kees_headers
    )

    # Assert
    assert code(response) == (404, "not_found")


# --- stops afvinken -------------------------------------------------------------------------


async def test_complete_is_idempotent_and_moves_trip_to_in_progress(
    client: httpx.AsyncClient, db: AsyncSession, clock: FakeClock
) -> None:
    # Arrange
    world = await make_driver_world(db, clock)
    _, stops = await make_trip(db, clock, world)
    headers = await driver_headers(client, "piet@a.nl")

    # Act
    first = await complete(client, headers, stops[0])
    clock.advance(timedelta(minutes=1))
    again = await complete(client, headers, stops[0])

    # Assert
    assert first.status_code == 200
    trip = first.json()["trip"]
    assert (trip["status"], trip["revision"]) == ("in_progress", 2)
    assert trip["stops"][0]["status"] == "completed"
    assert trip["stops"][0]["completedAt"].startswith("2026-09-24T08:00:00")
    assert again.status_code == 200
    assert again.json() == first.json()


async def test_delivery_before_its_pickup_gives_409(
    client: httpx.AsyncClient, db: AsyncSession, clock: FakeClock
) -> None:
    # Arrange
    world = await make_driver_world(db, clock)
    _, stops = await make_trip(db, clock, world)
    headers = await driver_headers(client, "piet@a.nl")
    delivery = stops[2]  # losstop van de eerste opdracht

    # Act
    response = await complete(client, headers, delivery)

    # Assert
    assert code(response) == (409, "PICKUP_FIRST")
    assert response.json()["detail"]["message"] == f"Haal eerst {delivery.reference} op."


async def test_completing_all_stops_completes_the_trip(
    client: httpx.AsyncClient, db: AsyncSession, clock: FakeClock
) -> None:
    # Arrange
    world = await make_driver_world(db, clock)
    trip, stops = await make_trip(db, clock, world)
    headers = await driver_headers(client, "piet@a.nl")

    # Act
    responses = [await complete(client, headers, stop) for stop in stops]
    today = await client.get(TODAY_URL, headers=headers)

    # Assert
    assert [response.status_code for response in responses] == [200] * len(stops)
    last = responses[-1].json()["trip"]
    assert (last["id"], last["status"], last["revision"]) == (str(trip.id), "completed", 5)
    assert all(stop["status"] == "completed" for stop in last["stops"])
    assert today.json() == {"trip": None}


async def test_client_completed_at_is_used_only_within_bounds(
    client: httpx.AsyncClient, db: AsyncSession, clock: FakeClock
) -> None:
    # Arrange
    world = await make_driver_world(db, clock)
    _, stops = await make_trip(db, clock, world, released_at=clock.now() - timedelta(hours=2))
    headers = await driver_headers(client, "piet@a.nl")

    # Act
    offline = await complete(client, headers, stops[0], completedAt="2026-09-24T07:15:00Z")
    future = await complete(client, headers, stops[1], completedAt="2026-09-24T09:00:00Z")
    before_release = await complete(client, headers, stops[2], completedAt="2026-09-24T05:00:00Z")
    naive = await complete(client, headers, stops[3], completedAt="2026-09-24T07:30:00")

    # Assert
    done = before_release.json()["trip"]["stops"]
    assert done[0]["completedAt"].startswith("2026-09-24T07:15:00")
    assert done[1]["completedAt"].startswith("2026-09-24T08:00:00")
    assert done[2]["completedAt"].startswith("2026-09-24T08:00:00")
    assert future.status_code == offline.status_code == 200
    assert naive.status_code == 422


async def test_complete_on_another_drivers_stop_gives_404(
    client: httpx.AsyncClient, db: AsyncSession, clock: FakeClock
) -> None:
    # Arrange
    piet = await make_driver_world(db, clock)
    await make_driver_world(db, clock, org=piet.org, email="kees@a.nl", name="Kees")
    _, stops = await make_trip(db, clock, piet)
    kees_headers = await driver_headers(client, "kees@a.nl")

    # Act
    response = await complete(client, kees_headers, stops[0])

    # Assert
    assert code(response) == (404, "not_found")


async def test_complete_needs_an_idempotency_key(
    client: httpx.AsyncClient, db: AsyncSession, clock: FakeClock
) -> None:
    # Arrange
    world = await make_driver_world(db, clock)
    _, stops = await make_trip(db, clock, world)
    headers = await driver_headers(client, "piet@a.nl")

    # Act
    response = await client.post(
        f"/api/driver/stops/{stops[0].id}/complete", json={}, headers=headers
    )

    # Assert
    assert response.status_code == 422


# --- terugdraaien ---------------------------------------------------------------------------


async def test_undo_within_ten_minutes_sets_the_stop_back_to_pending(
    client: httpx.AsyncClient, db: AsyncSession, clock: FakeClock
) -> None:
    # Arrange
    world = await make_driver_world(db, clock)
    _, stops = await make_trip(db, clock, world)
    headers = await driver_headers(client, "piet@a.nl")
    await complete(client, headers, stops[0])
    clock.advance(timedelta(minutes=9))

    # Act
    response = await client.post(
        f"/api/driver/stops/{stops[0].id}/undo", json={"revision": 2}, headers=headers
    )

    # Assert
    assert response.status_code == 200
    trip = response.json()["trip"]
    assert (trip["status"], trip["revision"]) == ("in_progress", 3)
    assert (trip["stops"][0]["status"], trip["stops"][0]["completedAt"]) == ("pending", None)


async def test_undo_after_ten_minutes_gives_409(
    client: httpx.AsyncClient, db: AsyncSession, clock: FakeClock
) -> None:
    # Arrange
    world = await make_driver_world(db, clock)
    _, stops = await make_trip(db, clock, world)
    headers = await driver_headers(client, "piet@a.nl")
    await complete(client, headers, stops[0])
    clock.advance(timedelta(minutes=11))

    # Act
    response = await client.post(
        f"/api/driver/stops/{stops[0].id}/undo", json={"revision": 2}, headers=headers
    )

    # Assert
    assert code(response) == (409, "UNDO_EXPIRED")


async def test_undo_of_a_pickup_whose_delivery_is_done_gives_409(
    client: httpx.AsyncClient, db: AsyncSession, clock: FakeClock
) -> None:
    # Arrange
    world = await make_driver_world(db, clock)
    _, stops = await make_trip(db, clock, world)
    headers = await driver_headers(client, "piet@a.nl")
    await complete(client, headers, stops[0])
    await complete(client, headers, stops[2])  # losstop van dezelfde opdracht

    # Act
    response = await client.post(
        f"/api/driver/stops/{stops[0].id}/undo", json={"revision": 3}, headers=headers
    )

    # Assert
    assert code(response) == (409, "DELIVERY_DONE")


async def test_undo_on_a_completed_trip_gives_409(
    client: httpx.AsyncClient, db: AsyncSession, clock: FakeClock
) -> None:
    # Arrange
    world = await make_driver_world(db, clock)
    _, stops = await make_trip(db, clock, world, orders=1)
    headers = await driver_headers(client, "piet@a.nl")
    await complete(client, headers, stops[0])
    await complete(client, headers, stops[1])

    # Act
    response = await client.post(
        f"/api/driver/stops/{stops[1].id}/undo", json={"revision": 3}, headers=headers
    )

    # Assert
    assert code(response) == (409, "TRIP_COMPLETED")


async def test_driver_who_loses_app_access_is_signed_out(
    client: httpx.AsyncClient, db: AsyncSession, clock: FakeClock
) -> None:
    # Arrange
    world = await make_driver_world(db, clock)
    headers = await driver_headers(client, "piet@a.nl")
    world.driver.app_access = False
    await db.commit()

    # Act
    response = await client.get(TODAY_URL, headers=headers)

    # Assert
    assert response.status_code == 401
