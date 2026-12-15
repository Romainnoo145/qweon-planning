// Vult de demo-organisatie via de echte API en CLI, zoals een klant dat zou doen: uitnodigingen
// accepteren, adresboek, chauffeurs en busjes aanmaken, opdrachten importeren, vandaag een
// vrijgegeven planning met voortgang in de chauffeursapp, morgen nog in te plannen.
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { promisify } from 'node:util';

import { DEPOT, DRIVERS, ORGANISATION, PEOPLE, VEHICLES, demoOrders } from './data.mjs';

const execFileAsync = promisify(execFile);

/** Dag in Europe/Amsterdam als JJJJ-MM-DD, `offset` dagen vanaf nu. */
export function amsterdamDay(offset = 0) {
  const moment = new Date(Date.now() + offset * 24 * 60 * 60 * 1000);
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Amsterdam' }).format(moment);
}

/** Mailtekst met quoted-printable of base64 gedecodeerd (zelfde als e2e/tests/support.ts). */
function decodeMail(raw) {
  const split = raw.search(/\r?\n\r?\n/);
  const headers = split === -1 ? '' : raw.slice(0, split);
  const body = split === -1 ? raw : raw.slice(split).trimStart();
  const encoding = /content-transfer-encoding:\s*([\w-]+)/i.exec(headers)?.[1]?.toLowerCase();
  if (encoding === 'base64') return Buffer.from(body.replace(/\s+/g, ''), 'base64').toString();
  if (encoding === 'quoted-printable') {
    const bytes = body
      .replace(/=\r?\n/g, '')
      .replace(/=([0-9A-F]{2})/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
    return Buffer.from(bytes, 'latin1').toString('utf8');
  }
  return body;
}

async function invitationToken(mailUrl, email) {
  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline) {
    const response = await fetch(`${mailUrl}/messages?to=${encodeURIComponent(email)}`);
    for (const message of (await response.json()).reverse()) {
      const token = /\/uitnodiging#token=([\w-]+)/.exec(decodeMail(message.raw))?.[1];
      if (token) return token;
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`Geen uitnodiging voor ${email} binnen 20 s`);
}

/** Kleine API-client; bewaart de sessiecookie (web) of het token (chauffeur). */
function client(apiUrl) {
  let cookie = '';
  let bearer = '';
  async function call(method, path, body, expected = [200, 201, 202, 204]) {
    const headers = { 'content-type': 'application/json', 'x-qweon-client': 'web' };
    if (cookie) headers.cookie = cookie;
    if (bearer) headers.authorization = `Bearer ${bearer}`;
    const response = await fetch(apiUrl + path, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const setCookie = response.headers.getSetCookie();
    if (setCookie.length) cookie = setCookie.map((line) => line.split(';')[0]).join('; ');
    const text = await response.text();
    if (!expected.includes(response.status)) {
      throw new Error(`${method} ${path} gaf ${response.status}: ${text.slice(0, 300)}`);
    }
    return text ? JSON.parse(text) : null;
  }
  return {
    get: (path) => call('GET', path),
    post: (path, body) => call('POST', path, body),
    patch: (path, body) => call('PATCH', path, body),
    useToken(token) {
      bearer = token;
    },
  };
}

/**
 * Richt de demo in. `cli(args)` draait de beheer-CLI tegen de demodatabase.
 * Geeft de inloggegevens van de chauffeurs met app-toegang terug.
 */
export async function seed({ apiUrl, mailUrl, python, apiDir, apiEnv, password, log }) {
  const cli = (args) =>
    execFileAsync(python, ['-m', 'qweon.cli', ...args], { cwd: apiDir, env: apiEnv });
  const accept = async (person) => {
    const token = await invitationToken(mailUrl, person.email);
    await client(apiUrl).post('/api/auth/invitations/accept', {
      token,
      name: person.name,
      password,
    });
  };

  log('accounts: platformbeheer, beheerder en planner');
  await cli([
    'create-platform-admin',
    '--email',
    PEOPLE.platform.email,
    '--name',
    PEOPLE.platform.name,
  ]);
  await accept(PEOPLE.platform);
  await cli([
    'create-organisation',
    '--name',
    ORGANISATION,
    '--admin-email',
    PEOPLE.admin.email,
    '--admin-name',
    PEOPLE.admin.name,
  ]);
  await accept(PEOPLE.admin);

  const admin = client(apiUrl);
  await admin.post('/api/auth/login', { email: PEOPLE.admin.email, password });
  await admin.post('/api/organisation/members', { ...PEOPLE.planner, role: 'planner' });
  await accept(PEOPLE.planner);

  log('adresboek, chauffeurs en busjes');
  const depot = await admin.post('/api/fleet/places', {
    name: DEPOT.name,
    address: DEPOT.address,
    latitude: DEPOT.lat,
    longitude: DEPOT.lng,
    isDefault: true,
  });
  const drivers = [];
  const appLogins = [];
  for (const driver of DRIVERS) {
    const created = await admin.post('/api/fleet/drivers', {
      name: driver.name,
      phone: driver.phone,
      ...(driver.email ? { email: driver.email, appAccess: true } : {}),
    });
    drivers.push(created);
    if (created.initialPassword) {
      appLogins.push({ name: driver.name, email: driver.email, password: created.initialPassword });
    }
  }
  const vehicles = [];
  for (const [index, vehicle] of VEHICLES.entries()) {
    vehicles.push(
      await admin.post('/api/fleet/vehicles', {
        ...vehicle,
        depotId: depot.id,
        returnToDepot: true,
        defaultDriverId: drivers[index].id,
      }),
    );
  }

  const today = amsterdamDay(0);
  const tomorrow = amsterdamDay(1);
  const orders = demoOrders();
  log(`opdrachten: ${orders.today.length} voor vandaag, ${orders.tomorrow.length} voor morgen`);
  await admin.post('/api/orders/imports/commit', { date: today, orders: orders.today });
  await admin.post('/api/orders/imports/commit', { date: tomorrow, orders: orders.tomorrow });
  const listed = await admin.get(`/api/orders?date=${today}`);
  for (const row of listed.orders) {
    const van = vehicles[orders.todayVans[row.externalId] - 1];
    await admin.patch(`/api/orders/${row.id}`, {
      revision: row.revision,
      preferredVehicleId: van.id,
    });
  }

  log('vandaag: planning voor Bus 1 t/m 3 berekenen en vrijgeven');
  const proposal = await admin.post(`/api/planning/${today}/proposal`, {
    vehicleIds: vehicles.slice(0, 3).map((vehicle) => vehicle.id),
  });
  await admin.post(`/api/planning/proposals/${proposal.id}/release`, {
    revision: proposal.revision,
  });

  // Voortgang: Henk heeft er 3 gedaan, Ahmed 5; Joost is nog niet begonnen.
  for (const [login, done] of [
    [appLogins[0], 3],
    [appLogins[1], 5],
  ]) {
    const app = client(apiUrl);
    const session = await app.post('/api/driver/login', {
      email: login.email,
      password: login.password,
    });
    app.useToken(session.token);
    const { trip } = await app.get('/api/driver/trips/today');
    if (!trip) throw new Error(`${login.name} heeft vandaag geen rit`);
    const stops = [...trip.stops].sort((a, b) => a.sequence - b.sequence).slice(0, done);
    for (const stop of stops) {
      await app.post(`/api/driver/stops/${stop.id}/complete`, { idempotencyKey: randomUUID() });
    }
    await app.post('/api/driver/logout');
  }

  return { today, tomorrow, appLogins, extraImport: { date: tomorrow, orders: orders.extra } };
}
