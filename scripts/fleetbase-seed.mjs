#!/usr/bin/env node
/**
 * Local Qweon fixtures through the normal FleetOps v0.6.68 public API.
 * Node >=24 (native TypeScript stripping for the existing fixture module).
 * Default: print plan only. Mutations require --apply. See fleetbase-seed.md.
 */
import { createHash } from 'node:crypto';
import { readFile, writeFile, rename, open, unlink } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { demoOrders, demoVehicles } from '../legacy/src/domain/demo.ts';

const SEED = 'qweon-nl-v1';
const directory = dirname(fileURLToPath(import.meta.url));
const statePath = join(directory, '../data/fleetbase/seed-state.json');
const lockPath = `${statePath}.lock`;
const args = new Set(process.argv.slice(2));
const acceptedArgs = new Set(['--apply', '--verify', '--help']);
const routeSpecs = [
  { key: 'rit-01', vehicle: 0, stops: [[0, 'pickup'], [3, 'pickup'], [3, 'delivery'], [5, 'pickup'], [5, 'delivery'], [0, 'delivery']], shipments: [0, 3, 5] },
  { key: 'rit-02', vehicle: 1, stops: [[1, 'pickup'], [1, 'delivery'], [2, 'pickup'], [2, 'delivery'], [4, 'pickup'], [4, 'delivery']], shipments: [1, 2, 4] },
];

function check(condition, message) {
  if (!condition) throw new Error(message);
}

function fixtureMeta(extra = {}) {
  return { qweon_seed: SEED, fixture: true, ...extra };
}

function fixtureId(key) {
  return `QWEON-SEED-${key.toUpperCase()}`;
}

function publicId(resource, prefix) {
  const id = resource?.id;
  check(typeof id === 'string' && id.startsWith(`${prefix}_`), `Verwacht een openbaar ${prefix}-ID in de API-response.`);
  return id;
}

function unwrap(body) {
  return body && typeof body === 'object' && 'data' in body ? body.data : body;
}

function isPng(value) {
  if (typeof value !== 'string' || value.length < 64) return false;
  return Buffer.from(value, 'base64').subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
}

function verifyOrder(order, spec, places) {
  publicId(order, 'order');
  check(order.meta?.qweon_seed === SEED, 'Order hoort niet bij deze fixture-set.');
  check(order.status === 'created' && order.dispatched === false, 'Fixtureorder is niet meer ongedispatcht in status created.');
  check(isPng(order.tracking_number?.qr_code) && isPng(order.tracking_number?.barcode), 'Order mist de door Fleetbase gegenereerde QR/barcode-PNG.');
  const payload = order.payload;
  check(payload && !payload.pickup?.id && !payload.dropoff?.id, 'Order is geen pure multi-waypointorder.');
  check(Array.isArray(payload.waypoints) && payload.waypoints.length === spec.stops.length, 'Onverwacht aantal opgeslagen waypoints.');
  for (const [index, [shipment, kind]] of spec.stops.entries()) {
    const waypoint = payload.waypoints[index];
    check(waypoint.id === places[`${shipment}-${kind}`].id, `Waypoint ${index + 1} verwijst niet naar de bedoelde plaats.`);
    check(waypoint.type === (kind === 'pickup' ? 'pickup' : 'dropoff'), `Waypoint ${index + 1} heeft een verkeerd stoptype.`);
    check(Boolean(waypoint.customer?.name), `Waypoint ${index + 1} mist de gekoppelde klant.`);
  }
  check(Array.isArray(payload.entities) && payload.entities.length === spec.shipments.length, 'Onverwacht aantal opgeslagen payload-items.');
  for (const shipment of spec.shipments) {
    const expected = demoOrders[shipment];
    const entity = payload.entities.find((item) => item.internal_id === fixtureId(expected.id));
    check(entity?.destination === places[`${shipment}-delivery`].id, `Bestemming van ${expected.id} is niet correct gekoppeld.`);
    check(Number(entity.weight) === expected.weightKg, `Gewicht van ${expected.id} wijkt af.`);
    check(Number(entity.meta?.load_meters) === expected.loadMeters, `Laadmeters van ${expected.id} ontbreken in metadata.`);
    check(isPng(entity.tracking_number?.qr_code) && isPng(entity.tracking_number?.barcode), `Payload-item ${expected.id} mist eigen Fleetbase-labels.`);
  }
}

async function main() {
  check([...args].every((arg) => acceptedArgs.has(arg)), 'Gebruik --help, --apply of --verify.');
  check(!(args.has('--apply') && args.has('--verify')), 'Kies --apply of --verify.');
  if (args.has('--help')) {
    console.log('node scripts/fleetbase-seed.mjs [--apply | --verify]\nZonder argumenten: uitsluitend een plan. Zie scripts/fleetbase-seed.md.');
    return;
  }
  if (!args.has('--apply') && !args.has('--verify')) {
    console.log(JSON.stringify({
      mode: 'plan-only', seed: SEED,
      create: { drivers: 2, vehicles: 2, customerContacts: 12, places: 12, multiWaypointOrders: 2, entities: 6 },
      routes: routeSpecs.map((spec) => ({ key: spec.key, stops: spec.stops.length, entities: spec.shipments.length })),
      status: 'created', dispatch: false, driverCredentials: false,
      coordinates: 'Bestaande handmatig gekozen Nederlandse fixturepunten; geen geverifieerde afleveradressen.',
      loadMeters: 'Metadata, geen native Fleetbase-capaciteitsrestrictie.',
    }, null, 2));
    return;
  }

  const base = new URL(process.env.FLEETBASE_API_URL || 'http://127.0.0.1:8000/v1/');
  check(['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname), 'Dit seedscript werkt uitsluitend tegen een lokale loopback-API.');
  check(['http:', 'https:'].includes(base.protocol) && !base.username && !base.password && !base.search && !base.hash, 'Ongeldige lokale API-URL.');
  check(/\/v1\/?$/.test(base.pathname), 'FLEETBASE_API_URL moet eindigen op /v1/.');
  base.pathname = `${base.pathname.replace(/\/$/, '')}/`;
  const tokenFile = process.env.FLEETBASE_API_TOKEN_FILE || (process.env.FLEETBASE_API_TOKEN ? null : join(directory, '../data/fleetbase/api-key.txt'));
  check(!(tokenFile && process.env.FLEETBASE_API_TOKEN), 'Gebruik precies één tokenbron.');
  const token = (tokenFile ? await readFile(tokenFile, 'utf8') : process.env.FLEETBASE_API_TOKEN || '').trim();
  check(token.startsWith('flb_'), 'Een Fleetbase API-key is vereist; een console-/Sanctum-token volstaat niet voor POST /v1/orders.');
  const credentialFingerprint = createHash('sha256').update(token).digest('hex');
  const defaultState = { version: 1, seed: SEED, baseUrl: base.href, credentialFingerprint, records: {} };
  let state;
  const loadState = async () => {
    try { state = JSON.parse(await readFile(statePath, 'utf8')); }
    catch (error) { if (error.code !== 'ENOENT') throw error; state = defaultState; }
    check(state.version === 1 && state.seed === SEED && state.baseUrl === base.href && state.credentialFingerprint === credentialFingerprint,
      'Het lokale seedjournaal hoort bij een andere API of key. Beoordeel het bestaande journaal voordat je verdergaat.');
  };

  const request = async (method, path, body) => {
    const url = new URL(path, base);
    check(url.origin === base.origin && url.pathname.startsWith(base.pathname), 'API-pad verlaat de lokale scope.');
    const response = await fetch(url, {
      method, redirect: 'error', signal: AbortSignal.timeout(210000),
      headers: { Accept: 'application/json', Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    let data;
    try { data = await response.json(); }
    catch { throw new Error(`${method} ${path}: geen JSON-response (HTTP ${response.status}).`); }
    if (!response.ok) {
      const fields = data?.errors && typeof data.errors === 'object' ? Object.keys(data.errors).join(', ') : '';
      throw new Error(`${method} ${path}: HTTP ${response.status}${fields ? `; validatievelden: ${fields}` : ''}. Response-inhoud is niet gelogd.`);
    }
    return unwrap(data);
  };
  const persist = async () => {
    await writeFile(`${statePath}.tmp`, `${JSON.stringify(state, null, 2)}\n`, { mode: 0o600 });
    await rename(`${statePath}.tmp`, statePath);
  };
  const obtain = async (key, endpoint, body, prefix) => {
    const saved = state.records[key];
    if (saved?.status === 'pending') throw new Error(`Onzekere eerdere POST voor ${key}. Controleer de lokale API/database; niet automatisch opnieuw aanmaken. Journaal: ${statePath}`);
    if (saved?.id) {
      const resource = await request('GET', `${endpoint}/${encodeURIComponent(saved.id)}`);
      check(publicId(resource, prefix) === saved.id && resource.meta?.qweon_seed === SEED, `Opgeslagen ${key} hoort niet bij deze fixture-set.`);
      return resource;
    }
    check(args.has('--apply'), `Geen opgeslagen ${key}; voer eerst bewust --apply uit.`);
    // Persist before POST: even a lost response cannot cause an automatic duplicate.
    state.records[key] = { status: 'pending', endpoint, internalId: body.internal_id ?? null };
    await persist();
    const resource = await request('POST', endpoint, body);
    const id = publicId(resource, prefix);
    state.records[key] = { status: 'created', endpoint, id, internalId: body.internal_id ?? null };
    await persist();
    console.log(`Aangemaakt: ${key} (${id})`);
    return resource;
  };

  let lock;
  try {
    // GET transport proves authentication/config availability before the first POST.
    const config = await request('GET', 'order-configs/transport');
    check(config?.key === 'transport', 'De organisatie mist een transport-orderconfiguratie. Bootstrap die eerst.');
    if (args.has('--apply')) {
      lock = await open(lockPath, 'wx', 0o600);
      await lock.writeFile(`${process.pid}\n`);
    }
    // Read only after acquiring the lock: another process may have completed
    // during the config preflight, so an earlier snapshot could create duplicates.
    await loadState();
    if (args.has('--apply')) await persist();
    const drivers = [];
    const vehicles = [];
    for (const [index, fixture] of demoVehicles.entries()) {
      drivers.push(await obtain(`driver-${index + 1}`, 'drivers', {
        internal_id: fixtureId(`driver-${index + 1}`), name: `Qweon testchauffeur ${index + 1}`,
        email: null, phone: null, timezone: 'Europe/Amsterdam', country: 'NL', city: 'Utrecht',
        online: false, status: 'available', meta: fixtureMeta(),
      }, 'driver'));
      vehicles.push(await obtain(`vehicle-${index + 1}`, 'vehicles', {
        internal_id: fixtureId(`vehicle-${index + 1}`), name: fixture.name,
        make: index === 0 ? 'Mercedes-Benz' : 'Ford', model: index === 0 ? 'Sprinter' : 'Transit',
        type: 'van', body_type: 'van', measurement_system: 'metric', currency: 'EUR',
        payload_capacity: fixture.capacityKg, online: false, status: 'available',
        driver: drivers[index].id,
        meta: fixtureMeta({ capacity_kg: fixture.capacityKg, capacity_load_meters: fixture.capacityLdm }),
      }, 'vehicle'));
    }
    const places = {};
    const contacts = {};
    for (const [index, shipment] of demoOrders.entries()) {
      for (const kind of ['pickup', 'delivery']) {
        const address = shipment[kind];
        const key = `${index}-${kind}`;
        const coordinates = address.coordinates;
        check(Number.isFinite(coordinates?.lat) && Number.isFinite(coordinates?.lng), `Fixture ${key} mist coördinaten.`);
        contacts[key] = await obtain(`contact-${key}`, 'contacts', {
          internal_id: fixtureId(`contact-${key}`), name: `Qweon test · ${address.name}`,
          type: 'customer', email: null, phone: null, meta: fixtureMeta(),
        }, 'contact');
        const [street1, city] = address.address.split(',').map((part) => part.trim());
        check(street1 && city, `Fixture ${key} mist een Nederlandse adresregel/stad.`);
        places[key] = await obtain(`place-${key}`, 'places', {
          name: `Qweon test · ${address.name}`, street1, city, country: 'NL',
          latitude: coordinates.lat, longitude: coordinates.lng, owner: contacts[key].id,
          meta: fixtureMeta({ coordinate_source: 'legacy/src/domain/demo.ts; handmatig fixturepunt, niet gegeocodeerd' }),
        }, 'place');
      }
    }
    for (const spec of routeSpecs) {
      const order = await obtain(spec.key, 'orders', {
        internal_id: fixtureId(spec.key), type: 'transport', order_config: config.id,
        status: 'created', dispatch: false, pod_required: false,
        driver: drivers[spec.vehicle].id, vehicle: vehicles[spec.vehicle].id,
        notes: 'Lokale Qweon testorder. Fictieve ladingen en fixturelocaties; niet uitvoeren of dispatchen.',
        meta: fixtureMeta({ load_meters_are_metadata_only: true }),
        payload: {
          // No separate pickup/dropoff keys: FleetOps shows the multi-drop avatar stack.
          waypoints: spec.stops.map(([shipment, kind]) => ({
            id: places[`${shipment}-${kind}`].id,
            type: kind === 'pickup' ? 'pickup' : 'dropoff',
            customer_id: contacts[`${shipment}-${kind}`].id,
            customer_type: 'fleetops:contact',
          })),
          entities: spec.shipments.map((index) => ({
            internal_id: fixtureId(demoOrders[index].id), name: demoOrders[index].reference,
            type: 'parcel', description: `Fictieve testlading ${demoOrders[index].id}`,
            destination: places[`${index}-delivery`].id,
            weight: demoOrders[index].weightKg, weight_unit: 'kg', currency: 'EUR',
            meta: fixtureMeta({ load_meters: demoOrders[index].loadMeters, source_order_id: demoOrders[index].id,
              pickup_place_public_id: places[`${index}-pickup`].id }),
          })),
        },
      }, 'order');
      // Read back persisted records through the same public API, not the fixture input.
      const persisted = await request('GET', `orders/${encodeURIComponent(order.id)}`);
      verifyOrder(persisted, spec, places);
      console.log(`Geverifieerd: ${spec.key} (${order.id}); 6 stops, 3 bestemmingen met lading, echte QR/barcodes, geen dispatch.`);
      console.log(`Consolepad: /console/fleet-ops/${order.id}`);
    }
    console.log(`Gereed. Journaal bevat uitsluitend IDs en een keyvingerafdruk: ${statePath}`);
  } finally {
    if (lock) { await lock.close(); await unlink(lockPath); }
  }
}

main().catch((error) => {
  console.error(`Seed gestopt: ${error instanceof Error ? error.message : 'onbekende fout'}`);
  process.exitCode = 1;
});
