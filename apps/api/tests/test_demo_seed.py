import uuid
from datetime import UTC, date, datetime

import pytest
from pydantic import SecretStr
from sqlalchemy import select, func, make_url, text

from qweon.core.db import make_engine, make_session_factory
from qweon.models import metadata

from qweon.features.demo.scenario import load_scenario, brussels_date
from qweon.features.demo.seed import seed_demo
from qweon.features.demo.models import DemoScenario
from qweon.features.auth.models import User, Membership
from qweon.features.orders.models import Order
from qweon.features.planning.models import Trip
from tests.fake_planner import FakePlanner, BASE
from qweon.features.orders.planner_client import PlannerClient

ANCHOR = date(2026, 10, 8)


def test_demo_counts_and_delivery_pickup_mix():
    scenario = load_scenario(ANCHOR)
    assert [len(day.orders) for day in scenario.days.values()] == [60, 60, 6, 0]
    assert len(scenario.vehicles) == len(scenario.drivers) == 6
    for name in ('example', 'practice'):
        orders = scenario.days[name].orders
        assert sum(o.pickup.name == scenario.depot.name for o in orders) == 36
        assert sum(o.delivery.name == scenario.depot.name for o in orders) == 24


def test_anchor_uses_brussels_calendar_across_dst():
    assert brussels_date(datetime(2026, 10, 24, 22, 30, tzinfo=UTC)) == date(2026, 10, 25)
    assert brussels_date(datetime(2026, 10, 25, 23, 30, tzinfo=UTC)) == date(2026, 10, 26)


def demo_settings(settings):
    return settings.model_copy(update={'demo_enabled': True, 'demo_organisation_id': uuid.uuid4(), 'demo_database_name': make_url(settings.database_url.get_secret_value()).database})


@pytest.fixture
def demo_cfg(settings, demo_database_url):
    """Demo-instellingen op de eigen qweon_demo_-database, zodat de bewaking echt toetst."""
    return demo_settings(settings.model_copy(update={'database_url': SecretStr(demo_database_url)}))


@pytest.fixture
async def demo_db(demo_cfg):
    engine = make_engine(demo_cfg.database_url.get_secret_value())
    tables = ', '.join(f'"{table.name}"' for table in reversed(metadata.sorted_tables))
    async with engine.begin() as connection:
        await connection.execute(text(f'TRUNCATE {tables} RESTART IDENTITY CASCADE'))
    async with make_session_factory(engine)() as session:
        yield session
    await engine.dispose()


async def count(db, model):
    return (await db.execute(select(func.count()).select_from(model))).scalar_one()


async def test_seed_repeat_reset_preserves_accounts_and_dry_run(demo_db, demo_cfg, clock):
    db, cfg = demo_db, demo_cfg
    fake = FakePlanner()
    planner = PlannerClient(BASE, send=fake.send)
    args = (db, cfg, cfg.demo_organisation_id, ANCHOR, planner, clock.now())
    await seed_demo(*args, apply=False)
    assert await count(db, Order) == 0
    first = await seed_demo(*args, apply=True, password='demo-password-at-least-12')
    assert first['orders'] == 126
    users = [(u.id, u.password_hash) for u in (await db.execute(select(User))).scalars()]
    members = list((await db.execute(select(Membership.id))).scalars())
    order_ids = list((await db.execute(select(Order.id))).scalars())
    again = await seed_demo(*args, apply=True)
    assert again['unchanged'] is True
    assert list((await db.execute(select(Order.id))).scalars()) == order_ids
    trips = list((await db.execute(select(Trip).order_by(Trip.vehicle_id))).scalars())
    assert sorted(t.status for t in trips) == ['completed', 'in_progress', 'in_progress', 'in_progress', 'released', 'released']
    await seed_demo(*args, apply=True, reset=True)
    assert [(u.id, u.password_hash) for u in (await db.execute(select(User))).scalars()] == users
    assert list((await db.execute(select(Membership.id))).scalars()) == members
    assert (await db.execute(select(DemoScenario.revision))).scalar_one() == 2
    assert set((await db.execute(select(Order.id))).scalars()).isdisjoint(order_ids)


async def test_seed_refuses_wrong_database_and_org_before_write(db, settings, clock):
    cfg = demo_settings(settings)
    planner = PlannerClient(BASE, send=FakePlanner().send)
    for bad, org in [(cfg.model_copy(update={'demo_database_name': 'qweon_demo_wrong'}), cfg.demo_organisation_id), (cfg, uuid.uuid4()), (settings, cfg.demo_organisation_id)]:
        with pytest.raises(ValueError, match='Demo'):
            await seed_demo(db, bad, org, ANCHOR, planner, clock.now(), apply=True)
        assert await count(db, Order) == 0


async def test_seed_failure_rolls_back(demo_db, demo_cfg, clock, monkeypatch):
    from qweon.features.demo import seed
    db, cfg = demo_db, demo_cfg
    planner = PlannerClient(BASE, send=FakePlanner().send)
    args = (db, cfg, cfg.demo_organisation_id, ANCHOR, planner, clock.now())
    await seed_demo(*args, apply=True, password='demo-password-at-least-12')
    before = set((await db.execute(select(Order.id))).scalars())
    def fail(*args, **kwargs):
        raise RuntimeError('planned insertion failure')
    monkeypatch.setattr(seed, '_store', fail)
    with pytest.raises(RuntimeError, match='planned insertion failure'):
        await seed_demo(*args, apply=True, reset=True)
    assert set((await db.execute(select(Order.id))).scalars()) == before


def test_demo_has_distinct_customers_addresses_and_useful_order_content():
    scenario = load_scenario(ANCHOR)
    assert len({place.name for place in scenario.places}) == 36
    assert len({place.address for place in scenario.places}) == 36
    assert len({place.address.split(',')[0].rsplit(' ', 1)[0] for place in scenario.places}) >= 30
    assert all(place.coordinates and place.country_code == 'BE' for place in scenario.places)
    assert all(not place.name.startswith('Demogarage') for place in scenario.places)
    rows = scenario.days['practice'].orders
    assert len({row.goods for row in rows}) >= 8
    assert len({row.packages for row in rows}) >= 4
    assert len({row.note for row in rows if row.note}) >= 5
