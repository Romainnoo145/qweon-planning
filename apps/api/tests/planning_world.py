"""Gedeelde opzet voor planningtests: organisatie, planner, busjes en opdrachten."""

import uuid
from dataclasses import dataclass
from datetime import date
from typing import Any

import httpx
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from qweon.core.clock import FakeClock
from qweon.core.roles import Role
from qweon.features.auth.models import Organisation
from qweon.features.fleet.models import Vehicle
from qweon.features.orders.models import Order, OrderStop
from qweon.features.planning.models import Proposal, ProposalRoute, ProposalStop, Trip
from tests.factories import make_driver, make_order, make_org, make_place, make_vehicle, signed_in

DAY = date(2026, 9, 25)
URL = f"/api/planning/{DAY.isoformat()}/proposal"


@dataclass
class World:
    org: Organisation
    headers: dict[str, str]
    vans: list[Vehicle]
    orders: list[tuple[Order, dict[str, OrderStop]]]

    @property
    def van_ids(self) -> list[str]:
        return [str(van.id) for van in self.vans]


async def make_world(
    db: AsyncSession, clock: FakeClock, *, vans: int = 2, orders: int = 3, name: str = "Transport A"
) -> World:
    org = await make_org(db, clock, name)
    _, headers = await signed_in(db, clock, Role.PLANNER, org)
    depot = await make_place(db, clock, org, is_default=True)
    driver = await make_driver(db, clock, org)
    made = [
        await make_vehicle(db, clock, org, f"Bus {i + 1}", depot=depot, driver=driver if i == 0 else None)
        for i in range(vans)
    ]
    placed = [await make_order(db, clock, org, f"SO-{i + 1:03}", DAY) for i in range(orders)]
    return World(org, headers, made, placed)


async def count_rows(db: AsyncSession, model: type[Any]) -> int:
    # Test telt bewust over alle organisaties heen.
    return int((await db.execute(select(func.count()).select_from(model))).scalar_one())


async def nothing_stored(db: AsyncSession) -> bool:
    return (
        await count_rows(db, Proposal), await count_rows(db, ProposalRoute), await count_rows(db, ProposalStop)
    ) == (0, 0, 0)


async def propose(
    client: httpx.AsyncClient, world: World, **body: Any
) -> httpx.Response:
    return await client.post(URL, json={"vehicleIds": world.van_ids, **body}, headers=world.headers)


def code(response: httpx.Response) -> tuple[int, str]:
    return response.status_code, response.json()["detail"]["code"]


async def add_trip(
    db: AsyncSession,
    clock: FakeClock,
    org: Organisation,
    proposal_id: str,
    vehicle_id: uuid.UUID,
    driver_id: uuid.UUID,
    status: str = "released",
) -> Trip:
    """Rit rechtstreeks in de database, bijvoorbeeld van een ander voorstel op DAY."""
    now = clock.now()
    trip = Trip(
        organisation_id=org.id,
        proposal_id=uuid.UUID(proposal_id),
        planning_date=DAY,
        vehicle_id=vehicle_id,
        driver_id=driver_id,
        status=status,
        revision=1,
        distance_meters=0,
        duration_seconds=0,
        released_at=now,
        created_at=now,
        updated_at=now,
    )
    db.add(trip)
    await db.commit()
    return trip

