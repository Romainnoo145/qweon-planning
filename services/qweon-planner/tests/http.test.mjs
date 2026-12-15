// HTTP contract (API.md): routes, validation, limits, body size, startup config, outages and logging.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createPlannerServer, MAX_BODY_BYTES } from '../src/app.ts';

const serverFile = fileURLToPath(new URL('../src/server.ts', import.meta.url));
const utrecht = [5.12, 52.09];
const rotterdam = [4.48, 51.92];

function order(id) {
  return { id, pickup: utrecht, delivery: rotterdam, demand: { weightKg: 10 } };
}
function vehicle(id) {
  return { id, capacity: { weightKg: 1000 }, start: utrecht };
}
function plan({ orders = 1, vans = 1 } = {}) {
  return {
    revision: '1',
    date: '2026-09-24',
    dimensions: ['weightKg'],
    orders: Array.from({ length: orders }, (_, i) => order(`O${i + 1}`)),
    vehicles: Array.from({ length: vans }, (_, i) => vehicle(`V${i + 1}`)),
  };
}

/** Starts the app on a free port; `fetchFn` is the (mocked) outbound provider fetch. */
async function withServer(fetchFn, run) {
  const lines = [];
  const server = createPlannerServer({
    osrmUrl: 'http://osrm.test',
    vroomUrl: 'http://vroom.test',
    fetchFn,
    log: (line) => lines.push(JSON.parse(line)),
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    await run(base, lines);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}
const noProvider = async () => {
  throw new Error('provider must not be called');
};
const post = (base, path, body) =>
  fetch(base + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });

test('GET /health answers ok and logs one line without content', async () => {
  await withServer(noProvider, async (base, lines) => {
    const response = await fetch(`${base}/health`);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { status: 'ok' });
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(lines.length, 1);
    assert.deepEqual(Object.keys(lines[0]).sort(), [
      'duration_ms',
      'method',
      'route',
      'status',
      'time',
    ]);
    assert.equal(lines[0].route, '/health');
  });
});

test('unknown route is 404 and wrong method is 405 with Allow', async () => {
  await withServer(noProvider, async (base) => {
    assert.equal((await fetch(`${base}/geheim`)).status, 404);
    const wrong = await fetch(`${base}/plan`);
    assert.equal(wrong.status, 405);
    assert.equal(wrong.headers.get('allow'), 'POST');
  });
});

test('101 orders or 11 vans are refused with a stable code before any provider call', async () => {
  await withServer(noProvider, async (base) => {
    const orders = await post(base, '/plan', plan({ orders: 101 }));
    assert.equal(orders.status, 422);
    const ordersBody = await orders.json();
    assert.equal(ordersBody.code, 'LIMIT_ORDERS');
    assert.match(ordersBody.error, /maximaal 100 opdrachten/);
    assert.equal(ordersBody.routes, undefined);

    const vans = await post(base, '/plan', plan({ vans: 11 }));
    assert.equal(vans.status, 422);
    assert.equal((await vans.json()).code, 'LIMIT_VANS');

    const reorder = await post(base, '/reorder', {
      input: plan({ vans: 11 }),
      proposal: { routes: [] },
      vehicleId: 'V1',
      stopIds: ['x'],
    });
    assert.equal((await reorder.json()).code, 'LIMIT_VANS');
  });
});

test('100 orders and 10 vans are within the limits', async () => {
  let calls = 0;
  const failing = async () => {
    calls++;
    throw new Error('offline');
  };
  await withServer(failing, async (base) => {
    const response = await post(base, '/plan', plan({ orders: 100, vans: 10 }));
    // Passes validation and limits; the (offline) provider then fails as 503.
    assert.equal(response.status, 503);
    assert.ok(calls > 0);
  });
});

test('invalid body returns field paths; invalid JSON is 400', async () => {
  await withServer(noProvider, async (base) => {
    const bad = plan();
    bad.date = '24-09-2026';
    bad.orders[0].pickup = [999, 52];
    const response = await post(base, '/plan', bad);
    assert.equal(response.status, 422);
    const body = await response.json();
    assert.equal(body.code, 'INVALID_INPUT');
    const paths = body.issues.map((issue) => issue.path);
    assert.ok(paths.includes('date'), paths.join());
    assert.ok(paths.includes('orders.0.pickup.0'), paths.join());

    const json = await post(base, '/plan', '{"orders": [');
    assert.equal(json.status, 400);
    assert.equal((await json.json()).code, 'INVALID_JSON');
  });
});

test('a body over 256 kB is refused with 413', async () => {
  await withServer(noProvider, async (base) => {
    const response = await post(
      base,
      '/resolve',
      JSON.stringify({ address: 'x'.repeat(MAX_BODY_BYTES + 10) }),
    );
    assert.equal(response.status, 413);
    assert.equal((await response.json()).code, 'BODY_TOO_LARGE');
  });
});

test('provider outage returns 503 and no route', async () => {
  await withServer(
    async () => {
      throw new Error('offline');
    },
    async (base, lines) => {
      const response = await post(base, '/plan', plan());
      assert.equal(response.status, 503);
      const body = await response.json();
      assert.equal(body.code, 'PROVIDER_UNAVAILABLE');
      assert.equal(body.routes, undefined);
      await new Promise((resolve) => setImmediate(resolve));
      assert.equal(lines.at(-1).error_code, 'PROVIDER_UNAVAILABLE');
    },
  );
});

test('/resolve never sends a foreign address anywhere and never logs the address', async () => {
  await withServer(noProvider, async (base, lines) => {
    const response = await post(base, '/resolve', { address: 'Hauptstraße 5, 10115 Berlin' });
    assert.equal(response.status, 200);
    assert.match((await response.json()).reason, /handmatig/);
    await new Promise((resolve) => setImmediate(resolve));
    assert.doesNotMatch(JSON.stringify(lines), /Hauptstra|Berlin/);
  });
});

test('startup without OSRM_URL or VROOM_URL stops with a clear message', () => {
  const env = { ...process.env };
  delete env.OSRM_URL;
  delete env.VROOM_URL;
  const result = spawnSync(process.execPath, [serverFile], {
    env: { ...env, PORT: '0', GEOCODE_CACHE_PATH: ':memory:' },
    encoding: 'utf8',
    timeout: 10000,
  });
  assert.equal(result.status, 1);
  const fatal = JSON.parse(result.stderr.trim().split('\n').at(-1));
  assert.equal(fatal.event, 'config_invalid');
  assert.match(fatal.message, /OSRM_URL en VROOM_URL ontbreekt/);
});
