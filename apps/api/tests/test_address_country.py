import copy
import hashlib
import json

from qweon.features.orders.normalise import fingerprint, row_source
from qweon.features.orders.schemas import OrderRowIn
from tests.test_orders import _planner, fixture, DAY
from tests.test_fleet_lookup import _planner_answers


async def test_country_roundtrip_and_change_clears_old_geocode(client, db, clock):
    _, headers = await _planner(db, clock)
    row = copy.deepcopy(fixture('valid')['orders'][0])
    row['pickup']['countryCode'] = 'BE'
    created = await client.post('/api/orders', json={**row, 'date': DAY}, headers=headers)
    assert created.status_code == 201, created.text
    body = created.json()
    assert body['pickup']['countryCode'] == 'BE'
    updated = await client.patch(f"/api/orders/{body['id']}", json={'revision': body['revision'], 'pickup': {'countryCode': 'NL'}}, headers=headers)
    assert updated.status_code == 200, updated.text
    assert updated.json()['pickup']['coordinates'] is None
    assert updated.json()['pickup']['countryCode'] == 'NL'
    fetched = await client.get(f"/api/orders/{body['id']}", headers=headers)
    assert fetched.json()['pickup']['countryCode'] == 'NL'
    _, other = await _planner(db, clock, 'Other tenant')
    denied = await client.patch(f"/api/orders/{body['id']}", json={'revision': 2, 'pickup': {'countryCode': 'BE'}}, headers=other)
    assert denied.status_code == 404


def test_default_nl_import_fingerprint_is_unchanged_but_be_is_distinct():
    row = copy.deepcopy(fixture('valid')['orders'][0])
    source = row_source(OrderRowIn.model_validate(row))
    legacy = source.model_dump(mode='json', by_alias=True)
    for later in ('goods', 'packages'):
        if legacy[later] is None:
            del legacy[later]
    for kind in ('pickup', 'delivery'):
        legacy[kind].pop('countryCode', None)
    expected = hashlib.sha256(json.dumps(legacy, sort_keys=True, separators=(',', ':'), ensure_ascii=False).encode()).hexdigest()
    assert fingerprint(source) == expected
    row['pickup']['countryCode'] = 'NL'
    assert fingerprint(row_source(OrderRowIn.model_validate(row))) == expected
    row['pickup']['countryCode'] = 'BE'
    assert fingerprint(row_source(OrderRowIn.model_validate(row))) != expected


async def test_be_lookup_and_addressbook_persistence(app, client, db, clock):
    _, headers = await _planner(db, clock)
    received = _planner_answers(app, (200, {'address': {'coordinates': {'lat': 50.466125, 'lng': 4.865791}}}))
    result = await client.post('/api/fleet/places/lookup', json={'address': 'Rue de Fer 42, 5000 Namur', 'countryCode': 'BE'}, headers=headers)
    assert result.status_code == 200, result.text
    assert received[0]['countryCode'] == 'BE'
    saved = await client.post('/api/fleet/places', json={'name': 'Depot', 'address': 'Rue de Fer 42, 5000 Namur', 'countryCode': 'BE', 'latitude': 50.466125, 'longitude': 4.865791}, headers=headers)
    assert saved.status_code == 201, saved.text
    assert saved.json()['countryCode'] == 'BE'
