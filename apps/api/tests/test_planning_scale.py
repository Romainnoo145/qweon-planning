import json
from sqlalchemy import select
from qweon.features.planning.models import ProposalRoute
from tests.fake_planner import install
from tests.planning_world import make_world, propose
from tests.test_planning_reorder import _one_van_proposal, _reorder_url, _body


async def test_one_hundred_orders_are_planned_without_truncation(app,client,db,clock):
    world=await make_world(db,clock,vans=10,orders=100)
    install(app)
    result=await propose(client,world)
    assert result.status_code==201
    body=result.json()
    assert len(body['routes'])==10
    assert sum(len(r['stops']) for r in body['routes'])==200
    assert body['unassigned']==[]


async def test_reorder_does_not_resend_large_stored_road_geometry(app,client,db,clock):
    world,planner,proposal=await _one_van_proposal(app,client,db,clock)
    route=(await db.execute(select(ProposalRoute))).scalar_one()
    route.geometry={'type':'LineString','coordinates':[[5.123456,52.123456]]*50_000}
    await db.commit()
    response=await client.post(_reorder_url(proposal),json=_body(proposal,[0,2,3,1]),headers=world.headers)
    assert response.status_code==200
    sent=planner.last('/reorder')
    assert len(json.dumps(sent).encode())<256*1024
    assert sent['proposal']['routes'][0]['geometry'] is None
