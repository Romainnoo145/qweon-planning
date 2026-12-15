// Bewaking van de toegangsregels tegen de draaiende API (taak 13, punt 2):
//   - iedere route in het access-policy-manifest is voor iemand zonder sessie dicht (401),
//     behalve de openbare;
//   - rollen: een chauffeurssessie komt niet bij planner- en beheerroutes, een planner niet bij
//     teambeheer of platformbeheer, en omgekeerd;
//   - organisatie B krijgt 404 op gegevens van organisatie A.
// Het manifest is de bron: een nieuwe route zonder regel laat de pytest-test (test_access_policy)
// al falen; deze test controleert dat de draaiende API zich eraan houdt.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  type APIRequestContext,
  expect,
  request as playwrightRequest,
  test,
} from '@playwright/test';

import { createOrganisation, latestLink, tomorrow, uniqueTag } from './support';

const API = process.env.E2E_API_URL ?? 'http://127.0.0.1:8200';
const WEB = process.env.E2E_BASE_URL ?? 'http://localhost:5280';
const PASSWORD = 'e2e-Wachtwoord-2026!';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

interface Rule {
  method: string;
  path: string;
  policy: string;
}
const manifest = JSON.parse(
  readFileSync(path.join(root, 'apps/api/access-policy-manifest.json'), 'utf8'),
) as Rule[];

const ZERO = '00000000-0000-0000-0000-000000000000';
/** Vult padparameters in met een niet-bestaand id of een geldige dag. */
function concrete(route: string): string {
  return route
    .replace('{day}', tomorrow())
    .replace('{kind}', 'pickup')
    .replace(/\{[a-z_]+\}/g, ZERO);
}

/** Web-sessie voor een organisatiegebruiker (cookie in de context, CSRF-header meegestuurd). */
async function webSession(email: string): Promise<APIRequestContext> {
  const context = await playwrightRequest.newContext({
    baseURL: WEB,
    extraHTTPHeaders: { 'X-Qweon-Client': 'web' },
  });
  const login = await context.post('/api/auth/login', { data: { email, password: PASSWORD } });
  expect(login.status(), `inloggen ${email}`).toBe(200);
  return context;
}

async function activateByApi(email: string, name: string) {
  const link = await latestLink(email, '/uitnodiging#token=');
  const token = new URL(link).hash.replace('#token=', '');
  const context = await playwrightRequest.newContext({
    baseURL: WEB,
    extraHTTPHeaders: { 'X-Qweon-Client': 'web' },
  });
  const accepted = await context.post('/api/auth/invitations/accept', {
    data: { token, name, password: PASSWORD },
  });
  expect(accepted.status(), `activeren ${email}`).toBeLessThan(300);
  await context.dispose();
}

const tag = uniqueTag();
const adminA = `a-${tag}@e2e.example.com`;
const adminB = `b-${tag}@e2e.example.com`;
const driverA = `ca-${tag}@e2e.example.com`;

test.describe.configure({ mode: 'serial' });

let a: APIRequestContext;
let b: APIRequestContext;
let driver: APIRequestContext;
let orderA = '';
let vehicleA = '';

test.beforeAll(async () => {
  await createOrganisation(`Toegang A ${tag}`, adminA);
  await createOrganisation(`Toegang B ${tag}`, adminB);
  await activateByApi(adminA, 'Beheer A');
  await activateByApi(adminB, 'Beheer B');
  a = await webSession(adminA);
  b = await webSession(adminB);

  const createdDriver = await a.post('/api/fleet/drivers', {
    data: { name: 'Chauffeur A', email: driverA, active: true, appAccess: true },
  });
  expect(createdDriver.status()).toBe(201);
  const password = ((await createdDriver.json()) as { initialPassword: string }).initialPassword;
  const vehicle = await a.post('/api/fleet/vehicles', { data: { name: 'Bus A', capacityKg: 900 } });
  vehicleA = ((await vehicle.json()) as { id: string }).id;
  const order = await a.post('/api/orders', {
    data: {
      date: tomorrow(),
      id: `A-${tag}`,
      weightKg: 10,
      pickup: { address: 'Oudegracht 40, Utrecht', coordinates: { lat: 52.09, lng: 5.12 } },
      delivery: { address: 'Neude 11, Utrecht', coordinates: { lat: 52.09, lng: 5.11 } },
    },
  });
  expect(order.status()).toBe(201);
  orderA = ((await order.json()) as { id: string }).id;

  const login = await (
    await playwrightRequest.newContext()
  ).post(`${API}/api/driver/login`, {
    data: { email: driverA, password },
  });
  expect(login.status()).toBe(200);
  const { token } = (await login.json()) as { token: string };
  driver = await playwrightRequest.newContext({
    baseURL: API,
    extraHTTPHeaders: { Authorization: `Bearer ${token}` },
  });
});

test.afterAll(async () => {
  await Promise.all([a?.dispose(), b?.dispose(), driver?.dispose()]);
});

test('iedere niet-openbare route is dicht zonder sessie', async () => {
  const anonymous = await playwrightRequest.newContext({ baseURL: API });
  const open: string[] = [];
  for (const rule of manifest.filter((entry) => entry.policy !== 'public')) {
    const response = await anonymous.fetch(concrete(rule.path), {
      method: rule.method,
      data: rule.method === 'GET' ? undefined : {},
    });
    if (response.status() !== 401) open.push(`${rule.method} ${rule.path}: ${response.status()}`);
  }
  await anonymous.dispose();
  expect(open).toEqual([]);
});

test('een chauffeur komt niet bij planner-, team- of platformroutes', async () => {
  const leaks: string[] = [];
  for (const rule of manifest.filter((entry) => entry.policy.startsWith('roles:'))) {
    if (rule.policy.split(':')[1]!.split(',').includes('driver')) continue;
    const response = await driver.fetch(concrete(rule.path), {
      method: rule.method,
      data: rule.method === 'GET' ? undefined : {},
    });
    if (![401, 403].includes(response.status())) {
      leaks.push(`${rule.method} ${rule.path}: ${response.status()}`);
    }
  }
  expect(leaks).toEqual([]);
});

test('een beheerder komt niet bij chauffeurs- of platformroutes', async () => {
  const leaks: string[] = [];
  for (const rule of manifest.filter((entry) => entry.policy.startsWith('roles:'))) {
    const roles = rule.policy.split(':')[1]!.split(',');
    if (roles.includes('org_admin')) continue;
    const response = await a.fetch(concrete(rule.path), {
      method: rule.method,
      data: rule.method === 'GET' ? undefined : {},
    });
    if (![401, 403].includes(response.status())) {
      leaks.push(`${rule.method} ${rule.path}: ${response.status()}`);
    }
  }
  expect(leaks).toEqual([]);
});

test('organisatie B ziet en wijzigt niets van organisatie A', async () => {
  expect((await b.get(`/api/orders/${orderA}`)).status()).toBe(404);
  expect(
    (await b.patch(`/api/orders/${orderA}`, { data: { revision: 1, weightKg: 1 } })).status(),
  ).toBe(404);
  expect((await b.post(`/api/orders/${orderA}/cancel`, { data: { revision: 1 } })).status()).toBe(
    404,
  );
  expect(
    (
      await b.put(`/api/fleet/vehicles/${vehicleA}`, {
        data: { name: 'x', capacityKg: 1, revision: 1 },
      })
    ).status(),
  ).toBe(404);
  const list = (await (await b.get(`/api/orders?date=${tomorrow()}`)).json()) as {
    orders: Array<{ id: string }>;
  };
  expect(list.orders.map((order) => order.id)).not.toContain(orderA);
  const fleet = (await (await b.get('/api/fleet')).json()) as { vehicles: Array<{ id: string }> };
  expect(fleet.vehicles.map((vehicle) => vehicle.id)).not.toContain(vehicleA);
});

test('een websessie kan de chauffeurs-API niet gebruiken', async () => {
  const response = await a.get('/api/driver/trips/today');
  expect([401, 403]).toContain(response.status());
});
