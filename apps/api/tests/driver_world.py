"""Opzet voor de chauffeursapp-tests: chauffeurs met app-toegang, busjes en vrijgegeven ritten,
direct in de database via de modellen (los van de vrijgave-endpoints)."""

import uuid
from dataclasses import dataclass
from datetime import date, datetime
from typing import Any

import httpx
from sqlalchemy.ext.asyncio import AsyncSession

from qweon.core.clock import FakeClock
from qweon.core.roles import Role
from qweon.features.auth.models import Organisation, User
from qweon.features.fleet.models import Driver, Vehicle
from qweon.features.planning.models import Proposal, Trip, TripStop
from tests.factories import PASSWORD, make_order, make_org, make_place, make_user, make_vehicle

# START in conftest is 24-09-2026 08:00 UTC: 10:00 in Nederland, dezelfde dag.
TODAY = date(2026, 9, 24)


@dataclass
class DriverWorld:
    org: Organisation
    user: User
    driver: Driver
    vehicle: Vehicle


async def make_app_driver(
    db: AsyncSession,
    clock: FakeClock,
    org: Organisation,
    email: str,
    *,
    name: str = "Piet",
    app_access: bool = True,
    active: bool = True,
) -> tuple[User, Driver]:
    user = await make_user(db, clock, email=email, role=Role.DRIVER, organisation=org)
    now = clock.now()
    driver = Driver(
        organisation_id=org.id,
        user_id=user.id,
        name=name,
        email=email,
        phone="+31612345678",
        app_access=app_access,
        active=active,
        revision=1,
        created_at=now,
        updated_at=now,
    )
    db.add(driver)
    await db.commit()
    return user, driver


async def make_driver_world(
    db: AsyncSession,
    clock: FakeClock,
    *,
    org: Organisation | None = None,
    email: str = "piet@a.nl",
    name: str = "Piet",
) -> DriverWorld:
    org = org or await make_org(db, clock)
    user, driver = await make_app_driver(db, clock, org, email, name=name)
    depot = await make_place(db, clock, org, name=f"Depot {name}")
    vehicle = await make_vehicle(db, clock, org, f"Bus {name}", depot=depot, driver=driver)
    return DriverWorld(org, user, driver, vehicle)


async def make_trip(
    db: AsyncSession,
    clock: FakeClock,
    world: DriverWorld,
    *,
    day: date = TODAY,
    orders: int = 2,
    status: str = "released",
    released_at: datetime | None = None,
) -> tuple[Trip, list[TripStop]]:
    """Rit met eerst alle laadstops en dan alle losstops. Stops worden in omgekeerde volgorde
    opgeslagen, zodat de test ziet dat de API op sequence sorteert. Geeft stops op sequence."""
    now = clock.now()
    org = world.org
    proposal = Proposal(
        organisation_id=org.id,
        planning_date=day,
        status="released",
        revision=1,
        input_fingerprint="0" * 64,
        dimensions=["weightKg"],
        vehicle_ids=[str(world.vehicle.id)],
        engine="test",
        calculated_at=now,
        unassigned=[],
        created_at=now,
        updated_at=now,
        released_at=now,
    )
    db.add(proposal)
    await db.flush()
    trip = Trip(
        organisation_id=org.id,
        proposal_id=proposal.id,
        planning_date=day,
        vehicle_id=world.vehicle.id,
        driver_id=world.driver.id,
        status=status,
        revision=1,
        distance_meters=12_000,
        duration_seconds=1_800,
        geometry={"type": "LineString", "coordinates": [[5.0, 52.0], [5.1, 52.1]]},
        released_at=released_at or now,
        created_at=now,
        updated_at=now,
    )
    db.add(trip)
    await db.flush()
    made = [
        await make_order(db, clock, org, f"SO-{uuid.uuid4().hex[:8]}", day) for _ in range(orders)
    ]
    plan: list[tuple[Any, Any, str]] = [(o, s["pickup"], "pickup") for o, s in made]
    plan += [(o, s["delivery"], "delivery") for o, s in made]
    stops = [
        TripStop(
            organisation_id=org.id,
            trip_id=trip.id,
            sequence=sequence,
            order_id=order.id,
            order_stop_id=order_stop.id,
            kind=kind,
            reference=order.reference,
            name=None,
            address=order_stop.address,
            lat=order_stop.lat,
            lng=order_stop.lng,
            demand={"weightKg": 100},
            load={"weightKg": 100 * (sequence + 1)},
            status="pending",
        )
        for sequence, (order, order_stop, kind) in enumerate(plan)
    ]
    db.add_all(reversed(stops))
    await db.commit()
    return trip, stops


async def driver_login(
    client: httpx.AsyncClient, email: str, password: str = PASSWORD
) -> httpx.Response:
    return await client.post("/api/driver/login", json={"email": email, "password": password})


async def driver_headers(client: httpx.AsyncClient, email: str) -> dict[str, str]:
    response = await driver_login(client, email)
    assert response.status_code == 200, response.text
    return {"Authorization": f"Bearer {response.json()['token']}"}


async def complete(
    client: httpx.AsyncClient, headers: dict[str, str], stop: TripStop, **body: Any
) -> httpx.Response:
    return await client.post(
        f"/api/driver/stops/{stop.id}/complete",
        json={"idempotencyKey": str(uuid.uuid4()), **body},
        headers=headers,
    )


def code(response: httpx.Response) -> tuple[int, str]:
    return response.status_code, response.json()["detail"]["code"]
