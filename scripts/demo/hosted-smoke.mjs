import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';

const base = process.env.E2E_BASE_URL;
const passwordFile = process.env.E2E_DEMO_PASSWORD_FILE;
if (!base?.startsWith('https://') || !passwordFile)
  throw new Error('Set E2E_BASE_URL=https://... and E2E_DEMO_PASSWORD_FILE to a private file.');
let cookie = '';
async function request(path, body) {
  const response = await fetch(`${base}${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    redirect: 'error',
    headers: {
      Accept: 'application/json',
      Origin: base,
      'X-Qweon-Client': 'web',
      ...(cookie ? { Cookie: cookie } : {}),
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(120000),
  });
  const text = await response.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    data = null;
  }
  if (response.status >= 500)
    throw new Error(`${path}: HTTP ${response.status} ${data?.detail?.code ?? ''}`);
  return { response, data };
}
const health = await request('/health');
assert.equal(health.response.status, 200);
assert.ok(health.data);
assert.equal((await request('/api/auth/me')).response.status, 401);
const login = await request('/api/auth/login', {
  email: 'demo.belgie@example.com',
  password: (await readFile(passwordFile, 'utf8')).trim(),
});
assert.equal(login.response.status, 200);
const cookies = login.response.headers.getSetCookie();
assert.ok(cookies.some((c) => /secure/i.test(c) && /httponly/i.test(c)));
cookie = cookies.map((c) => c.split(';')[0]).join('; ');
const me = (await request('/api/auth/me')).data;
assert.ok(me.demo?.days.practice);
assert.equal(me.role, 'org_admin');
assert.equal((await request('/api/platform/organisations')).response.status, 403);
const fleet = (await request('/api/fleet')).data;
assert.equal(fleet.vehicles.filter((v) => v.active).length, 6);
const day = me.demo.days.practice;
const orders = (await request(`/api/orders?date=${day}`)).data.orders;
assert.equal(orders.length, 60);
const report = {
  checkedAt: new Date().toISOString(),
  authenticated: true,
  scenario: me.demo.scenarioId,
  orders: 60,
  vehicles: 6,
  measurements: [],
};
if (process.argv.includes('--calculate')) {
  const current = await request(`/api/planning/${day}/proposal`);
  assert.ok(
    current.response.status === 404 || current.data.status === 'draft',
    'Do not overwrite a released day; prepare the demo explicitly.',
  );
  const byId = new Map(orders.map((o) => [o.id, o]));
  for (let run = 1; run <= 5; run++) {
    const start = performance.now();
    const result = await request(`/api/planning/${day}/proposal`, {
      vehicleIds: fleet.vehicles.filter((v) => v.active).map((v) => v.id),
      dimensions: ['weightKg', 'volumeLiters'],
      roundMode: 'single_depot_round',
    });
    assert.equal(result.response.status, 201);
    const elapsedMs = Math.round(performance.now() - start);
    const proposal = result.data;
    assert.equal(proposal.unassigned.length, 0);
    assert.equal(proposal.routes.length, 6);
    const assigned = new Map();
    let tasks = 0;
    for (const route of proposal.routes) {
      let weight = 0;
      let volume = 0;
      const aboard = new Set();
      assert.ok(route.geometry?.coordinates.length > 2);
      for (const stop of route.stops) {
        const order = byId.get(stop.orderId);
        assert.ok(order);
        const direction = stop.kind === 'pickup' ? 1 : -1;
        if (direction === 1) {
          assert.ok(!assigned.has(order.id));
          assigned.set(order.id, route.vehicleId);
          aboard.add(order.id);
        } else {
          assert.equal(assigned.get(order.id), route.vehicleId);
          assert.ok(aboard.delete(order.id));
        }
        weight += direction * order.weightKg;
        volume += direction * Math.round(order.volumeM3 * 1000);
        assert.ok(weight >= 0 && weight <= route.capacity.weightKg);
        assert.ok(volume >= 0 && volume <= route.capacity.volumeLiters);
        assert.equal(stop.load.weightKg, weight);
        assert.equal(stop.load.volumeLiters, volume);
        assert.equal(stop.remaining.weightKg, route.capacity.weightKg - weight);
        assert.equal(stop.remaining.volumeLiters, route.capacity.volumeLiters - volume);
        tasks++;
      }
      assert.equal(weight, 0);
      assert.equal(volume, 0);
      assert.equal(aboard.size, 0);
    }
    assert.equal(tasks, 120);
    assert.equal(assigned.size, 60);
    report.measurements.push({
      run,
      elapsedMs,
      tasks,
      routes: 6,
      unassigned: 0,
      targetMet: elapsedMs <= 30000,
    });
  }
  assert.ok(
    report.measurements.every((m) => m.targetMet),
    'Hosted 30 second target exceeded',
  );
}
if (process.env.E2E_REPORT_FILE)
  await writeFile(process.env.E2E_REPORT_FILE, JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify(report));
