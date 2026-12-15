import httpx
import pytest
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from qweon.core.clock import FakeClock
from qweon.core.roles import Role
from qweon.features.auth.models import Organisation, User
from tests.factories import bearer, make_org, make_session, signed_in

PLACE = {
    "name": "Hoofdvestiging",
    "address": "Industrieweg 1, Utrecht",
    "latitude": 52.1,
    "longitude": 5.1,
}
VAN = {
    "name": "Bus 1",
    "plate": " vx-123-b ",
    "capacityKg": 1200,
    "volumeM3": 12.5,
    "loadMeters": 3.2,
}
PIET = {"name": "Piet Rijder", "email": "Piet@VanDijk.nl", "appAccess": True}


async def _planner(
    db: AsyncSession, clock: FakeClock, name: str = "Transport A"
) -> tuple[Organisation, dict[str, str]]:
    org = await make_org(db, clock, name)
    _, headers = await signed_in(db, clock, Role.PLANNER, org)
    return org, headers


async def _login(client: httpx.AsyncClient, email: str, password: str) -> httpx.Response:
    return await client.post("/api/auth/login", json={"email": email, "password": password})


async def test_planner_builds_the_fleet_and_reads_it_back_in_whole_units(
    client: httpx.AsyncClient, db: AsyncSession, clock: FakeClock
) -> None:
    # Arrange
    _, headers = await _planner(db, clock)

    # Act
    place = (await client.post("/api/fleet/places", json=PLACE, headers=headers)).json()
    driver = (await client.post("/api/fleet/drivers", json=PIET, headers=headers)).json()
    van = await client.post(
        "/api/fleet/vehicles",
        json={**VAN, "depotId": place["id"], "defaultDriverId": driver["id"]},
        headers=headers,
    )
    fleet = (await client.get("/api/fleet", headers=headers)).json()

    # Assert
    assert van.status_code == 201
    assert van.json() | {"id": None} == {
        "id": None,
        "name": "Bus 1",
        "plate": "vx-123-b",
        "color": "petrol",
        "capacityKg": 1200,
        "volumeM3": 12.5,
        "loadMeters": 3.2,
        "depotId": place["id"],
        "returnToDepot": True,
        "defaultDriverId": driver["id"],
        "active": True,
        "revision": 1,
    }
    assert [(p["name"], p["isDefault"]) for p in fleet["places"]] == [("Hoofdvestiging", True)]
    assert [(d["email"], d["appAccess"]) for d in fleet["drivers"]] == [("piet@vandijk.nl", True)]
    assert all(d["initialPassword"] is None for d in fleet["drivers"])


async def test_first_active_place_becomes_default_and_the_default_can_move(
    client: httpx.AsyncClient, db: AsyncSession, clock: FakeClock
) -> None:
    # Arrange
    _, headers = await _planner(db, clock)
    first = (await client.post("/api/fleet/places", json=PLACE, headers=headers)).json()

    # Act
    second = await client.post(
        "/api/fleet/places", json={**PLACE, "name": "Magazijn", "isDefault": True}, headers=headers
    )
    listing = (await client.get("/api/fleet", headers=headers)).json()["places"]

    # Assert
    assert first["isDefault"] is True
    assert second.status_code == 201
    assert [(p["name"], p["isDefault"], p["revision"]) for p in listing] == [
        ("Magazijn", True, 1),
        ("Hoofdvestiging", False, 2),
    ]


async def test_a_place_that_vans_depart_from_cannot_be_deactivated(
    client: httpx.AsyncClient, db: AsyncSession, clock: FakeClock
) -> None:
    # Arrange
    _, headers = await _planner(db, clock)
    place = (await client.post("/api/fleet/places", json=PLACE, headers=headers)).json()
    van = (
        await client.post(
            "/api/fleet/vehicles", json={**VAN, "depotId": place["id"]}, headers=headers
        )
    ).json()
    deactivate = {**PLACE, "active": False, "isDefault": False}

    # Act
    blocked = await client.put(
        f"/api/fleet/places/{place['id']}", json={**deactivate, "revision": 1}, headers=headers
    )
    await client.put(
        f"/api/fleet/vehicles/{van['id']}",
        json={**VAN, "depotId": place["id"], "active": False, "revision": 1},
        headers=headers,
    )
    allowed = await client.put(
        f"/api/fleet/places/{place['id']}", json={**deactivate, "revision": 1}, headers=headers
    )
    inactive_default = await client.post(
        "/api/fleet/places", json={**PLACE, "active": False, "isDefault": True}, headers=headers
    )

    # Assert
    assert blocked.status_code == 409
    assert blocked.json()["detail"]["code"] == "place_in_use"
    assert "1 busje" in blocked.json()["detail"]["message"]
    assert allowed.status_code == 200
    assert (allowed.json()["active"], allowed.json()["isDefault"]) == (False, False)
    assert inactive_default.status_code == 422


async def test_driver_without_app_access_needs_no_email_and_gets_no_login(
    client: httpx.AsyncClient, db: AsyncSession, clock: FakeClock
) -> None:
    # Arrange
    _, headers = await _planner(db, clock)
    users_before = (await db.execute(select(func.count()).select_from(User))).scalar_one()

    # Act
    created = await client.post(
        "/api/fleet/drivers", json={"name": "Kees", "phone": " 06 1234 5678 "}, headers=headers
    )
    without_email = await client.post(
        "/api/fleet/drivers", json={"name": "Kees", "appAccess": True}, headers=headers
    )
    users_after = (await db.execute(select(func.count()).select_from(User))).scalar_one()

    # Assert
    assert created.status_code == 201
    assert created.json() | {"id": None} == {
        "id": None,
        "name": "Kees",
        "email": None,
        "phone": "06 1234 5678",
        "active": True,
        "appAccess": False,
        "revision": 1,
        "initialPassword": None,
    }
    assert without_email.status_code == 422
    assert "e-mailadres" in without_email.text
    assert users_after == users_before


async def test_driver_with_app_access_gets_a_one_time_password_for_the_app_only(
    client: httpx.AsyncClient, db: AsyncSession, clock: FakeClock
) -> None:
    # Arrange
    _, headers = await _planner(db, clock)

    # Act
    created = await client.post("/api/fleet/drivers", json=PIET, headers=headers)
    password = created.json()["initialPassword"]
    web_login = await _login(client, "piet@vandijk.nl", password)

    # Assert
    assert created.status_code == 201
    assert len(password) == 19 and password.count("-") == 3
    assert web_login.status_code == 403
    assert web_login.json()["detail"]["code"] == "driver_uses_app"


async def test_app_access_off_ends_the_login_and_on_again_issues_a_new_password(
    client: httpx.AsyncClient, db: AsyncSession, clock: FakeClock
) -> None:
    # Arrange
    _, headers = await _planner(db, clock)
    driver = (await client.post("/api/fleet/drivers", json=PIET, headers=headers)).json()
    user = (await db.execute(select(User).where(User.email == "piet@vandijk.nl"))).scalar_one()
    session = bearer(await make_session(db, clock, user, kind="driver"))
    url = f"/api/fleet/drivers/{driver['id']}"

    # Act
    off = await client.put(url, json={**PIET, "appAccess": False, "revision": 1}, headers=headers)
    session_after_off = await client.get("/api/auth/me", headers=session)
    login_after_off = await _login(client, "piet@vandijk.nl", driver["initialPassword"])
    on = await client.put(url, json={**PIET, "revision": 2}, headers=headers)
    old_password = await _login(client, "piet@vandijk.nl", driver["initialPassword"])
    new_password = await _login(client, "piet@vandijk.nl", on.json()["initialPassword"])

    # Assert
    assert (off.status_code, off.json()["appAccess"], off.json()["initialPassword"]) == (
        200,
        False,
        None,
    )
    assert session_after_off.status_code == 401
    assert login_after_off.status_code == 401
    assert on.json()["initialPassword"] not in (None, driver["initialPassword"])
    assert old_password.status_code == 401
    assert new_password.json()["detail"]["code"] == "driver_uses_app"


async def test_app_access_off_and_email_removed_in_one_save(
    client: httpx.AsyncClient, db: AsyncSession, clock: FakeClock
) -> None:
    # Arrange
    _, headers = await _planner(db, clock)
    driver = (await client.post("/api/fleet/drivers", json=PIET, headers=headers)).json()

    # Act
    saved = await client.put(
        f"/api/fleet/drivers/{driver['id']}",
        json={"name": "Piet Rijder", "email": "", "appAccess": False, "revision": 1},
        headers=headers,
    )
    login = await _login(client, "piet@vandijk.nl", driver["initialPassword"])

    # Assert
    assert saved.status_code == 200
    assert (saved.json()["email"], saved.json()["appAccess"]) == (None, False)
    assert login.status_code == 401


async def test_new_password_replaces_the_old_one_and_ends_driver_sessions(
    client: httpx.AsyncClient, db: AsyncSession, clock: FakeClock
) -> None:
    # Arrange
    _, headers = await _planner(db, clock)
    created = (await client.post("/api/fleet/drivers", json=PIET, headers=headers)).json()

    # Act
    reset = await client.post(
        f"/api/fleet/drivers/{created['id']}/password", json={"revision": 1}, headers=headers
    )
    old = await _login(client, "piet@vandijk.nl", created["initialPassword"])
    new = await _login(client, "piet@vandijk.nl", reset.json()["initialPassword"])

    # Assert
    assert reset.status_code == 200
    assert reset.json()["revision"] == 2
    assert reset.json()["initialPassword"] != created["initialPassword"]
    assert old.status_code == 401
    assert new.json()["detail"]["code"] == "driver_uses_app"


async def test_new_password_needs_app_access(
    client: httpx.AsyncClient, db: AsyncSession, clock: FakeClock
) -> None:
    # Arrange
    _, headers = await _planner(db, clock)
    driver = (await client.post("/api/fleet/drivers", json={"name": "Kees"}, headers=headers)).json()

    # Act
    reset = await client.post(
        f"/api/fleet/drivers/{driver['id']}/password", json={"revision": 1}, headers=headers
    )

    # Assert
    assert reset.status_code == 409
    assert reset.json()["detail"]["code"] == "no_app_access"


async def test_deactivating_revokes_the_session_and_reactivating_restores_the_login(
    client: httpx.AsyncClient, db: AsyncSession, clock: FakeClock
) -> None:
    # Arrange
    _, headers = await _planner(db, clock)
    driver = (await client.post("/api/fleet/drivers", json=PIET, headers=headers)).json()
    user = (await db.execute(select(User).where(User.email == "piet@vandijk.nl"))).scalar_one()
    session = bearer(await make_session(db, clock, user, kind="driver"))
    before = await client.get("/api/auth/me", headers=session)
    url = f"/api/fleet/drivers/{driver['id']}"

    # Act
    off = await client.put(url, json={**PIET, "active": False, "revision": 1}, headers=headers)
    after = await client.get("/api/auth/me", headers=session)
    login_inactive = await _login(client, "piet@vandijk.nl", driver["initialPassword"])
    on = await client.put(url, json={**PIET, "revision": 2}, headers=headers)
    login_active = await _login(client, "piet@vandijk.nl", driver["initialPassword"])

    # Assert
    assert before.status_code == 403
    assert off.json()["active"] is False
    assert after.status_code == 401
    assert login_inactive.status_code == 401
    assert on.json()["initialPassword"] is None
    assert login_active.json()["detail"]["code"] == "driver_uses_app"


async def test_only_a_driver_with_app_access_needs_a_unique_email(
    client: httpx.AsyncClient, db: AsyncSession, clock: FakeClock
) -> None:
    # Arrange
    org = await make_org(db, clock)
    _, headers = await signed_in(db, clock, Role.PLANNER, org, email="planner@a.nl")

    # Act
    with_access = await client.post(
        "/api/fleet/drivers",
        json={"name": "X", "email": "Planner@A.nl", "appAccess": True},
        headers=headers,
    )
    contact_only = await client.post(
        "/api/fleet/drivers", json={"name": "X", "email": "planner@a.nl"}, headers=headers
    )

    # Assert
    assert with_access.status_code == 409
    assert with_access.json()["detail"]["code"] == "email_in_use"
    assert contact_only.status_code == 201


async def test_stale_revision_is_rejected_and_nothing_changes(
    client: httpx.AsyncClient, db: AsyncSession, clock: FakeClock
) -> None:
    # Arrange
    _, headers = await _planner(db, clock)
    van = (await client.post("/api/fleet/vehicles", json=VAN, headers=headers)).json()
    url = f"/api/fleet/vehicles/{van['id']}"
    await client.put(url, json={**VAN, "name": "Bus A", "revision": 1}, headers=headers)

    # Act
    stale = await client.put(url, json={**VAN, "name": "Bus B", "revision": 1}, headers=headers)
    current = (await client.get("/api/fleet", headers=headers)).json()["vehicles"][0]

    # Assert
    assert stale.status_code == 409
    assert stale.json()["detail"]["code"] == "stale_revision"
    assert (current["name"], current["revision"]) == ("Bus A", 2)


async def test_a_driver_is_default_for_one_van_only(
    client: httpx.AsyncClient, db: AsyncSession, clock: FakeClock
) -> None:
    # Arrange
    _, headers = await _planner(db, clock)
    driver = (await client.post("/api/fleet/drivers", json={"name": "Piet"}, headers=headers)).json()
    first = (
        await client.post(
            "/api/fleet/vehicles", json={**VAN, "defaultDriverId": driver["id"]}, headers=headers
        )
    ).json()

    # Act
    await client.post(
        "/api/fleet/vehicles",
        json={**VAN, "name": "Bus 2", "defaultDriverId": driver["id"]},
        headers=headers,
    )
    fleet = (await client.get("/api/fleet", headers=headers)).json()
    vans = {v["name"]: v for v in fleet["vehicles"]}

    # Assert
    assert vans["Bus 2"]["defaultDriverId"] == driver["id"]
    assert vans["Bus 1"]["defaultDriverId"] is None
    assert vans["Bus 1"]["revision"] == first["revision"] + 1


async def test_inactive_drivers_and_places_cannot_be_newly_chosen(
    client: httpx.AsyncClient, db: AsyncSession, clock: FakeClock
) -> None:
    # Arrange
    _, headers = await _planner(db, clock)
    driver = (
        await client.post(
            "/api/fleet/drivers", json={"name": "Piet", "active": False}, headers=headers
        )
    ).json()
    place = (
        await client.post("/api/fleet/places", json={**PLACE, "active": False}, headers=headers)
    ).json()

    # Act
    with_driver = await client.post(
        "/api/fleet/vehicles", json={**VAN, "defaultDriverId": driver["id"]}, headers=headers
    )
    with_place = await client.post(
        "/api/fleet/vehicles", json={**VAN, "depotId": place["id"]}, headers=headers
    )

    # Assert
    assert place["isDefault"] is False
    assert with_driver.json()["detail"]["code"] == "unknown_driver"
    assert with_place.json()["detail"]["code"] == "unknown_place"


async def test_another_organisation_cannot_see_or_use_the_fleet(
    client: httpx.AsyncClient, db: AsyncSession, clock: FakeClock
) -> None:
    # Arrange
    _, a = await _planner(db, clock, "A")
    _, b = await _planner(db, clock, "B")
    place = (await client.post("/api/fleet/places", json=PLACE, headers=a)).json()
    van = (await client.post("/api/fleet/vehicles", json=VAN, headers=a)).json()
    driver = (await client.post("/api/fleet/drivers", json=PIET, headers=a)).json()

    # Act
    listing = (await client.get("/api/fleet", headers=b)).json()
    edit = await client.put(
        f"/api/fleet/vehicles/{van['id']}", json={**VAN, "revision": 1}, headers=b
    )
    edit_place = await client.put(
        f"/api/fleet/places/{place['id']}", json={**PLACE, "revision": 1}, headers=b
    )
    reset = await client.post(
        f"/api/fleet/drivers/{driver['id']}/password", json={"revision": 1}, headers=b
    )
    borrow = await client.post(
        "/api/fleet/vehicles",
        json={**VAN, "depotId": place["id"], "defaultDriverId": driver["id"]},
        headers=b,
    )

    # Assert
    assert listing == {"places": [], "vehicles": [], "drivers": []}
    assert (edit.status_code, edit_place.status_code, reset.status_code) == (404, 404, 404)
    assert borrow.status_code == 422


@pytest.mark.parametrize(
    ("body", "field"),
    [
        ({**VAN, "capacityKg": 0}, "capacityKg"),
        ({**VAN, "volumeM3": 0.0001}, "volumeM3"),
        ({**VAN, "loadMeters": 1.234}, "loadMeters"),
        ({**VAN, "name": "   "}, "name"),
        ({**VAN, "unknown": 1}, "unknown"),
    ],
)
async def test_invalid_vehicle_input_is_rejected(
    body: dict[str, object],
    field: str,
    client: httpx.AsyncClient,
    db: AsyncSession,
    clock: FakeClock,
) -> None:
    # Arrange
    _, headers = await _planner(db, clock)

    # Act
    response = await client.post("/api/fleet/vehicles", json=body, headers=headers)

    # Assert
    assert response.status_code == 422
    assert field in response.text


@pytest.mark.parametrize(("role", "expected"), [(Role.ORG_ADMIN, 200), (Role.DRIVER, 403)])
async def test_fleet_access_by_role(
    role: Role, expected: int, client: httpx.AsyncClient, db: AsyncSession, clock: FakeClock
) -> None:
    # Arrange
    org = await make_org(db, clock)
    _, headers = await signed_in(db, clock, role, org)

    # Act
    response = await client.get("/api/fleet", headers=headers)

    # Assert
    assert response.status_code == expected
