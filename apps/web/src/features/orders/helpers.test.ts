import { describe, expect, it } from 'vitest';

import type { Order } from '@/features/orders/api';
import { MAX_IMPORT_BYTES, parseImport } from '@/features/orders/importFile';
import { filterOrders, shortIssue, statusDisplay } from '@/features/orders/labels';

function order(overrides: Partial<Order> = {}): Order {
  return {
    id: 'o1',
    externalId: 'SO-1001',
    reference: 'Bakkerij De Vries',
    note: null,
    date: '2026-09-25',
    weightKg: 250,
    volumeM3: null,
    loadMeters: null,
    packages: null,
    goods: null,
    preferredVehicleId: null,
    status: 'ready',
    issues: [],
    revision: 1,
    pickup: {
      kind: 'pickup',
      name: 'Magazijn Noord',
      address: 'Industrieweg 1, 3542 AD Utrecht',
      coordinates: { lat: 52.1, lng: 5.05 },
      geocodeStatus: 'manual',
      geocodeNote: null,
      candidates: null,
    },
    delivery: {
      kind: 'delivery',
      name: 'Kantoor Zuid',
      address: 'Stationsplein 5, 3818 LE Amersfoort',
      coordinates: { lat: 52.15, lng: 5.37 },
      geocodeStatus: 'manual',
      geocodeNote: null,
      candidates: null,
    },
    ...overrides,
  };
}

describe('parseImport', () => {
  it('meldt ongeldige JSON met regel en kolom', () => {
    // Act
    const result = parseImport('{\n  "date": "2026-09-25"\n  "orders": []\n}', '2026-09-26');

    // Assert
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.message).toMatch(/^Dit is geen geldige JSON/);
      expect(result.message).toMatch(/regel 3, kolom 3/);
    }
  });

  it('weigert een bestand groter dan 1 MB', () => {
    // Arrange
    const text = JSON.stringify({
      date: '2026-09-25',
      orders: [{ note: 'x'.repeat(MAX_IMPORT_BYTES) }],
    });

    // Act
    const result = parseImport(text, '2026-09-26');

    // Assert
    expect(result).toEqual({ ok: false, message: expect.stringContaining('groter dan 1 MB') });
  });

  it('gebruikt de paginadatum als het bestand geen datum heeft', () => {
    // Act
    const result = parseImport(JSON.stringify({ orders: [{ id: 'A' }] }), '2026-09-26');

    // Assert
    expect(result).toEqual({
      ok: true,
      body: { date: '2026-09-26', orders: [{ id: 'A' }] },
      dateFromFile: false,
    });
  });

  it('neemt de datum uit het bestand over', () => {
    // Act
    const result = parseImport(
      JSON.stringify({ date: '2026-09-25', orders: [{ id: 'A' }] }),
      '2026-09-26',
    );

    // Assert
    expect(result.ok && result.body.date).toBe('2026-09-25');
    expect(result.ok && result.dateFromFile).toBe(true);
  });

  it('weigert een bestand zonder opdrachtenlijst of met een ongeldige datum', () => {
    expect(parseImport('{"date":"2026-09-25"}', '2026-09-26').ok).toBe(false);
    expect(parseImport('{"date":"25-09-2026","orders":[{}]}', '2026-09-26').ok).toBe(false);
    expect(parseImport('   ', '2026-09-26').ok).toBe(false);
  });
});

describe('statusDisplay', () => {
  it('toont klaar als neutrale badge en afgesloten statussen als grijze badge', () => {
    expect(statusDisplay(order({ status: 'ready' }))).toEqual({
      variant: 'done',
      label: 'Planbaar',
    });
    expect(statusDisplay(order({ status: 'planned' }))).toEqual({
      variant: 'done',
      label: 'Ingepland',
    });
    expect(statusDisplay(order({ status: 'cancelled' }))).toEqual({
      variant: 'done',
      label: 'Geannuleerd',
    });
  });

  it('toont een concept als aandachtspil met het eerste probleem, ingekort', () => {
    expect(
      statusDisplay(order({ status: 'draft', issues: ['Ophalen: locatie ontbreekt.'] })),
    ).toEqual({ variant: 'attention', label: 'Adres controleren' });
    expect(statusDisplay(order({ status: 'draft', issues: ['Gewicht ontbreekt.'] })).label).toBe(
      'Gewicht ontbreekt',
    );
    expect(statusDisplay(order({ status: 'draft', issues: [] })).label).toBe('Concept');
  });

  it('laat een onbekend probleem staan zonder punt', () => {
    expect(shortIssue('Busje onbekend.')).toBe('Busje onbekend');
  });
});

describe('filterOrders', () => {
  const orders = [
    order(),
    order({
      id: 'o2',
      externalId: 'SO-2002',
      reference: 'Café Zon',
      pickup: { ...order().pickup, name: null, address: 'Markt 3, Gouda' },
      delivery: { ...order().delivery, name: 'Hotel Vlaar', address: 'Dorpsstraat 9, Zeist' },
    }),
  ];

  it('zoekt in referentie, extern nummer, adressen en namen', () => {
    expect(filterOrders(orders, 'bakkerij').map((o) => o.id)).toEqual(['o1']);
    expect(filterOrders(orders, 'so-2002').map((o) => o.id)).toEqual(['o2']);
    expect(filterOrders(orders, 'gouda').map((o) => o.id)).toEqual(['o2']);
    expect(filterOrders(orders, 'vlaar').map((o) => o.id)).toEqual(['o2']);
    expect(filterOrders(orders, 'amersfoort').map((o) => o.id)).toEqual(['o1']);
  });

  it('negeert accenten en hoofdletters en eist alle woorden', () => {
    expect(filterOrders(orders, 'CAFE zon').map((o) => o.id)).toEqual(['o2']);
    expect(filterOrders(orders, 'cafe utrecht')).toEqual([]);
    expect(filterOrders(orders, '  ')).toHaveLength(2);
  });
});
