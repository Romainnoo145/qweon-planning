"""Migraties behouden bestaande gegevens, heen en terug, op een eigen tijdelijke database."""

import asyncio
import uuid
from collections.abc import Iterator
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from sqlalchemy import URL, make_url, text
from sqlalchemy.ext.asyncio import create_async_engine

API_DIR = Path(__file__).resolve().parents[1]
BEFORE_PLACES = "79a46d3ba60e"
BEFORE_ORDERS = "3c1d7e2a9b40"
BEFORE_PLANNING = "5e8a1c4d7b92"
NOW = "2026-09-24 08:00:00+00"


async def _execute(url: URL, statements: list[str], *, admin: bool = False) -> list[list[tuple]]:
    engine = create_async_engine(url, isolation_level="AUTOCOMMIT" if admin else None)
    results: list[list[tuple]] = []
    async with engine.begin() as connection:
        for statement in statements:
            result = await connection.execute(text(statement))
            results.append([tuple(row) for row in result] if result.returns_rows else [])
    await engine.dispose()
    return results


@pytest.fixture
def migration_db(database_url: str) -> Iterator[tuple[URL, Config]]:
    url = make_url(database_url)
    target = url.set(database=f"{url.database}_migrations")
    admin = url.set(database="postgres")
    drop = f'DROP DATABASE IF EXISTS "{target.database}" WITH (FORCE)'
    asyncio.run(_execute(admin, [drop, f'CREATE DATABASE "{target.database}"'], admin=True))
    config = Config(str(API_DIR / "alembic.ini"))
    config.attributes["database_url"] = target.render_as_string(hide_password=False)
    yield target, config
    asyncio.run(_execute(admin, [drop], admin=True))


def test_places_migration_keeps_depots_drivers_and_vans(migration_db: tuple[URL, Config]) -> None:
    # Arrange
    url, config = migration_db
    org, user, depot, driver, van = (uuid.uuid4() for _ in range(5))
    command.upgrade(config, BEFORE_PLACES)
    asyncio.run(
        _execute(
            url,
            [
                f"INSERT INTO organisations VALUES ('{org}', 'A', 'active', '{NOW}', '{NOW}')",
                f"INSERT INTO users VALUES ('{user}', 'piet@a.nl', 'Piet', 'x', false, true,"
                f" '{NOW}', '{NOW}')",
                f"INSERT INTO memberships (id, organisation_id, user_id, role, created_at)"
                f" VALUES ('{uuid.uuid4()}', '{org}', '{user}', 'driver', '{NOW}')",
                f"INSERT INTO depots (id, organisation_id, name, address, latitude, longitude,"
                f" revision, created_at, updated_at) VALUES ('{depot}', '{org}', 'Hal',"
                f" 'Weg 1', 52.1, 5.1, 1, '{NOW}', '{NOW}')",
                f"INSERT INTO drivers (id, organisation_id, user_id, phone, active, revision,"
                f" created_at, updated_at) VALUES ('{driver}', '{org}', '{user}', '06', true, 1,"
                f" '{NOW}', '{NOW}')",
                f"INSERT INTO vehicles (id, organisation_id, name, capacity_kg, depot_id,"
                f" return_to_depot, default_driver_id, active, revision, created_at, updated_at)"
                f" VALUES ('{van}', '{org}', 'Bus 1', 1000, '{depot}', true, '{driver}', true, 1,"
                f" '{NOW}', '{NOW}')",
            ],
        )
    )

    # Act
    command.upgrade(config, "head")
    upgraded = asyncio.run(
        _execute(
            url,
            [
                "SELECT name, email, app_access, user_id IS NOT NULL FROM drivers",
                "SELECT name, active, is_default FROM places",
                "SELECT depot_id::text, default_driver_id::text FROM vehicles",
            ],
        )
    )
    command.downgrade(config, BEFORE_PLACES)
    downgraded = asyncio.run(
        _execute(url, ["SELECT name FROM depots", "SELECT phone, active FROM drivers"])
    )

    # Assert
    assert upgraded == [
        [("Piet", "piet@a.nl", True, True)],
        [("Hal", True, False)],
        [(str(depot), str(driver))],
    ]
    assert downgraded == [[("Hal",)], [("06", True)]]


def test_orders_migration_round_trip_keeps_organisations(
    migration_db: tuple[URL, Config],
) -> None:
    # Arrange
    url, config = migration_db
    org, order = uuid.uuid4(), uuid.uuid4()
    command.upgrade(config, BEFORE_ORDERS)
    asyncio.run(
        _execute(url, [f"INSERT INTO organisations VALUES ('{org}', 'A', 'active', '{NOW}', '{NOW}')"])
    )

    # Act
    command.upgrade(config, "head")
    inserted = asyncio.run(
        _execute(
            url,
            [
                f"INSERT INTO orders (id, organisation_id, external_id, reference, planning_date,"
                f" weight_kg, status, source_fingerprint, revision, created_at, updated_at)"
                f" VALUES ('{order}', '{org}', 'X-1', 'X-1', '2026-09-25', 120, 'draft',"
                f" '{'0' * 64}', 1, '{NOW}', '{NOW}')",
                f"INSERT INTO order_stops (id, organisation_id, order_id, kind, address,"
                f" geocode_status) VALUES ('{uuid.uuid4()}', '{org}', '{order}', 'pickup',"
                f" 'Weg 1, Utrecht', 'pending')",
                "SELECT external_id, status FROM orders",
            ],
        )
    )
    with pytest.raises(Exception, match="ck_order_stops_coordinates_pair"):
        asyncio.run(
            _execute(
                url,
                [
                    f"INSERT INTO order_stops (id, organisation_id, order_id, kind, address,"
                    f" lat, geocode_status) VALUES ('{uuid.uuid4()}', '{org}', '{order}',"
                    f" 'delivery', 'Weg 2', 52.1, 'manual')"
                ],
            )
        )
    command.downgrade(config, BEFORE_ORDERS)
    after_down = asyncio.run(
        _execute(
            url,
            [
                "SELECT to_regclass('orders') IS NULL, to_regclass('order_stops') IS NULL",
                "SELECT name FROM organisations",
            ],
        )
    )
    command.upgrade(config, "head")

    # Assert
    assert inserted[2] == [("X-1", "draft")]
    assert after_down == [[(True, True)], [("A",)]]


def _proposal(org: uuid.UUID, status: str) -> str:
    return (
        "INSERT INTO proposals (id, organisation_id, planning_date, status, revision,"
        " input_fingerprint, dimensions, vehicle_ids, engine, calculated_at, unassigned,"
        f" created_at, updated_at) VALUES ('{uuid.uuid4()}', '{org}', '2026-09-25', '{status}',"
        f" 1, '{'a' * 64}', '[\"weightKg\"]', '[]', 'VROOM', '{NOW}', '[]', '{NOW}', '{NOW}')"
    )


def test_planning_migration_round_trip_keeps_orders_and_one_draft_per_day(
    migration_db: tuple[URL, Config],
) -> None:
    # Arrange
    url, config = migration_db
    org, order = uuid.uuid4(), uuid.uuid4()
    command.upgrade(config, BEFORE_PLANNING)
    asyncio.run(
        _execute(
            url,
            [
                f"INSERT INTO organisations VALUES ('{org}', 'A', 'active', '{NOW}', '{NOW}')",
                f"INSERT INTO orders (id, organisation_id, external_id, reference, planning_date,"
                f" status, source_fingerprint, revision, created_at, updated_at) VALUES"
                f" ('{order}', '{org}', 'X-1', 'X-1', '2026-09-25', 'draft', '{'0' * 64}', 1,"
                f" '{NOW}', '{NOW}')",
            ],
        )
    )

    # Act
    command.upgrade(config, "head")
    asyncio.run(_execute(url, [_proposal(org, "draft"), _proposal(org, "superseded")]))
    with pytest.raises(Exception, match="uq_proposals_draft_per_date"):
        asyncio.run(_execute(url, [_proposal(org, "draft")]))
    command.downgrade(config, BEFORE_PLANNING)
    after_down = asyncio.run(
        _execute(
            url,
            [
                "SELECT to_regclass('proposals') IS NULL, to_regclass('trips') IS NULL,"
                " to_regclass('trip_stops') IS NULL",
                "SELECT external_id FROM orders",
            ],
        )
    )
    command.upgrade(config, "head")

    # Assert
    assert after_down == [[(True, True, True)], [("X-1",)]]


BEFORE_COLORS = "7b3e9d1f2a60"


def _van(org: uuid.UUID, name: str, created: str) -> str:
    return (
        "INSERT INTO vehicles (id, organisation_id, name, capacity_kg, return_to_depot, active,"
        f" revision, created_at, updated_at) VALUES ('{uuid.uuid4()}', '{org}', '{name}', 900,"
        f" true, true, 1, '{created}', '{created}')"
    )


def test_colour_migration_gives_existing_vans_colours_in_creation_order(
    migration_db: tuple[URL, Config],
) -> None:
    # Arrange
    url, config = migration_db
    first, second = uuid.uuid4(), uuid.uuid4()
    command.upgrade(config, BEFORE_COLORS)
    asyncio.run(
        _execute(
            url,
            [
                f"INSERT INTO organisations VALUES ('{first}', 'A', 'active', '{NOW}', '{NOW}')",
                f"INSERT INTO organisations VALUES ('{second}', 'B', 'active', '{NOW}', '{NOW}')",
                _van(first, "Later", "2026-09-24 10:00:00+00"),
                _van(first, "Eerst", "2026-09-24 09:00:00+00"),
                _van(second, "Enige", "2026-09-24 11:00:00+00"),
            ],
        )
    )

    # Act
    command.upgrade(config, "head")
    colors = asyncio.run(
        _execute(url, ["SELECT name, color FROM vehicles ORDER BY name"])
    )
    with pytest.raises(Exception, match="ck_vehicles_color"):
        asyncio.run(_execute(url, ["UPDATE vehicles SET color = 'rood'"]))
    command.downgrade(config, BEFORE_COLORS)
    after_down = asyncio.run(
        _execute(
            url,
            [
                "SELECT count(*) FROM information_schema.columns"
                " WHERE table_name = 'vehicles' AND column_name = 'color'",
                "SELECT count(*) FROM vehicles",
            ],
        )
    )
    command.upgrade(config, "head")

    # Assert
    assert colors == [[("Eerst", "petrol"), ("Enige", "petrol"), ("Later", "pruim")]]
    assert after_down == [[(0,)], [(3,)]]
