import asyncio
import uuid

import httpx
from sqlalchemy import select

from qweon.core.roles import Role
from qweon.main import create_app
from qweon.features.planning.models import Trip, TripStop
from tests.factories import make_org, signed_in
from tests.test_planning_release import _proposal, _act


async def setup_demo(app, client, db, clock):
    world, proposal = await _proposal(app, client, db, clock, vans=1, orders=2)
    assert (await _act(client, world, proposal, 'release')).status_code == 200
    trip = (await db.execute(select(Trip))).scalar_one()
    settings = app.state.settings.model_copy(update={'demo_enabled': True, 'demo_organisation_id': world.org.id})
    demo = create_app(settings=settings, clock=clock, mail=app.state.mail)
    return world, trip, demo


async def test_disabled_demo_is_absent(client):
    assert (await client.post(f'/api/demo/trips/{uuid.uuid4()}/advance', json={})).status_code == 404


async def test_simulation_retry_concurrency_and_scope(app, client, db, clock):
    world, trip, demo = await setup_demo(app, client, db, clock)
    try:
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=demo), base_url='http://testserver') as http:
            url = f'/api/demo/trips/{trip.id}/advance'
            body = {'revision': 1, 'idempotencyKey': str(uuid.uuid4())}
            assert (await http.post(url, json=body)).status_code == 401
            other = await make_org(db, clock, 'Other')
            _, other_headers = await signed_in(db, clock, Role.PLANNER, other)
            assert (await http.post(url, json=body, headers=other_headers)).status_code == 404
            _, driver_headers = await signed_in(db, clock, Role.DRIVER, world.org)
            assert (await http.post(url, json=body, headers=driver_headers)).status_code == 403
            first, retry = await asyncio.gather(*[http.post(url, json=body, headers=world.headers) for _ in range(2)])
            assert first.status_code == retry.status_code == 200
            assert first.json() == retry.json()
            assert first.json()['tripRevision'] == 2
            stale = await http.post(url, json={**body, 'idempotencyKey': str(uuid.uuid4())}, headers=world.headers)
            assert stale.status_code == 409
            mismatch = await http.post(url, json={**body, 'revision': 2}, headers=world.headers)
            assert mismatch.status_code == 409
            mismatch_trip = await http.post(f'/api/demo/trips/{uuid.uuid4()}/advance', json=body, headers=world.headers)
            assert mismatch_trip.status_code == 409
            for revision in range(2, 5):
                done = await http.post(url, json={'revision': revision, 'idempotencyKey': str(uuid.uuid4())}, headers=world.headers)
                assert done.status_code == 200
            assert done.json()['status'] == 'completed'
            finished = await http.post(url, json={'revision': 5, 'idempotencyKey': str(uuid.uuid4())}, headers=world.headers)
            assert finished.json()['detail']['code'] == 'DEMO_TRIP_COMPLETED'
            db.expire_all()
            stops = list((await db.execute(select(TripStop))).scalars())
            assert len(stops) == 4 and all(s.status == 'completed' for s in stops)
    finally:
        await demo.state.engine.dispose()
