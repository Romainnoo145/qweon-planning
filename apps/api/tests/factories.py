"""Kleine fabrieken voor testdata. Iedere test maakt zijn eigen data (geen gedeelde fixtures)."""

import uuid
from datetime import date, timedelta
from decimal import Decimal

import httpx
from sqlalchemy.ext.asyncio import AsyncSession

from qweon.core.clock import FakeClock
from qweon.core.roles import Role
from qweon.core.security import hash_password, new_token
from qweon.features.auth.models import AuthSession, Membership, Organisation, User
from qweon.features.fleet.models import Driver, Place, Vehicle
from qweon.features.orders.models import Order, OrderStop

PASSWORD = "correct-paard-batterij"


async def make_org(
    db: AsyncSession, clock: FakeClock, name: str = "Transport A", status: str = "active"
) -> Organisation:
    now = clock.now()
    organisation = Organisation(name=name, status=status, created_at=now, updated_at=now)
    db.add(organisation)
    await db.commit()
    return organisation


async def make_user(
    db: AsyncSession,
    clock: FakeClock,
    *,
    email: str,
    role: Role,
    organisation: Organisation | None = None,
    password: str | None = PASSWORD,
    active: bool = True,
) -> User:
    now = clock.now()
    user = User(
        email=email.lower(),
        name=email.split("@")[0].title(),
        password_hash=await hash_password(password, 4) if password else None,
        is_platform_admin=role == Role.PLATFORM_ADMIN,
        is_active=active,
        created_at=now,
        updated_at=now,
    )
    db.add(user)
    await db.flush()
    if role != Role.PLATFORM_ADMIN:
        if organisation is None:
            raise ValueError("Een organisatierol vereist een organisatie")
        db.add(
            Membership(
                user_id=user.id, organisation_id=organisation.id, role=role.value, created_at=now
            )
        )
    await db.commit()
    return user


async def make_session(
    db: AsyncSession, clock: FakeClock, user: User, kind: str = "web", hours: int = 12
) -> str:
    raw, digest = new_token()
    now = clock.now()
    db.add(
        AuthSession(
            user_id=user.id,
            token_hash=digest,
            kind=kind,
            created_at=now,
            expires_at=now + timedelta(hours=hours),
        )
    )
    await db.commit()
    return raw


async def login(client: httpx.AsyncClient, email: str, password: str = PASSWORD) -> httpx.Response:
    return await client.post("/api/auth/login", json={"email": email, "password": password})


def bearer(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


async def signed_in(
    db: AsyncSession,
    clock: FakeClock,
    role: Role,
    organisation: Organisation | None,
    email: str | None = None,
) -> tuple[User, dict[str, str]]:
    """Gebruiker met een geldige websessie (of chauffeurssessie) en de bijbehorende header."""
    user = await make_user(
        db,
        clock,
        email=email or f"{role.value}-{organisation.name if organisation else 'platform'}@a.nl"
        .replace(" ", "")
        .lower(),
        role=role,
        organisation=organisation,
    )
    kind = "driver" if role == Role.DRIVER else "web"
    return user, bearer(await make_session(db, clock, user, kind=kind))


async def make_place(
    db: AsyncSession,
    clock: FakeClock,
    organisation: Organisation,
    name: str = "Hoofdvestiging",
    *,
    active: bool = True,
    is_default: bool = False,
) -> Place:
    now = clock.now()
    place = Place(
        organisation_id=organisation.id,
        name=name,
        address="Industrieweg 1, 3542 AD Utrecht",
        latitude=Decimal("52.100000"),
        longitude=Decimal("5.100000"),
        active=active,
        is_default=is_default,
        revision=1,
        created_at=now,
        updated_at=now,
    )
    db.add(place)
    await db.commit()
    return place


async def make_driver(
    db: AsyncSession, clock: FakeClock, organisation: Organisation, name: str = "Piet"
) -> Driver:
    now = clock.now()
    driver = Driver(
        organisation_id=organisation.id,
        name=name,
        app_access=False,
        active=True,
        revision=1,
        created_at=now,
        updated_at=now,
    )
    db.add(driver)
    await db.commit()
    return driver


async def make_vehicle(
    db: AsyncSession,
    clock: FakeClock,
    organisation: Organisation,
    name: str,
    *,
    depot: Place | None,
    driver: Driver | None = None,
    capacity_kg: int = 1000,
    capacity_liters: int | None = None,
    active: bool = True,
) -> Vehicle:
    now = clock.now()
    vehicle = Vehicle(
        organisation_id=organisation.id,
        name=name,
        plate=f"V-{name[-2:].strip()}-01",
        color="petrol",
        capacity_kg=capacity_kg,
        capacity_liters=capacity_liters,
        depot_id=None if depot is None else depot.id,
        return_to_depot=True,
        default_driver_id=None if driver is None else driver.id,
        active=active,
        revision=1,
        created_at=now,
        updated_at=now,
    )
    db.add(vehicle)
    await db.commit()
    return vehicle


async def make_order(
    db: AsyncSession,
    clock: FakeClock,
    organisation: Organisation,
    external_id: str,
    day: date,
    *,
    weight_kg: int | None = 100,
    volume_liters: int | None = None,
    preferred_vehicle: Vehicle | None = None,
) -> tuple[Order, dict[str, OrderStop]]:
    """Opdracht met laad- en losadres met coördinaten; zonder gewicht wordt het een concept."""
    now = clock.now()
    order = Order(
        id=uuid.uuid4(),
        organisation_id=organisation.id,
        external_id=external_id,
        reference=f"Ref {external_id}",
        planning_date=day,
        weight_kg=weight_kg,
        volume_liters=volume_liters,
        preferred_vehicle_id=None if preferred_vehicle is None else preferred_vehicle.id,
        status="ready" if weight_kg is not None else "draft",
        source_fingerprint="0" * 64,
        revision=1,
        created_at=now,
        updated_at=now,
    )
    db.add(order)
    await db.flush()
    stops = {
        kind: OrderStop(
            organisation_id=organisation.id,
            order_id=order.id,
            kind=kind,
            name=None,
            address=f"{kind} {external_id}",
            lat=52.0 + offset,
            lng=5.0 + offset,
            geocode_status="manual",
        )
        for kind, offset in (("pickup", 0.01), ("delivery", 0.02))
    }
    db.add_all(stops.values())
    await db.commit()
    return order, stops
