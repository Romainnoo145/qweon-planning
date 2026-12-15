"""Move complete order pairs between draft rounds; reroute both before one atomic commit."""
import uuid
from copy import deepcopy

from qweon.core.errors import DomainError, check_revision
from qweon.features.planning.answer import parse_answer
from qweon.features.planning.guards import locked_proposal, require_draft
from qweon.features.planning.out import load_routes, proposal_out
from qweon.features.planning.reorder import _draft, _snapshot, planner_proposal, planner_stop_id
from qweon.features.planning.snapshot import build_snapshot


def invalid(message='Kies een klantstop en een ander busje uit dit voorstel.'):
    return DomainError(422, 'TRANSFER_INVALID', message)


def depot_stage(stop, sent, depot):
    point = sent[stop['orderId']][stop['kind']]
    at_depot = all(round(a, 6) == round(b, 6) for a, b in zip(point, depot))
    return (0 if stop['kind'] == 'pickup' else 2) if at_depot else 1


async def transfer(db, principal, planner, now, proposal_id, data):
    proposal = await _draft(db, principal, proposal_id)
    check_revision(data.revision, proposal.revision)
    if proposal.round_mode != 'single_depot_round':
        raise invalid('Bereken eerst een nieuw voorstel met complete rondes.')
    if data.source_vehicle_id == data.target_vehicle_id or len(set(data.order_ids)) != len(data.order_ids):
        raise invalid()
    snapshot = await _snapshot(db, principal, proposal)
    routes = await load_routes(db, principal, proposal.id)
    source = next((r for r, _ in routes if r.vehicle_id == data.source_vehicle_id), None)
    target = next((r for r, _ in routes if r.vehicle_id == data.target_vehicle_id), None)
    if source is None or target is None:
        raise invalid()
    selected = set(data.order_ids)
    source_stops = next(stops for route, stops in routes if route.id == source.id)
    if not selected.issubset({s.order_id for s in source_stops}):
        raise invalid('De gekozen opdrachten staan niet meer op dit busje. Vernieuw het voorstel.')
    source_id, target_id = str(source.vehicle_id), str(target.vehicle_id)
    raw = planner_proposal(proposal, routes, snapshot)
    raw_source = next(r for r in raw['routes'] if r['vehicleId'] == source_id)
    raw_target = next(r for r in raw['routes'] if r['vehicleId'] == target_id)
    chosen = {str(i) for i in selected}
    moved = [s for s in raw_source['stops'] if s['orderId'] in chosen]
    if len(moved) != len(selected) * 2:
        raise invalid()
    raw_source['stops'] = [s for s in raw_source['stops'] if s['orderId'] not in chosen]
    for stop in moved:
        stop['id'] = planner_stop_id(target_id, stop['orderId'], stop['kind'])
    plan = deepcopy(snapshot.plan_input)
    for order in plan['orders']:
        if order['id'] in chosen:
            order['vehicleId'] = target_id
    sent = {o['id']: o for o in plan['orders']}
    depot = plan['vehicles'][0]['start']
    existing = raw_target['stops']
    middle = [s for s in existing if depot_stage(s, sent, depot) == 1]
    insert = len(middle)
    if data.before_order_stop_id is not None:
        target_stops = next(stops for route, stops in routes if route.id == target.id)
        before = next((s for s in target_stops if s.order_stop_id == data.before_order_stop_id), None)
        if before is None:
            raise invalid('De gekozen plek bestaat niet meer op het doelbusje.')
        before_id = planner_stop_id(target_id, str(before.order_id), before.kind)
        insert = next((i for i, s in enumerate(middle) if s['id'] == before_id), -1)
        if insert < 0:
            raise invalid('De klantstop blijft tussen vertrek en terugkomst bij het depot.')
    middle[insert:insert] = [s for s in moved if depot_stage(s, sent, depot) == 1]
    raw_target['stops'] = ([s for s in existing + moved if depot_stage(s, sent, depot) == 0]
        + middle + [s for s in existing + moved if depot_stage(s, sent, depot) == 2])
    expected = {r['vehicleId']: [(s['orderId'], s['kind']) for s in r['stops']]
                for r in raw['routes'] if r['vehicleId'] in (source_id, target_id)}
    await db.commit()
    for vehicle_id in (source_id, target_id):
        route = next(r for r in raw['routes'] if r['vehicleId'] == vehicle_id)
        if not route['stops']:
            route.update(distanceMeters=0, durationSeconds=0, geometry=None)
            continue
        raw = await planner.reorder({'input': plan, 'proposal': raw, 'vehicleId': vehicle_id,
                                     'stopIds': [s['id'] for s in route['stops']]})
    snapshot.plan_input = plan
    answer = parse_answer(raw, snapshot)
    for vehicle_id, sequence in expected.items():
        planned = answer.route(vehicle_id)
        if planned is None or [(s.order_id, s.kind) for s in planned.stops] != sequence:
            raise invalid('De herberekening veranderde de gekozen stopvolgorde. Er is niets verplaatst.')
    db.expire_all()
    proposal = await locked_proposal(db, principal, proposal_id)
    require_draft(proposal)
    check_revision(data.revision, proposal.revision)
    current = await _snapshot(db, principal, proposal)
    routes = await load_routes(db, principal, proposal.id)
    by_key = {(str(s.order_id), s.kind): s for _, stops in routes for s in stops}
    for route, _ in routes:
        if str(route.vehicle_id) not in expected:
            continue
        planned = answer.route(str(route.vehicle_id))
        for index, stop in enumerate(planned.stops):
            stored = by_key[(stop.order_id, stop.kind)]
            stored.route_id, stored.sequence = route.id, index
            stored.load, stored.remaining = stop.load, stop.remaining
        route.distance_meters, route.duration_seconds = planned.distance_meters, planned.duration_seconds
        route.geometry, route.manual = planned.geometry, True
    for order_id in selected:
        order = current.orders[str(order_id)]
        order.preferred_vehicle_id = data.target_vehicle_id
        order.revision += 1
        order.updated_at = now
    await db.flush()
    fresh = await build_snapshot(db, principal, proposal.planning_date,
        [uuid.UUID(i) for i in proposal.vehicle_ids], proposal.dimensions, proposal.round_mode)
    proposal.input_fingerprint = fresh.fingerprint
    proposal.revision += 1
    proposal.updated_at = now
    await db.commit()
    return await proposal_out(db, principal, proposal)
