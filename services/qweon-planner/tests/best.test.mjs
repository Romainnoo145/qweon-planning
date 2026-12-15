import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolveAddress } from '../src/providers.ts';

const sample = JSON.parse(readFileSync(new URL('./fixtures/best/valid.json', import.meta.url), 'utf8'));
const input = { countryCode: 'BE', address: 'Koningin Maria Hendrikaplein 1, 9000 Gent' };
const options = (data = sample) => ({ bestUrl: 'https://best.test/v2', fetchFn: async () => Response.json(data) });

test('BE bypasses PDOK and resolves the exact embedded address in WGS84', async () => {
  const calls = [];
  const result = await resolveAddress(input, { ...options(), fetchFn: async (url) => { calls.push(new URL(url)); return Response.json(sample); } });
  assert.deepEqual(result.address.coordinates, { lat: 51.03609871239374, lng: 3.710822599291759 });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].hostname, 'best.test');
  assert.equal(calls[0].searchParams.get('houseNumber'), '1');
  assert.equal(calls[0].searchParams.get('postCode'), '9000');
});

test('Belgian house suffix must match and never becomes the base house number', async () => {
  const result = await resolveAddress({ ...input, address: input.address.replace('plein 1,', 'plein 1A,') }, options());
  assert.ok(result.reason);
  assert.equal('coordinates' in result, false);
});

test('ambiguous address needs correction, even when coordinates coincide', async () => {
  const result = await resolveAddress(input, options({ ...sample, total: 2, items: [sample.items[0], { ...sample.items[0], id: 'other-building' }] }));
  assert.match(result.reason, /Meerdere/);
});

test('provider failure never invents coordinates', async () => {
  await assert.rejects(resolveAddress(input, { ...options(), fetchFn: async () => { throw new Error('offline'); } }), e => e.code === 'PROVIDER_UNAVAILABLE');
  const missing = structuredClone(sample);
  delete missing.items[0].addressPosition;
  assert.ok((await resolveAddress(input, options(missing))).reason);
});

test('NL and BE caches cannot collide; BE never reads legacy NL keys', async () => {
  const cache = new Map();
  const geocodeCache = { get: k => cache.get(k), set: (k, v) => cache.set(k, v) };
  cache.set(input.address.toLowerCase(), {lat: 52, lng: 5});
  let calls = 0;
  const opts = { ...options(), geocodeCache, fetchFn: async () => { calls++; return Response.json(sample); } };
  const first = await resolveAddress(input, opts);
  const second = await resolveAddress(input, opts);
  assert.equal(first.address.coordinates.lng, 3.710822599291759);
  assert.deepEqual(second, first);
  assert.equal(calls, 1);
  assert.equal(cache.size, 2);
});

test('street, municipality, postcode and box must all match; pagination fails closed', async () => {
  for (const address of [input.address.replace('Gent', 'Brugge'), input.address.replace('9000', '8000'), input.address.replace('Koningin', 'Koning'), input.address.replace('1,', '1 bus 2,')]) {
    assert.ok((await resolveAddress({ ...input, address }, options())).reason, address);
  }
  assert.ok((await resolveAddress(input, options({ ...sample, totalPages: 2, total: 251 }))).reason);
});
