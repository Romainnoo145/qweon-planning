from tests.fake_planner import install
from tests.planning_world import URL, make_world, propose, nothing_stored


async def test_single_depot_round_is_persisted_and_does_not_reload(app, client, db, clock):
    world = await make_world(db, clock, vans=1, orders=2)
    for _, stops in world.orders:
        stops['pickup'].lng, stops['pickup'].lat = 5.1, 52.1
    await db.commit()
    planner = install(app)
    response = await client.post(URL, headers=world.headers, json={'vehicleIds': world.van_ids, 'roundMode': 'single_depot_round'})
    assert response.status_code == 201, response.text
    assert response.json()['roundMode'] == 'single_depot_round'
    assert [s['kind'] for s in response.json()['routes'][0]['stops']] == ['pickup', 'pickup', 'delivery', 'delivery']
    assert planner.last('/plan')['roundMode'] == 'single_depot_round'
    assert (await client.get(URL, headers=world.headers)).json()['roundMode'] == 'single_depot_round'


async def test_api_rejects_forged_solver_load_without_storing(app, client, db, clock):
    world = await make_world(db, clock, vans=1, orders=1)
    planner = install(app)
    def forged(answer):
        answer['routes'][0]['stops'][0]['load']['weightKg'] += 1
        return answer
    planner.answers['/plan'] = forged
    response = await propose(client, world)
    assert response.status_code == 502, response.text
    assert await nothing_stored(db)
