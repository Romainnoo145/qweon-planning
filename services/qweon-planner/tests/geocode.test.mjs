import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { resolveAddress } from '../src/providers.ts';
import { openGeocodeCache } from '../src/geocode-cache.ts';

const doc = (over = {}) => ({ weergavenaam: 'Damrak 1, 1012LG Amsterdam', straatnaam: 'Damrak', huisnummer: 1, postcode: '1012LG', woonplaatsnaam: 'Amsterdam', centroide_ll: 'POINT(4.89803846 52.37714446)', ...over });
function pdok(docs, calls = []) {
  return async (url, init) => { calls.push({ url: new URL(url), init }); return Response.json({ response: { numFound: docs.length, docs } }); };
}
function memoryCache() {
  const map = new Map();
  return { map, get: (k) => map.get(k)?.value, set: (k, value, source) => map.set(k, { value, source }) };
}

test('PDOK hit: exact postcode + huisnummer match resolves, is cached and sends an identifying User-Agent', async () => {
  const calls = [], cache = memoryCache();
  const result = await resolveAddress({ name: 'Klant', address: 'Damrak 1, 1012 LG Amsterdam' }, { fetchFn: pdok([doc()], calls), geocodeCache: cache, pdokUrl: 'http://pdok.test/v3_1' });
  assert.deepEqual(result, { address: { name: 'Klant', address: 'Damrak 1, 1012 LG Amsterdam', coordinates: { lng: 4.89803846, lat: 52.37714446 } } });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url.origin + calls[0].url.pathname, 'http://pdok.test/v3_1/free');
  assert.deepEqual(calls[0].url.searchParams.getAll('fq'), ['type:adres', 'huisnummer:1', 'postcode:1012LG']);
  assert.match(calls[0].init.headers['User-Agent'], /^Qweon-planner\//);
  assert.equal(cache.map.get('NL:pdok-v3_1:damrak 1, 1012 lg amsterdam').source, 'pdok-locatieserver');
  // Second lookup comes from the cache, not from PDOK.
  const again = await resolveAddress({ address: '  Damrak 1,  1012 LG   Amsterdam ' }, { fetchFn: pdok([], calls), geocodeCache: cache });
  assert.deepEqual(again.address.coordinates, { lng: 4.89803846, lat: 52.37714446 });
  assert.equal(calls.length, 1);
});

test('PDOK no hit asks for a correction', async () => {
  const cache = memoryCache();
  const result = await resolveAddress({ address: 'Damrak 1, 1012 LG Amsterdam' }, { fetchFn: pdok([]), geocodeCache: cache });
  assert.match(result.reason, /Geen Nederlands adres gevonden/);
  assert.equal(cache.map.size, 0);
});

test('PDOK returning another city or postcode is a mismatch that needs correction', async () => {
  // Live PDOK answers "Oudegracht 100, Utrecht" with Alkmaar as top hit.
  const alkmaar = doc({ weergavenaam: 'Oudegracht 100, 1811CM Alkmaar', straatnaam: 'Oudegracht', huisnummer: 100, postcode: '1811CM', woonplaatsnaam: 'Alkmaar', centroide_ll: 'POINT(4.748706 52.6287269)' });
  const byCity = await resolveAddress({ address: 'Oudegracht 100, Utrecht' }, { fetchFn: pdok([alkmaar]) });
  assert.match(byCity.reason, /ander adres.*Alkmaar/);
  const byPostcode = await resolveAddress({ address: 'Oudegracht 100, 3511 AR Utrecht' }, { fetchFn: pdok([alkmaar]) });
  assert.match(byPostcode.reason, /ander adres/);
  const otherStreet = await resolveAddress({ address: 'Nietbestaandestraat 1, Amsterdam' }, { fetchFn: pdok([doc()]) });
  assert.match(otherStreet.reason, /ander adres/);
});

test('several plausible candidates are ambiguous', async () => {
  const letters = ['A', 'B'].map((huisletter) => doc({ weergavenaam: `Damrak 1${huisletter}, 1012LG Amsterdam`, huisletter }));
  const result = await resolveAddress({ address: 'Damrak 1, 1012LG Amsterdam' }, { fetchFn: pdok(letters) });
  assert.match(result.reason, /Meerdere adressen.*Damrak 1A.*Damrak 1B/);
  const twoPlain = [doc(), doc({ weergavenaam: 'Damrak 1, 1012LG Amsterdam (2)', centroide_ll: 'POINT(4.9 52.38)' })];
  assert.match((await resolveAddress({ address: 'Damrak 1, Amsterdam' }, { fetchFn: pdok(twoPlain) })).reason, /Meerdere/);
  // A typed letter picks the single matching candidate.
  const picked = await resolveAddress({ address: 'Damrak 1B, 1012LG Amsterdam' }, { fetchFn: pdok(letters) });
  assert.ok(picked.address.coordinates);
});

test('non-NL or unparseable addresses are never sent to any service', async () => {
  let called = 0;
  const fetchFn = async () => { called++; throw new Error('must not be called'); };
  for (const address of ['Hauptstraße 5, 10115 Berlin', 'Rue de la Loi 16, 1000 Brussel, België', 'Unter den Linden 1, Berlin, Deutschland', 'ergens in het land', '1012 LG']) {
    const result = await resolveAddress({ address }, { fetchFn });
    assert.match(result.reason, /handmatig|corrigeer/i, address);
  }
  assert.equal(called, 0);
});

test('PDOK outage and invalid answers throw instead of guessing', async () => {
  await assert.rejects(resolveAddress({ address: 'Damrak 1, 1012LG Amsterdam' }, { fetchFn: async () => { throw new Error('offline'); } }), (e) => e.code === 'PROVIDER_UNAVAILABLE');
  await assert.rejects(resolveAddress({ address: 'Damrak 1, 1012LG Amsterdam' }, { fetchFn: pdok([doc({ centroide_ll: 'POINT(13.4 52.5)' })]) }), /ongeldige coördinaten/);
});

test('sqlite geocode cache survives close and reopen', () => {
  const dir = mkdtempSync(join(tmpdir(), 'qweon-geocode-'));
  try {
    const path = join(dir, 'nested', 'geocode.sqlite');
    const first = openGeocodeCache(path);
    first.set('damrak 1, 1012 lg amsterdam', { lat: 52.37714446, lng: 4.89803846 }, 'pdok-locatieserver');
    first.close();
    const second = openGeocodeCache(path);
    assert.deepEqual(second.get('damrak 1, 1012 lg amsterdam'), { lat: 52.37714446, lng: 4.89803846 });
    const entry = second.entry('damrak 1, 1012 lg amsterdam');
    assert.equal(entry.source, 'pdok-locatieserver');
    assert.ok(!Number.isNaN(Date.parse(entry.resolvedAt)));
    assert.equal(second.get('onbekend 1, 1234 ab ergens'), undefined);
    second.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
