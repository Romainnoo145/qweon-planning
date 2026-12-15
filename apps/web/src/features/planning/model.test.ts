import { describe, expect, it } from 'vitest';

import type { PlannedRoute } from '@/features/planning/api';
import {
  buildMapFeatures,
  formatDuration,
  formatKm,
  moveItem,
  routeBounds,
} from '@/features/planning/model';

function route(vehicleId: string, overrides: Partial<PlannedRoute> = {}): PlannedRoute {
  return {
    vehicleId,
    vehicleName: `Bus ${vehicleId}`,
    plate: null,
    vehicleColor: 'petrol',
    driverId: null,
    driverName: null,
    distanceMeters: 1000,
    durationSeconds: 600,
    geometry: {
      type: 'LineString',
      coordinates: [
        [5.1, 52.1],
        [5.2, 52.2],
      ],
    },
    manual: false,
    stops: [
      {
        orderStopId: `${vehicleId}-s1`,
        orderId: 'o1',
        reference: 'A',
        kind: 'pickup',
        name: null,
        address: 'Straat 1',
        coordinates: { lat: 52.0, lng: 5.0 },
        packages: null,
        goods: null,
        load: { weightKg: 100 },
        remaining: { weightKg: 100 },
      },
      {
        orderStopId: `${vehicleId}-s2`,
        orderId: 'o1',
        reference: 'A',
        kind: 'delivery',
        name: null,
        address: 'Straat 2',
        coordinates: null,
        packages: null,
        goods: null,
        load: { weightKg: 100 },
        remaining: { weightKg: 0 },
      },
    ],
    ...overrides,
  };
}

describe('formatKm', () => {
  it('toont kilometers met één decimaal en een komma', () => {
    expect(formatKm(142_630)).toBe('142,6 km');
    expect(formatKm(0)).toBe('0,0 km');
  });
});

describe('formatDuration', () => {
  it('schrijft uren als "4 u 08"', () => {
    expect(formatDuration(4 * 3600 + 8 * 60)).toBe('4 u 08');
    expect(formatDuration(3600)).toBe('1 u 00');
  });

  it('schrijft minder dan een uur in minuten', () => {
    expect(formatDuration(35 * 60 + 20)).toBe('35 min');
    expect(formatDuration(0)).toBe('0 min');
  });
});

describe('moveItem', () => {
  it('verschuift een element zonder de bron te wijzigen', () => {
    const items = ['a', 'b', 'c', 'd'];
    expect(moveItem(items, 0, 2)).toEqual(['b', 'c', 'a', 'd']);
    expect(moveItem(items, 3, 1)).toEqual(['a', 'd', 'b', 'c']);
    expect(items).toEqual(['a', 'b', 'c', 'd']);
  });

  it('laat de lijst gelijk bij een ongeldige positie', () => {
    expect(moveItem(['a', 'b'], 0, 5)).toEqual(['a', 'b']);
    expect(moveItem(['a', 'b'], -1, 0)).toEqual(['a', 'b']);
  });
});

describe('buildMapFeatures', () => {
  it('toont alleen de gekozen route in de vaste kleur van dat busje', () => {
    const routes = [
      route('v1', { vehicleColor: 'pruim' }),
      route('v2', { vehicleColor: 'oker' }),
      route('v3', { geometry: null }),
    ];
    const { lines } = buildMapFeatures(routes, 'v1');
    expect(lines.features.map((feature) => feature.properties.vehicleId)).toEqual(['v1']);
    expect(lines.features[0]?.properties).toEqual({
      vehicleId: 'v1',
      color: '#7a3f8f',
      selected: true,
    });
  });

  it('houdt de kleur bij het busje als de volgorde van de routes verandert', () => {
    const a = route('v1', { vehicleColor: 'teal' });
    const b = route('v2', { vehicleColor: 'roest' });
    const color = (routes: PlannedRoute[]) =>
      buildMapFeatures(routes, null).lines.features.find((f) => f.properties.vehicleId === 'v1')
        ?.properties.color;
    expect(color([a, b])).toBe('#0f6e68');
    expect(color([b, a])).toBe('#0f6e68');
  });

  it('nummert alleen de stops met een plek van de gekozen route', () => {
    const { stops } = buildMapFeatures([route('v1'), route('v2')], 'v2');
    expect(stops.features).toHaveLength(1);
    expect(stops.features[0]?.properties).toEqual({
      vehicleId: 'v2',
      number: 1,
      kind: 'pickup',
      label: '1',
    });
    expect(stops.features[0]?.geometry.coordinates).toEqual([5.0, 52.0]);
  });

  it('tekent geen stops zonder gekozen route', () => {
    expect(buildMapFeatures([route('v1')], null).stops.features).toEqual([]);
  });
});

describe('routeBounds', () => {
  it('omvat lijn en stops', () => {
    expect(routeBounds(route('v1'))).toEqual([
      [5.0, 52.0],
      [5.2, 52.2],
    ]);
    expect(routeBounds(undefined)).toBeNull();
  });
});
