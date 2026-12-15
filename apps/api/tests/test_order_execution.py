from sqlalchemy import select
from qweon.features.planning.models import TripStop, Trip
from tests.test_planning_release import _proposal, _act
from tests.planning_world import DAY

async def test_execution_follows_released_tasks_and_undo(app,client,db,clock):
    world,proposal=await _proposal(app,client,db,clock,vans=1,orders=1)
    url=f'/api/orders/{world.orders[0][0].id}'
    assert (await client.get(url,headers=world.headers)).json().get('executionStatus') is None
    assert (await _act(client,world,proposal,'release')).status_code==200
    async def status():
        response=await client.get(url,headers=world.headers)
        return response.json()['executionStatus']
    assert await status()=='not_started'
    stops=list((await db.execute(select(TripStop).order_by(TripStop.sequence))).scalars())
    stops[0].status='completed';await db.commit()
    assert await status()=='in_progress'
    stops[1].status='completed';await db.commit()
    assert await status()=='completed'
    stops[1].status='pending';await db.commit()
    assert await status()=='in_progress'
    stops[0].status='pending';await db.commit()
    assert (await _act(client,world,proposal,'withdraw',revision=2)).status_code==200
    assert await status() is None
    listing=await client.get(f'/api/orders?date={DAY}',headers=world.headers)
    assert listing.json()['orders'][0]['executionStatus'] is None
