import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { PlannedRoute, PlannedStop, Proposal } from '@/features/planning/api';
import { formatClock } from '@/features/planning/model';
import { mockApi, PLANNER, renderApp } from '@/test/render';

// MapLibre draait niet in jsdom; de kaart zelf valt buiten deze tests.
vi.mock('@/features/map/MapCanvas', () => ({ default: () => null }));

const DAY = '2026-09-25';
const PROPOSAL_URL = `/api/planning/${DAY}/proposal`;
const ORDERS_URL = `/api/orders?date=${DAY}`;
const BASE = '/api/planning/proposals/p1';

// Busje van 900 kg: `load` is de lading na de stop, `remaining` de vrije ruimte (900 - load).
// Bewust verschillend, zodat de test ziet welke van de twee op het scherm staat.
function stop(
  id: string,
  kind: PlannedStop['kind'],
  address: string,
  reference: string,
  loadKg = 100,
  packages: number | null = 3,
) {
  return {
    orderStopId: id,
    orderId: `o-${reference}`,
    reference,
    kind,
    name: null,
    address,
    coordinates: { lat: 52.1, lng: 5.1 },
    packages,
    goods: null as string | null,
    load: { weightKg: loadKg },
    remaining: { weightKg: 900 - loadKg },
  } satisfies PlannedStop;
}

const S1 = stop('s1', 'pickup', 'Nijverheidsweg 14, Barneveld', 'SO-1');
const S2 = stop('s2', 'pickup', 'Kanaalweg 72, Utrecht', 'SO-2');
const S3 = stop('s3', 'delivery', 'Europaweg 205, Soesterberg', 'SO-1');

function route(overrides: Partial<PlannedRoute> = {}): PlannedRoute {
  return {
    vehicleId: 'v1',
    vehicleName: 'Bus 1',
    plate: 'VK-218-D',
    vehicleColor: 'petrol',
    driverId: null,
    driverName: null,
    tripId: null,
    capacity: { weightKg: 1000 },
    distanceMeters: 142_630,
    durationSeconds: 4 * 3600 + 8 * 60,
    geometry: null,
    manual: false,
    stops: [S1, S2, S3],
    ...overrides,
  };
}

/** Opdracht SO-1 zoals de API hem geeft: opgehaald in stop s1, afgeleverd in stop s3. */
function orderFixture(overrides: Record<string, unknown> = {}) {
  const place = (kind: 'pickup' | 'delivery', address: string) => ({
    kind,
    name: null,
    address,
    coordinates: { lat: 52.1, lng: 5.1 },
    geocodeStatus: 'resolved',
    geocodeNote: null,
    candidates: null,
  });
  return {
    id: 'o-SO-1',
    externalId: 'SO-1',
    reference: 'SO-1',
    note: 'Code van de poort is 1684',
    date: DAY,
    weightKg: 100,
    volumeM3: null,
    loadMeters: null,
    packages: null,
    preferredVehicleId: null,
    status: 'ready',
    issues: [],
    revision: 1,
    pickup: place('pickup', 'Nijverheidsweg 14, Barneveld'),
    delivery: place('delivery', 'Europaweg 205, Soesterberg'),
    ...overrides,
  };
}

function proposal(overrides: Partial<Proposal> = {}): Proposal {
  return {
    id: 'p1',
    date: DAY,
    status: 'draft',
    revision: 4,
    dimensions: ['weightKg'],
    engine: 'vroom',
    calculatedAt: '2026-09-25T06:00:00Z',
    releasedAt: null,
    routes: [
      route(),
      route({
        vehicleId: 'v2',
        vehicleName: 'Bus 2',
        plate: null,
        driverId: 'd1',
        driverName: 'Henk Bosman',
        stops: [
          stop('s4', 'pickup', 'Ravenswade 54c, Nieuwegein', 'SO-3'),
          stop('s5', 'delivery', 'Laan van Vollenhove 3221, Zeist', 'SO-3'),
        ],
      }),
    ],
    unassigned: [{ orderId: 'o9', reference: 'SO-9', reason: 'Past niet in een busje.' }],
    notPlannable: [],
    ...overrides,
  };
}

const FLEET = {
  places: [],
  vehicles: [
    { id: 'v1', name: 'Bus 1', plate: 'VK-218-D', active: true, defaultDriverId: 'd1' },
    { id: 'v2', name: 'Bus 2', plate: null, active: true, defaultDriverId: null },
    { id: 'v3', name: 'Bus 3', plate: null, active: false, defaultDriverId: null },
  ],
  drivers: [
    { id: 'd1', name: 'Henk Bosman', active: true },
    { id: 'd2', name: 'Sanne de Wit', active: true },
    { id: 'd3', name: 'Oud Personeel', active: false },
  ],
};

const ORDERS = {
  date: DAY,
  counts: { draft: 0, ready: 3, planned: 0, cancelled: 0 },
  orders: [],
};

const NOT_FOUND = {
  status: 404,
  body: { detail: { code: 'PROPOSAL_NOT_FOUND', message: 'Nog geen voorstel.' } },
};

function body(init: RequestInit | undefined): unknown {
  return JSON.parse(String(init?.body));
}

function baseHandlers() {
  return {
    'GET /api/auth/me': () => ({ status: 200, body: PLANNER }),
    'GET /api/fleet': () => ({ status: 200, body: FLEET }),
    [`GET ${ORDERS_URL}`]: () => ({ status: 200, body: ORDERS }),
  };
}

function stopAddresses() {
  const list = screen.getByRole('list', { name: 'Stops van Bus 1' });
  return within(list)
    .getAllByRole('listitem')
    .map((item) => item.textContent ?? '');
}

describe('DagplanningPage', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'matchMedia',
      vi.fn((query: string) => ({
        matches: query.includes('min-width'),
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })),
    );
    // Radix Select gebruikt pointer capture en scrollIntoView; jsdom kent die niet.
    Element.prototype.hasPointerCapture ??= () => false;
    Element.prototype.releasePointerCapture ??= () => {};
    Element.prototype.scrollIntoView ??= () => {};
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('zonder voorstel kiest de planner busjes en berekent met die busjes', async () => {
    // Arrange
    const user = userEvent.setup();
    const { calls } = mockApi({
      ...baseHandlers(),
      [`GET ${PROPOSAL_URL}`]: () => NOT_FOUND,
      [`POST ${PROPOSAL_URL}`]: () => ({ status: 201, body: proposal() }),
    });
    renderApp(`/dagplanning?datum=${DAY}`);

    // Assert: iedere actieve bus is een aangevinkte keuze; de inactieve bus ontbreekt.
    expect(await screen.findByText('3 opdrachten klaar om te plannen')).toBeInTheDocument();
    const form = await screen.findByRole('form', { name: 'Busjes' });
    const bus1 = within(form).getByRole('checkbox', { name: /Bus 1/ });
    const bus2 = within(form).getByRole('checkbox', { name: /Bus 2/ });
    expect(bus1).toBeChecked();
    expect(bus2).toBeChecked();
    expect(within(form).queryByRole('checkbox', { name: /Bus 3/ })).not.toBeInTheDocument();
    expect(form).toHaveTextContent('Henk Bosman');
    expect(form).toHaveTextContent('Geen chauffeur');
    expect(form).toHaveTextContent('2 van 2 rijden mee');

    // Act
    await user.click(bus2);

    // Assert: uitgezet busje telt niet mee en de knop noemt het aantal.
    expect(bus2).not.toBeChecked();
    expect(form).toHaveTextContent('1 van 2 rijden mee');

    // Act
    await user.click(screen.getByRole('button', { name: 'Voorstel berekenen voor 1 busje' }));

    // Assert
    await waitFor(() =>
      expect(calls.some((call) => call.key === `POST ${PROPOSAL_URL}`)).toBe(true),
    );
    const post = calls.find((call) => call.key === `POST ${PROPOSAL_URL}`);
    expect(body(post?.init)).toEqual({
      vehicleIds: ['v1'],
      dimensions: ['weightKg'],
      roundMode: 'paired',
    });
    expect(await screen.findByRole('list', { name: 'Stops van Bus 1' })).toBeInTheDocument();
    expect(screen.getByText('Voorstel berekend: 2 busjes · 3 opdrachten.')).toBeInTheDocument();
    expect(
      screen.queryByRole('dialog', { name: 'Routevoorstel controleren' }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Bewerken' })).toBeInTheDocument();
  });

  it('plant alleen in de demo als één depotronde', async () => {
    // Arrange: dezelfde organisatie, maar met een actieve demo in de sessie.
    const user = userEvent.setup();
    const demo = {
      scenarioId: 'belgie-v1',
      revision: 1,
      days: { example: DAY, practice: DAY, exceptions: DAY, empty: DAY },
    };
    const { calls } = mockApi({
      ...baseHandlers(),
      'GET /api/auth/me': () => ({ status: 200, body: { ...PLANNER, demo } }),
      [`GET ${PROPOSAL_URL}`]: () => NOT_FOUND,
      [`POST ${PROPOSAL_URL}`]: () => ({ status: 201, body: proposal() }),
    });
    renderApp(`/dagplanning?datum=${DAY}`);
    expect(
      await screen.findByText('De ronde start en eindigt bij het depot.', { exact: false }),
    ).toBeInTheDocument();

    // Act
    await user.click(await screen.findByRole('button', { name: /Voorstel berekenen voor/ }));

    // Assert
    await waitFor(() =>
      expect(calls.some((call) => call.key === `POST ${PROPOSAL_URL}`)).toBe(true),
    );
    const post = calls.find((call) => call.key === `POST ${PROPOSAL_URL}`);
    expect(body(post?.init)).toMatchObject({ roundMode: 'single_depot_round' });
  });

  it('noemt het depot niet buiten de demo', async () => {
    // Arrange
    mockApi({ ...baseHandlers(), [`GET ${PROPOSAL_URL}`]: () => NOT_FOUND });

    // Act
    renderApp(`/dagplanning?datum=${DAY}`);

    // Assert
    expect(
      await screen.findByRole('group', { name: 'Capaciteit controleren' }),
    ).toBeInTheDocument();
    expect(
      screen.queryByText('De ronde start en eindigt bij het depot.', { exact: false }),
    ).toBeNull();
  });

  it('toont een depotconcept direct en opent alleen bij Bewerken het gekozen busje', async () => {
    const user = userEvent.setup();
    const draft = proposal({ roundMode: 'single_depot_round' });
    mockApi({
      ...baseHandlers(),
      [`GET ${PROPOSAL_URL}`]: () => ({ status: 200, body: draft }),
    });
    const view = renderApp(`/dagplanning?datum=${DAY}`);
    expect(await screen.findByRole('list', { name: 'Stops van Bus 1' })).toBeInTheDocument();
    expect(
      screen.queryByRole('dialog', { name: 'Routevoorstel controleren' }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Versleep stop/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: /Chauffeur voor/ })).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Vrijgeven aan chauffeurs' }),
    ).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Volgende bus' }));
    expect(screen.getByRole('list', { name: 'Stops van Bus 2' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Bewerken' }));
    const editor = screen.getByRole('dialog', { name: 'Routevoorstel controleren' });
    expect(within(editor).getByRole('combobox', { name: 'Bus kiezen' })).toHaveTextContent('Bus 2');
    expect(within(editor).getByRole('button', { name: 'Versleep stop 1' })).toBeEnabled();
    expect(within(editor).getByRole('combobox', { name: 'Chauffeur voor Bus 2' })).toBeEnabled();
    await user.click(within(editor).getByRole('button', { name: 'Later verder' }));
    expect(screen.getByRole('list', { name: 'Stops van Bus 2' })).toBeInTheDocument();
    expect(
      screen.queryByRole('dialog', { name: 'Routevoorstel controleren' }),
    ).not.toBeInTheDocument();

    view.unmount();
    renderApp(`/dagplanning?datum=${DAY}`);
    expect(await screen.findByRole('list', { name: 'Stops van Bus 1' })).toBeInTheDocument();
    expect(
      screen.queryByRole('dialog', { name: 'Routevoorstel controleren' }),
    ).not.toBeInTheDocument();
  });

  it('zonder klaarstaande opdrachten verwijst naar Opdrachten', async () => {
    // Arrange
    mockApi({
      ...baseHandlers(),
      [`GET ${ORDERS_URL}`]: () => ({
        status: 200,
        body: { ...ORDERS, counts: { ...ORDERS.counts, ready: 0 } },
      }),
      [`GET ${PROPOSAL_URL}`]: () => NOT_FOUND,
    });

    // Act
    renderApp(`/dagplanning?datum=${DAY}`);

    // Assert
    const link = await screen.findByRole('link', { name: 'Naar opdrachten' });
    expect(link).toHaveAttribute('href', `/opdrachten?datum=${DAY}`);
  });

  it('toont routes, de dienstregeling van het gekozen busje en niet ingeplande opdrachten', async () => {
    // Arrange
    const user = userEvent.setup();
    mockApi({
      ...baseHandlers(),
      [`GET ${PROPOSAL_URL}`]: () => ({ status: 200, body: proposal() }),
    });

    // Act
    renderApp(`/dagplanning?datum=${DAY}`);

    // Assert
    expect(await screen.findByText('2 busjes · 3 opdrachten')).toBeInTheDocument();
    const card = screen.getByRole('region', { name: 'Bus 1' });
    expect(card).toHaveTextContent('142,6 km · Geschatte rijtijd 4 u 08, 3 stops');
    expect(
      within(card).getByText('Geen chauffeur', { selector: '[data-slot="badge"]' }),
    ).toBeInTheDocument();
    const stops = stopAddresses();
    expect(stops).toHaveLength(3);
    expect(stops[0]).toContain('Stop 1, Ophalen: Nijverheidsweg 14, Barneveld');
    // Per stop het aantal stuks van de opdracht (label van de pop-upknop), geen kilo's.
    expect(
      within(card).getByRole('button', { name: 'Stop 1: 3 stuks, inhoud onbekend' }),
    ).toHaveTextContent(/^3$/);
    expect(stops[0]).toContain('100 kg beladen; 800 kg vrij');
    // Twee opdrachten van 3 stuks: de rit telt de stuks één keer (bij ophalen).
    expect(card).toHaveTextContent('3 stops, 6 stuks');
    expect(stops[2]).toContain('Stop 3, Afleveren: Europaweg 205, Soesterberg');
    const unplanned = screen.getByRole('region', { name: /Niet ingepland/ });
    expect(unplanned).toHaveTextContent('SO-9');
    expect(unplanned).toHaveTextContent('Past niet in een busje.');

    // Act
    await user.click(screen.getByRole('combobox', { name: 'Bus kiezen' }));
    await user.click(screen.getByRole('option', { name: /Bus 2/ }));

    // Assert
    expect(screen.getByRole('list', { name: 'Stops van Bus 2' })).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Stops van Bus 1' })).not.toBeInTheDocument();
  });

  it('toont de inhoud van een stop in een pop-up als je op de stuks klikt', async () => {
    // Arrange
    const user = userEvent.setup();
    mockApi({
      ...baseHandlers(),
      [`GET ${ORDERS_URL}`]: () => ({
        status: 200,
        body: { ...ORDERS, orders: [orderFixture({ packages: 3, goods: 'Koffiebonen' })] },
      }),
      [`GET ${PROPOSAL_URL}`]: () => ({
        status: 200,
        body: proposal({
          routes: [
            route({
              stops: [{ ...S1, goods: 'Koffiebonen' }, S2, { ...S3, goods: 'Koffiebonen' }],
            }),
          ],
        }),
      }),
    });
    renderApp(`/dagplanning?datum=${DAY}`);
    const trigger = await screen.findByRole('button', { name: 'Stop 1: 3 stuks koffiebonen' });

    // Act
    await user.click(trigger);

    // Assert: wat het is voorop; de lijst en de kaart blijven eronder staan.
    const popup = await screen.findByRole('dialog', { name: 'Koffiebonen' });
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    expect(popup).toHaveTextContent('3 stuks');
    expect(popup).toHaveTextContent('100 kg');
    // Ophalen en afleveren met hun stopnummer (in de gekleurde cirkel, voorgelezen als tekst).
    expect(popup).toHaveTextContent(/1Ophalen, stop 1\s*Nijverheidsweg 14, Barneveld/);
    expect(popup).toHaveTextContent(/3Afleveren, stop 3\s*Europaweg 205, Soesterberg/);
    expect(popup).toHaveTextContent('Code van de poort is 1684');
    expect(within(popup).queryByRole('list', { name: 'Voortgang' })).not.toBeInTheDocument();
    expect(within(popup).getByRole('link', { name: /Bekijk bij Opdrachten/ })).toHaveAttribute(
      'href',
      `/opdrachten?datum=${DAY}&zoek=SO-1`,
    );
    expect(screen.getByRole('list', { name: 'Stops van Bus 1' })).toBeInTheDocument();

    // Escape sluit hem en zet de focus terug op de stuks.
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: 'Koffiebonen' })).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it('noemt het aantal stuks zonder inhoud als die onbekend is', async () => {
    // Arrange
    mockApi({
      ...baseHandlers(),
      [`GET ${PROPOSAL_URL}`]: () => ({ status: 200, body: proposal() }),
    });

    // Act
    renderApp(`/dagplanning?datum=${DAY}`);

    // Assert: de stop zelf is geen knop meer, alleen de stuks.
    expect(
      await screen.findByRole('button', { name: 'Stop 1: 3 stuks, inhoud onbekend' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Stop 1, Ophalen/ })).not.toBeInTheDocument();
  });

  it('schuift een stop omlaag met het toetsenbord en slaat de volgorde op', async () => {
    // Arrange
    const user = userEvent.setup();
    const reordered = proposal({
      revision: 5,
      routes: [
        route({ stops: [S2, S1, S3], distanceMeters: 150_000, manual: true }),
        ...proposal().routes.slice(1),
      ],
    });
    const { calls } = mockApi({
      ...baseHandlers(),
      [`GET ${PROPOSAL_URL}`]: () => ({ status: 200, body: proposal() }),
      [`POST ${BASE}/reorder`]: () => ({ status: 200, body: reordered }),
    });
    renderApp(`/dagplanning?datum=${DAY}`);
    await user.click(await screen.findByRole('button', { name: 'Bewerken' }));
    const trigger = await screen.findByRole('button', { name: 'Acties voor stop 1' });

    // Act
    trigger.focus();
    await user.keyboard('{Enter}');
    const item = await screen.findByRole('menuitem', { name: 'Stop 1 omlaag' });
    item.focus();
    await user.keyboard('{Enter}');

    // Assert
    await waitFor(() =>
      expect(calls.some((call) => call.key === `POST ${BASE}/reorder`)).toBe(true),
    );
    const post = calls.find((call) => call.key === `POST ${BASE}/reorder`);
    expect(body(post?.init)).toEqual({
      revision: 4,
      vehicleId: 'v1',
      orderStopIds: ['s2', 's1', 's3'],
    });
    await waitFor(() =>
      expect(screen.getByRole('region', { name: 'Bus 1' })).toHaveTextContent('150,0 km'),
    );
    expect(stopAddresses()[0]).toContain('Kanaalweg 72');
    expect(
      await screen.findByText('Volgorde opgeslagen. Bus 1: 150,0 km in 4 u 08.'),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Later verder' }));
    expect(
      screen.queryByRole('dialog', { name: 'Routevoorstel controleren' }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Bus 1' })).toHaveTextContent('150,0 km');
    expect(stopAddresses()[0]).toContain('Kanaalweg 72');
    expect(screen.queryByRole('button', { name: /Acties voor stop/ })).not.toBeInTheDocument();
  });

  it('zet de volgorde terug en toont de melding bij een ongeldige volgorde', async () => {
    // Arrange
    const user = userEvent.setup();
    const message = 'Afleveren kan niet voor ophalen van dezelfde opdracht.';
    mockApi({
      ...baseHandlers(),
      [`GET ${PROPOSAL_URL}`]: () => ({ status: 200, body: proposal() }),
      [`POST ${BASE}/reorder`]: () => ({
        status: 422,
        body: { detail: { code: 'REORDER_INVALID', message } },
      }),
    });
    renderApp(`/dagplanning?datum=${DAY}`);
    await user.click(await screen.findByRole('button', { name: 'Bewerken' }));
    await user.click(await screen.findByRole('button', { name: 'Acties voor stop 3' }));

    // Act
    await user.click(await screen.findByRole('menuitem', { name: 'Stop 3 omhoog' }));

    // Assert
    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    const stops = stopAddresses();
    expect(stops[0]).toContain('Nijverheidsweg 14');
    expect(stops[1]).toContain('Kanaalweg 72');
    expect(stops[2]).toContain('Europaweg 205');
  });

  it('geeft pas vrij met een chauffeur per route en stuurt de revisie mee', async () => {
    // Arrange
    const user = userEvent.setup();
    const withDriver = proposal({
      revision: 5,
      routes: [
        route({ driverId: 'd2', driverName: 'Sanne de Wit' }),
        ...proposal().routes.slice(1),
      ],
    });
    const releasedAt = '2026-09-25T12:05:00Z';
    const released = { ...withDriver, status: 'released', revision: 6, releasedAt };
    const { calls } = mockApi({
      ...baseHandlers(),
      [`GET ${PROPOSAL_URL}`]: () => ({ status: 200, body: proposal() }),
      [`PATCH ${BASE}/routes/v1`]: () => ({ status: 200, body: withDriver }),
      [`POST ${BASE}/release`]: () => ({ status: 200, body: released }),
    });
    renderApp(`/dagplanning?datum=${DAY}`);
    await user.click(await screen.findByRole('button', { name: 'Bewerken' }));

    // Assert
    const release = await screen.findByRole('button', { name: 'Vrijgeven aan chauffeurs' });
    expect(release).toBeDisabled();
    expect(release).toHaveAccessibleDescription('Kies eerst een chauffeur voor Bus 1.');

    // Act
    await user.click(screen.getByRole('combobox', { name: 'Chauffeur voor Bus 1' }));
    await user.click(await screen.findByRole('option', { name: 'Sanne de Wit' }));

    // Assert
    await waitFor(() => expect(release).toBeEnabled());
    const patch = calls.find((call) => call.key === `PATCH ${BASE}/routes/v1`);
    expect(body(patch?.init)).toEqual({ revision: 4, driverId: 'd2' });
    expect(screen.queryByRole('option', { name: 'Oud Personeel' })).not.toBeInTheDocument();

    // Act
    await user.click(release);

    // Assert
    expect(
      await screen.findByText(`Vrijgegeven om ${formatClock(releasedAt)}`, { exact: false }),
    ).toBeInTheDocument();
    const post = calls.find((call) => call.key === `POST ${BASE}/release`);
    expect(body(post?.init)).toEqual({ revision: 5 });
    expect(screen.getByRole('button', { name: 'Vrijgave intrekken' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Versleep stop/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Acties voor stop/ })).not.toBeInTheDocument();
  });

  it('trekt een vrijgave pas na bevestigen in', async () => {
    // Arrange
    const user = userEvent.setup();
    const released = proposal({ status: 'released', releasedAt: '2026-09-25T12:05:00Z' });
    released.routes[0]!.tripId = 't1';
    const { calls } = mockApi({
      ...baseHandlers(),
      [`GET ${PROPOSAL_URL}`]: () => ({ status: 200, body: released }),
      [`POST ${BASE}/withdraw`]: () => ({ status: 200, body: proposal({ revision: 5 }) }),
    });
    renderApp(`/dagplanning?datum=${DAY}`);

    // Act
    await user.click(await screen.findByRole('button', { name: 'Vrijgave intrekken' }));
    const dialog = await screen.findByRole('dialog', { name: 'Vrijgave intrekken?' });
    await user.click(within(dialog).getByRole('button', { name: 'Intrekken' }));

    // Assert
    expect(await screen.findByRole('button', { name: 'Bewerken' })).toBeInTheDocument();
    expect(
      screen.queryByRole('dialog', { name: 'Routevoorstel controleren' }),
    ).not.toBeInTheDocument();
    const post = calls.find((call) => call.key === `POST ${BASE}/withdraw`);
    expect(body(post?.init)).toEqual({ revision: 4 });
  });

  it('toont na vrijgeven hoeveel stops de chauffeur al heeft afgemeld', async () => {
    // Arrange
    const released = proposal({ status: 'released', releasedAt: '2026-09-25T12:05:00Z' });
    released.routes[0]!.tripId = 't1';
    const { calls } = mockApi({
      ...baseHandlers(),
      [`GET ${PROPOSAL_URL}`]: () => ({ status: 200, body: released }),
      [`GET /api/planning/${DAY}/trips`]: () => ({
        status: 200,
        body: [
          { id: 't1', vehicleId: 'v1', status: 'in_progress', stopCount: 6, completedCount: 2 },
        ],
      }),
    });

    // Act
    renderApp(`/dagplanning?datum=${DAY}`);

    // Assert
    expect(await screen.findByText('taken afgerond', { exact: false })).toHaveTextContent(
      '2 van 6 taken afgerond',
    );
    expect(calls.some((call) => call.key === `GET /api/planning/${DAY}/trips`)).toBe(true);
  });

  it('vinkt na vrijgeven de afgemelde stops af in de lijst', async () => {
    // Arrange
    const released = proposal({ status: 'released', releasedAt: '2026-09-25T12:05:00Z' });
    released.routes[0]!.tripId = 't1';
    mockApi({
      ...baseHandlers(),
      [`GET ${PROPOSAL_URL}`]: () => ({ status: 200, body: released }),
      [`GET /api/planning/${DAY}/trips`]: () => ({
        status: 200,
        body: [
          {
            id: 't1',
            vehicleId: 'v1',
            status: 'in_progress',
            stopCount: 3,
            completedCount: 2,
            completedStopIds: ['s1', 's2'],
          },
        ],
      }),
    });

    // Act
    renderApp(`/dagplanning?datum=${DAY}`);

    // Assert
    // Het vinkje is decoratief; wat telt is wat een schermlezer per stop hoort.
    const list = await screen.findByRole('list', { name: 'Stops van Bus 1' });
    await within(list).findAllByText(/, gedaan:/);
    const items = within(list).getAllByRole('listitem');
    expect(items.map((item) => /Stop \d, \w+, gedaan: /.test(item.textContent ?? ''))).toEqual([
      true,
      true,
      false,
    ]);
  });

  it('vraagt geen voortgang op zolang het voorstel een concept is', async () => {
    // Arrange
    const { calls } = mockApi({
      ...baseHandlers(),
      [`GET ${PROPOSAL_URL}`]: () => ({ status: 200, body: proposal() }),
    });

    // Act
    renderApp(`/dagplanning?datum=${DAY}`);
    await screen.findByRole('button', { name: 'Bewerken' });

    // Assert
    expect(calls.some((call) => call.key.includes('/trips'))).toBe(false);
    expect(screen.queryByText('gedaan', { exact: false })).not.toBeInTheDocument();
  });

  it('toont de melding als de routeplanner niet bereikbaar is', async () => {
    // Arrange
    const user = userEvent.setup();
    const message = 'De routeplanner is even niet bereikbaar. Probeer het zo opnieuw.';
    mockApi({
      ...baseHandlers(),
      [`GET ${PROPOSAL_URL}`]: () => NOT_FOUND,
      [`POST ${PROPOSAL_URL}`]: () => ({
        status: 503,
        body: { detail: { code: 'PLANNER_UNAVAILABLE', message } },
      }),
    });
    renderApp(`/dagplanning?datum=${DAY}`);

    // Act
    await user.click(
      await screen.findByRole('button', { name: 'Voorstel berekenen voor 2 busjes' }),
    );

    // Assert
    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(screen.getByRole('button', { name: 'Voorstel berekenen voor 2 busjes' })).toBeEnabled();
    expect(screen.getByText('3 opdrachten klaar om te plannen')).toBeInTheDocument();
  });

  it('biedt opnieuw berekenen aan als het voorstel verouderd is', async () => {
    // Arrange
    const user = userEvent.setup();
    const { calls } = mockApi({
      ...baseHandlers(),
      [`GET ${PROPOSAL_URL}`]: () => ({ status: 200, body: proposal() }),
      [`POST ${BASE}/reorder`]: () => ({
        status: 409,
        body: { detail: { code: 'PROPOSAL_STALE', message: 'De opdrachten zijn gewijzigd.' } },
      }),
      [`POST ${PROPOSAL_URL}`]: () => ({ status: 201, body: proposal({ id: 'p2' }) }),
    });
    renderApp(`/dagplanning?datum=${DAY}`);
    await user.click(await screen.findByRole('button', { name: 'Bewerken' }));
    await user.click(await screen.findByRole('button', { name: 'Acties voor stop 1' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Stop 1 omlaag' }));
    const alert = await screen.findByRole('alert');

    // Act
    await user.click(within(alert).getByRole('button', { name: 'Opnieuw berekenen' }));

    // Assert
    await waitFor(() =>
      expect(calls.some((call) => call.key === `POST ${PROPOSAL_URL}`)).toBe(true),
    );
    const post = calls.find((call) => call.key === `POST ${PROPOSAL_URL}`);
    expect(body(post?.init)).toEqual({
      vehicleIds: ['v1', 'v2'],
      dimensions: ['weightKg'],
      roundMode: 'paired',
    });
  });
});
