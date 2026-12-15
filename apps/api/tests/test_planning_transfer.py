import uuid
from sqlalchemy import select
from qweon.features.fleet.models import Place
from qweon.features.orders.models import Order
from tests.fake_planner import install
from tests.planning_world import make_world, propose, URL, code
from tests.factories import make_org, signed_in
from qweon.core.roles import Role

async def setup(app, client, db, clock, count=4):
    world = await make_world(db, clock, vans=2, orders=count)
    depot = await db.get(Place, world.vans[0].depot_id)
    for i, (_, stops) in enumerate(world.orders):
        at_depot = stops['delivery' if i == 0 else 'pickup']
        at_depot.lat, at_depot.lng = float(depot.latitude), float(depot.longitude)
    await db.commit()
    fake = install(app)
    response = await propose(client, world, roundMode='single_depot_round')
    assert response.status_code == 201, response.text
    proposal = response.json()
    source,target = proposal['routes']
    body = dict(revision=proposal['revision'], sourceVehicleId=source['vehicleId'], targetVehicleId=target['vehicleId'], orderIds=[str(world.orders[0][0].id)])
    return world,fake,proposal,body

async def act(client,world,proposal,body):
    return await client.post(f"/api/planning/proposals/{proposal['id']}/transfer",json=body,headers=world.headers)

async def test_transfer_keeps_pickup_delivery_together_updates_both_routes_and_pins_order(app,client,db,clock):
    world,fake,p,body=await setup(app,client,db,clock)
    before = next(s for s in p['routes'][1]['stops'] if s['kind']=='delivery')
    result=await act(client,world,p,{**body,'beforeOrderStopId':before['orderStopId']})
    assert result.status_code==200,result.text
    new=result.json();source,target=new['routes'];order_id=body['orderIds'][0]
    assert not any(s['orderId']==order_id for s in source['stops'])
    assert [s['kind'] for s in target['stops'] if s['orderId']==order_id]==['pickup','delivery']
    assert sum(len(r['stops']) for r in new['routes'])==8
    assert all(r['manual'] for r in new['routes'])
    assert all(r['geometry'] != old['geometry'] for r,old in zip(new['routes'],p['routes']))
    assert fake.paths()==['/plan','/reorder','/reorder']
    stored=(await db.execute(select(Order).where(Order.id==uuid.UUID(order_id)).execution_options(populate_existing=True))).scalar_one()
    assert str(stored.preferred_vehicle_id)==target['vehicleId']
    assert stored.revision==2
    # The changed preference is included in the new fingerprint: subsequent edits still work.
    again=await client.post(f"/api/planning/proposals/{p['id']}/reorder",json={'revision':new['revision'],'vehicleId':target['vehicleId'],'orderStopIds':[s['orderStopId'] for s in target['stops']]},headers=world.headers)
    assert again.status_code==200,again.text

async def test_transfer_failure_is_atomic_and_stale_or_foreign_requests_do_not_route(app,client,db,clock):
    world,fake,p,body=await setup(app,client,db,clock)
    stale=await act(client,world,p,{**body,'revision':99})
    assert code(stale)==(409,'stale_revision')
    wrong=await act(client,world,p,{**body,'orderIds':[str(uuid.uuid4())]})
    assert code(wrong)==(422,'TRANSFER_INVALID')
    org=await make_org(db,clock,'Other')
    _,headers=await signed_in(db,clock,Role.PLANNER,org)
    foreign=await client.post(f"/api/planning/proposals/{p['id']}/transfer",json=body,headers=headers)
    assert foreign.status_code==404
    assert fake.paths()==['/plan']
    fake.answers['/reorder']=(422,{'error':'Deze volgorde overschrijdt de capaciteit.'})
    failed=await act(client,world,p,body)
    assert failed.status_code==422
    assert (await client.get(URL,headers=world.headers)).json()==p
    assert all(o.preferred_vehicle_id is None for o in (await db.execute(select(Order).where(Order.organisation_id==world.org.id).execution_options(populate_existing=True))).scalars())

async def test_transfer_can_leave_source_empty_without_losing_orders(app,client,db,clock):
    world,fake,p,body=await setup(app,client,db,clock,count=2)
    result=await act(client,world,p,body)
    assert result.status_code==200,result.text
    source,target=result.json()['routes']
    assert source['stops']==[] and source['distanceMeters']==0
    assert len(target['stops'])==4
    assert fake.paths()==['/plan','/reorder']
