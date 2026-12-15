import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { toast } from 'sonner';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Order, OrderList } from '@/features/orders/api';
import { mockApi, PLANNER, renderApp } from '@/test/render';

const DATE = '2026-09-25';
const LIST = `/api/orders?date=${DATE}`;

function stop(kind: 'pickup' | 'delivery', overrides: Partial<Order['pickup']> = {}) {
  return {
    kind,
    name: kind === 'pickup' ? 'Magazijn Noord' : 'Bakkerij De Vries',
    address: kind === 'pickup' ? 'Industrieweg 1, 3542 AD Utrecht' : 'Oudegracht 40, Utrecht',
    coordinates: { lat: 52.1, lng: 5.1 },
    geocodeStatus: 'manual' as const,
    geocodeNote: null,
    candidates: null,
    ...overrides,
  };
}

function order(overrides: Partial<Order> = {}): Order {
  return {
    id: 'o1',
    externalId: 'SO-1001',
    reference: 'Bakkerij De Vries',
    note: null,
    date: DATE,
    weightKg: 1250,
    volumeM3: null,
    loadMeters: null,
    packages: null,
    goods: null,
    preferredVehicleId: 'v1',
    status: 'ready',
    issues: [],
    revision: 3,
    pickup: stop('pickup'),
    delivery: stop('delivery'),
    ...overrides,
  };
}

const READY = order();
const DRAFT = order({
  id: 'o2',
  externalId: 'SO-1002',
  reference: 'Kantoor Zuid',
  weightKg: null,
  preferredVehicleId: null,
  status: 'draft',
  issues: ['Afleveren: locatie ontbreekt.', 'Gewicht ontbreekt.'],
  delivery: stop('delivery', {
    name: null,
    address: 'Stationsplein 5, Amersfoort',
    coordinates: null,
    geocodeStatus: 'pending',
  }),
});

function list(orders: Order[]): OrderList {
  const counts = { draft: 0, ready: 0, planned: 0, cancelled: 0 };
  for (const item of orders) counts[item.status] += 1;
  return { date: DATE, counts, orders };
}

const FLEET = {
  places: [],
  drivers: [],
  vehicles: [{ id: 'v1', name: 'Bus 1', active: true, plate: 'VX-123-B' }],
};

const IMPORT_TEXT = JSON.stringify({
  date: DATE,
  orders: [
    {
      id: 'SO-1001',
      reference: 'Bakkerij De Vries',
      weightKg: 250,
      pickup: { address: 'Industrieweg 1, Utrecht' },
      delivery: { address: 'Oudegracht 40, Utrecht' },
    },
  ],
});

function previewRow(existing: null | 'same' | 'changed') {
  return {
    id: 'SO-1001',
    reference: 'Bakkerij De Vries',
    note: null,
    weightKg: 250,
    volumeM3: null,
    loadMeters: null,
    pickup: { name: null, address: 'Industrieweg 1, Utrecht', coordinates: null },
    delivery: { name: null, address: 'Oudegracht 40, Utrecht', coordinates: null },
    issues: ['Ophalen: locatie ontbreekt.'],
    existing,
  };
}

function preview(existing: null | 'same' | 'changed') {
  return {
    date: DATE,
    orders: [previewRow(existing)],
    summary: {
      total: 1,
      ready: 0,
      draft: 1,
      new: existing === null ? 1 : 0,
      same: existing === 'same' ? 1 : 0,
      changed: existing === 'changed' ? 1 : 0,
    },
  };
}

function useDesktop() {
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({
      matches: query.includes('min-width'),
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  );
}

function body(init: RequestInit | undefined): unknown {
  return JSON.parse(String(init?.body));
}

describe('OpdrachtenPage', () => {
  beforeEach(() => useDesktop());
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('toont de opdrachten van de datum met aantallen, status en vast busje', async () => {
    // Arrange
    mockApi({
      'GET /api/auth/me': () => ({ status: 200, body: PLANNER }),
      [`GET ${LIST}`]: () => ({ status: 200, body: list([READY, DRAFT]) }),
      'GET /api/fleet': () => ({ status: 200, body: FLEET }),
    });

    // Act
    renderApp(`/opdrachten?datum=${DATE}`);

    // Assert
    const table = await screen.findByRole('table');
    const rows = within(table).getAllByRole('row');
    expect(rows).toHaveLength(3);
    expect(rows[1]).toHaveTextContent('Bakkerij De Vries');
    expect(rows[1]).toHaveTextContent('SO-1001');
    expect(rows[1]).toHaveTextContent('1.250 kg');
    expect(rows[1]).toHaveTextContent('Planbaar');
    expect(await within(rows[1]!).findByText('Bus 1')).toBeInTheDocument();
    expect(rows[2]).toHaveTextContent('Adres controleren');
    const filter = screen.getByRole('group', { name: 'Filter op status' });
    expect(within(filter).getByRole('button', { name: 'Alle 2' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(within(filter).getByRole('button', { name: 'Planbaar 1' })).toBeInTheDocument();
    expect(within(filter).getByRole('button', { name: 'Concept 1' })).toBeInTheDocument();
  });

  it('filtert op status in de URL en zoekt in adressen', async () => {
    // Arrange
    const user = userEvent.setup();
    mockApi({
      'GET /api/auth/me': () => ({ status: 200, body: PLANNER }),
      [`GET ${LIST}`]: () => ({ status: 200, body: list([READY, DRAFT]) }),
      'GET /api/fleet': () => ({ status: 200, body: FLEET }),
    });
    const { router } = renderApp(`/opdrachten?datum=${DATE}`);
    await screen.findByRole('table');

    // Act
    await user.click(screen.getByRole('button', { name: 'Concept 1' }));

    // Assert
    expect(router.state.location.search).toContain('status=draft');
    expect(screen.getAllByRole('row')).toHaveLength(2);
    expect(screen.getByRole('table')).toHaveTextContent('Kantoor Zuid');

    // Act
    await user.click(screen.getByRole('button', { name: 'Alle 2' }));
    await user.type(screen.getByRole('searchbox', { name: 'Zoeken in opdrachten' }), 'amersfoort');

    // Assert
    const rows = screen.getAllByRole('row');
    expect(rows).toHaveLength(2);
    expect(rows[1]).toHaveTextContent('SO-1002');
  });

  it('importeert via voorvertonen en toont een melding met aantallen', async () => {
    // Arrange
    const user = userEvent.setup();
    const success = vi.spyOn(toast, 'success');
    let committed = false;
    const api = mockApi({
      'GET /api/auth/me': () => ({ status: 200, body: PLANNER }),
      [`GET ${LIST}`]: () => ({ status: 200, body: list(committed ? [DRAFT] : []) }),
      'GET /api/fleet': () => ({ status: 200, body: FLEET }),
      'POST /api/orders/imports/preview': () => ({ status: 200, body: preview(null) }),
      'POST /api/orders/imports/commit': () => {
        committed = true;
        return { status: 201, body: { created: ['SO-1001'], unchanged: [] } };
      },
    });
    const { router } = renderApp('/opdrachten?datum=2026-10-01');
    await user.click(await screen.findByRole('button', { name: 'Importeren' }));
    const dialog = await screen.findByRole('dialog', { name: 'Opdrachten importeren' });

    // Act
    fireEvent.change(within(dialog).getByLabelText('Of plak de JSON'), {
      target: { value: IMPORT_TEXT },
    });
    await user.click(within(dialog).getByRole('button', { name: 'Voorvertonen' }));

    // Assert
    const check = await screen.findByRole('dialog', { name: 'Import controleren' });
    expect(within(check).getByRole('table')).toHaveTextContent('Nieuw');
    expect(within(check).getByRole('table')).toHaveTextContent('Ophalen: locatie ontbreekt.');
    expect(check).toHaveTextContent('1 nieuw');

    // Act
    await user.click(within(check).getByRole('button', { name: 'Importeren' }));

    // Assert
    await waitFor(() =>
      expect(success).toHaveBeenCalledWith('1 opdracht toegevoegd, 0 ongewijzigd'),
    );
    const commit = api.calls.find((call) => call.key === 'POST /api/orders/imports/commit');
    expect(body(commit?.init)).toMatchObject({ date: DATE, orders: [{ id: 'SO-1001' }] });
    expect(router.state.location.search).toContain(`datum=${DATE}`);
    expect(await screen.findByRole('button', { name: 'Adressen controleren' })).toBeInTheDocument();
  });

  it('toont de melding van de server als de import een gewijzigde opdracht bevat', async () => {
    // Arrange
    const user = userEvent.setup();
    mockApi({
      'GET /api/auth/me': () => ({ status: 200, body: PLANNER }),
      [`GET ${LIST}`]: () => ({ status: 200, body: list([READY]) }),
      'GET /api/fleet': () => ({ status: 200, body: FLEET }),
      'POST /api/orders/imports/preview': () => ({ status: 200, body: preview('changed') }),
      'POST /api/orders/imports/commit': () => ({
        status: 409,
        body: {
          detail: {
            code: 'IMPORT_CONFLICT',
            message: 'SO-1001 bestaat al met andere gegevens. Er is niets opgeslagen.',
          },
        },
      }),
    });
    renderApp(`/opdrachten?datum=${DATE}`);
    await user.click(await screen.findByRole('button', { name: 'Importeren' }));
    const dialog = await screen.findByRole('dialog', { name: 'Opdrachten importeren' });
    fireEvent.change(within(dialog).getByLabelText('Of plak de JSON'), {
      target: { value: IMPORT_TEXT },
    });
    await user.click(within(dialog).getByRole('button', { name: 'Voorvertonen' }));
    const check = await screen.findByRole('dialog', { name: 'Import controleren' });

    // Assert: de voorvertoning waarschuwt al.
    expect(within(check).getByRole('table')).toHaveTextContent('Gewijzigd');
    expect(check).toHaveTextContent('wordt de import geweigerd');

    // Act
    await user.click(within(check).getByRole('button', { name: 'Importeren' }));

    // Assert
    expect(await within(check).findByRole('alert')).toHaveTextContent(
      'SO-1001 bestaat al met andere gegevens. Er is niets opgeslagen.',
    );
  });

  it('meldt ongeldige JSON zonder iets te versturen', async () => {
    // Arrange
    const user = userEvent.setup();
    const api = mockApi({
      'GET /api/auth/me': () => ({ status: 200, body: PLANNER }),
      [`GET ${LIST}`]: () => ({ status: 200, body: list([]) }),
      'GET /api/fleet': () => ({ status: 200, body: FLEET }),
    });
    renderApp(`/opdrachten?datum=${DATE}`);
    await user.click((await screen.findAllByRole('button', { name: 'Importeren' }))[0]!);
    const dialog = await screen.findByRole('dialog', { name: 'Opdrachten importeren' });

    // Act
    fireEvent.change(within(dialog).getByLabelText('Of plak de JSON'), {
      target: { value: '{"date": "2026-09-25" "orders": []}' },
    });
    await user.click(within(dialog).getByRole('button', { name: 'Voorvertonen' }));

    // Assert
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Dit is geen geldige JSON');
    expect(api.calls.some((call) => call.key.includes('imports'))).toBe(false);
  });

  it('toont de melding als de adresdienst niet beschikbaar is en laat de stop ongewijzigd', async () => {
    // Arrange
    const user = userEvent.setup();
    mockApi({
      'GET /api/auth/me': () => ({ status: 200, body: PLANNER }),
      [`GET ${LIST}`]: () => ({ status: 200, body: list([READY, DRAFT]) }),
      'GET /api/fleet': () => ({ status: 200, body: FLEET }),
      'POST /api/orders/o2/stops/delivery/resolve': () => ({
        status: 503,
        body: {
          detail: {
            code: 'PLANNER_UNAVAILABLE',
            message: 'De adresdienst is even niet bereikbaar.',
          },
        },
      }),
    });
    renderApp(`/opdrachten?datum=${DATE}`);

    // Act
    await user.click(await screen.findByRole('button', { name: 'Adressen controleren' }));

    // Assert
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'De adresdienst is even niet bereikbaar. De controle is gestopt',
    );
    expect(
      screen.getByRole('heading', { name: '1 adres nog niet gecontroleerd' }),
    ).toBeInTheDocument();
  });

  it.each([false, true])(
    'slaat een gecorrigeerd adres op en koppelt alleen opnieuw gekozen coördinaten (adres laatst: %s)',
    async (addressLast) => {
      // Arrange
      const user = userEvent.setup();
      const notFound = order({
        ...DRAFT,
        delivery: stop('delivery', {
          name: null,
          address: 'Stationsplein 5, Amersfoort',
          coordinates: null,
          geocodeStatus: 'not_found',
          geocodeNote: 'Adres niet gevonden.',
        }),
      });
      const fixed = order({ ...notFound, revision: 4, status: 'draft' });
      const api = mockApi({
        'GET /api/auth/me': () => ({ status: 200, body: PLANNER }),
        [`GET ${LIST}`]: () => ({ status: 200, body: list([READY, notFound]) }),
        'GET /api/fleet': () => ({ status: 200, body: FLEET }),
        'PATCH /api/orders/o2': () => ({ status: 200, body: fixed }),
      });
      renderApp(`/opdrachten?datum=${DATE}`);
      await user.click(await screen.findByRole('button', { name: 'Kantoor Zuid' }));
      const detail = await screen.findByRole('dialog', { name: 'Kantoor Zuid' });

      // Act
      await user.click(within(detail).getByRole('button', { name: 'Corrigeren (afleveradres)' }));
      const panel = await screen.findByRole('dialog', { name: 'Locatie corrigeren' });
      if (addressLast) {
        await user.type(within(panel).getByLabelText('Breedtegraad'), '52,1533');
        await user.type(within(panel).getByLabelText('Lengtegraad'), '5.3736');
      }
      fireEvent.change(within(panel).getByLabelText('Adres'), {
        target: { value: 'Stationsplein 6, Amersfoort' },
      });
      expect(within(panel).getByLabelText('Breedtegraad')).toHaveValue('');
      expect(within(panel).getByLabelText('Lengtegraad')).toHaveValue('');
      await user.type(within(panel).getByLabelText('Breedtegraad'), '52,1533');
      await user.type(within(panel).getByLabelText('Lengtegraad'), '5.3736');
      await user.click(within(panel).getByRole('button', { name: 'Deze locatie gebruiken' }));

      // Assert
      await waitFor(() =>
        expect(
          screen.queryByRole('dialog', { name: 'Locatie corrigeren' }),
        ).not.toBeInTheDocument(),
      );
      const patch = api.calls.find((call) => call.key === 'PATCH /api/orders/o2');
      expect(body(patch?.init)).toEqual({
        revision: 3,
        delivery: {
          address: 'Stationsplein 6, Amersfoort',
          coordinates: { lat: 52.1533, lng: 5.3736 },
        },
      });
    },
  );

  it('voegt een opdracht toe met het aantal stuks en weigert een half stuk', async () => {
    // Arrange
    const user = userEvent.setup();
    const created = order({ id: 'o9', externalId: 'SO-2001', reference: null, packages: 4 });
    const api = mockApi({
      'GET /api/auth/me': () => ({ status: 200, body: PLANNER }),
      [`GET ${LIST}`]: () => ({ status: 200, body: list([READY]) }),
      'GET /api/fleet': () => ({ status: 200, body: FLEET }),
      'POST /api/orders': () => ({ status: 201, body: created }),
    });
    renderApp(`/opdrachten?datum=${DATE}`);
    await user.click(await screen.findByRole('button', { name: 'Toevoegen' }));
    const panel = await screen.findByRole('dialog', { name: 'Opdracht toevoegen' });
    await user.type(within(panel).getByLabelText(/Opdrachtnummer/), 'SO-2001');
    await user.type(within(panel).getAllByLabelText(/Adres/)[0]!, 'Industrieweg 1, Utrecht');
    await user.type(within(panel).getAllByLabelText(/Adres/)[1]!, 'Oudegracht 40, Utrecht');

    // Act: eerst een half stuk, dan een heel aantal.
    await user.type(within(panel).getByLabelText('Aantal stuks'), '1,5');
    await user.click(within(panel).getByRole('button', { name: 'Toevoegen' }));
    expect(
      await within(panel).findByText('Vul een heel aantal in, bijvoorbeeld 4.'),
    ).toBeInTheDocument();
    expect(api.calls.some((call) => call.key === 'POST /api/orders')).toBe(false);
    await user.clear(within(panel).getByLabelText('Aantal stuks'));
    await user.type(within(panel).getByLabelText('Aantal stuks'), '4');
    await user.click(within(panel).getByRole('button', { name: 'Toevoegen' }));

    // Assert
    await waitFor(() => expect(api.calls.some((c) => c.key === 'POST /api/orders')).toBe(true));
    const posts = api.calls.filter((call) => call.key === 'POST /api/orders');
    expect(posts).toHaveLength(1);
    expect(body(posts[0]?.init)).toMatchObject({ id: 'SO-2001', packages: 4 });
  });

  it('toont per opdracht de stuks, met het gewicht eronder', async () => {
    // Arrange
    mockApi({
      'GET /api/auth/me': () => ({ status: 200, body: PLANNER }),
      [`GET ${LIST}`]: () => ({ status: 200, body: list([order({ packages: 1 }), DRAFT]) }),
      'GET /api/fleet': () => ({ status: 200, body: FLEET }),
    });

    // Act
    renderApp(`/opdrachten?datum=${DATE}`);

    // Assert: onbekend aantal stuks toont alleen het gewicht (of niets).
    const rows = within(await screen.findByRole('table')).getAllByRole('row');
    expect(rows[1]).toHaveTextContent('1 stuk1.250 kg');
    expect(rows[2]).not.toHaveTextContent('stuk');
  });
});
