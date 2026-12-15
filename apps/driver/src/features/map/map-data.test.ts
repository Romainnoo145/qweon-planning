import type { Trip } from '@/lib/api-schemas';

import { stopColors } from '@/features/trip/stop-colors';

import {
  drivenIndex,
  googleStyle,
  markerOrder,
  tripBounds,
  tripFeatures,
  withDutchLabels,
} from './map-data';

function trip(): Trip {
  const stop = (
    id: string,
    sequence: number,
    kind: 'pickup' | 'delivery',
    status: 'pending' | 'completed',
    lng: number,
    lat: number,
  ) => ({
    id,
    sequence,
    kind,
    reference: id,
    name: null,
    address: 'Straat 1',
    note: null,
    packages: null,
    goods: null,
    coordinates: { lat, lng },
    demand: null,
    load: null,
    status,
    completedAt: null,
  });
  return {
    id: 't1',
    date: '2026-09-25',
    status: 'in_progress',
    revision: 3,
    vehicle: { id: 'v1', name: 'Bus 1', plate: null, color: 'pruim' },
    distanceMeters: 1000,
    durationSeconds: 600,
    geometry: {
      type: 'LineString',
      coordinates: [
        [5.0, 52.0],
        [5.3, 52.2],
      ],
    },
    stops: [
      stop('b', 1, 'delivery', 'pending', 5.2, 52.1),
      stop('a', 0, 'pickup', 'completed', 5.1, 52.05),
      stop('c', 2, 'delivery', 'pending', 5.25, 52.15),
    ],
  };
}

describe('kaartstijl', () => {
  it('zet plaatsnamen op Nederlands en laat wegnummers staan', () => {
    // Arrange
    const style = {
      version: 8,
      layers: [
        { id: 'plaats', type: 'symbol', layout: { 'text-field': '{name:latin}' } },
        { id: 'schild', type: 'symbol', layout: { 'text-field': '{ref}' } },
        { id: 'weg', type: 'line', layout: {} },
      ],
    };

    // Act
    const patched = withDutchLabels(style);

    // Assert
    expect(patched.layers[0]?.layout?.['text-field']).toEqual([
      'coalesce',
      ['get', 'name:nl'],
      ['get', 'name:latin'],
      ['get', 'name'],
    ]);
    expect(patched.layers[1]).toBe(style.layers[1]);
    expect(patched.layers[2]).toBe(style.layers[2]);
    expect(style.layers[0]?.layout['text-field']).toBe('{name:latin}');
  });
});

describe('kaart in Google-kleuren', () => {
  it('kleurt water, parken en snelwegen zoals Google en laat andere lagen staan', () => {
    // Arrange
    const style = {
      version: 8,
      layers: [
        { id: 'water', type: 'fill', paint: { 'fill-color': 'grijs', 'fill-opacity': 0.5 } },
        { id: 'park', type: 'fill', paint: { 'fill-color': 'grijs' } },
        { id: 'highway_motorway_inner', type: 'line', paint: { 'line-color': 'grijs' } },
        { id: 'label_city', type: 'symbol', layout: { 'text-field': '{name}' }, paint: {} },
        { id: 'onbekend', type: 'fill', paint: { 'fill-color': 'grijs' } },
      ],
    };

    // Act
    const [water, park, motorway, city, other] = googleStyle(style).layers;

    // Assert
    expect(water?.paint).toEqual({ 'fill-color': '#aadaff', 'fill-opacity': 0.5 });
    expect(park?.paint).toEqual({ 'fill-color': '#ceead6' });
    expect(motorway?.paint).toEqual({ 'line-color': '#fde293' });
    expect(city?.layout?.['text-field']).toEqual([
      'coalesce',
      ['get', 'name:nl'],
      ['get', 'name:latin'],
      ['get', 'name'],
    ]);
    expect(other).toBe(style.layers[4]);
  });
});

describe('rit op de kaart', () => {
  it('nummert stops in rijvolgorde en tekent afgemeld onderop en de huidige bovenop', () => {
    // Act
    const order = markerOrder(trip(), 'b');

    // Assert
    expect(order.map(({ stop, number }) => [stop.id, number])).toEqual([
      ['a', 1],
      ['c', 3],
      ['b', 2],
    ]);
  });

  it('kleurt stops als Google-tussenstops: huidige rood, afgemeld donkergroen, anders een rand in de soort', () => {
    // Arrange
    const [a, b, c] = [...trip().stops].sort((x, y) => x.sequence - y.sequence);

    // Act and assert (a is afgemeld, b afleveren en huidig, c afleveren en nog te doen).
    expect(stopColors(a!, false)).toEqual({ fill: '#1d3520', ring: '#1d3520', ink: '#ffffff' });
    expect(stopColors(b!, true)).toEqual({ fill: '#ea4335', ring: '#ea4335', ink: '#ffffff' });
    expect(stopColors(c!, false)).toEqual({ fill: '#ffffff', ring: '#e37400', ink: '#202124' });
    expect(stopColors({ ...c!, kind: 'pickup' }, false).ring).toBe('#188038');
  });

  it('tekent het gereden deel grijs en de rest Google-blauw, gesplitst bij de laatste afgemelde stop', () => {
    // Arrange: stop a (5.1, 52.05) is afgemeld en ligt het dichtst bij het tweede routepunt.
    const current = {
      ...trip(),
      geometry: {
        type: 'LineString' as const,
        coordinates: [
          [5.0, 52.0],
          [5.1, 52.05],
          [5.2, 52.1],
          [5.3, 52.2],
        ] as Array<[number, number]>,
      },
    };

    // Act
    const { route } = tripFeatures(current);

    // Assert
    expect(route.features.map((f) => f.properties)).toEqual([
      { part: 'done', color: '#9aa0a6', casing: '#80868b' },
      { part: 'todo', color: '#1a73e8', casing: '#1557b0' },
    ]);
    expect(route.features[0]?.geometry.coordinates).toEqual([
      [5.0, 52.0],
      [5.1, 52.05],
    ]);
    expect(route.features[1]?.geometry.coordinates[0]).toEqual([5.1, 52.05]);
  });

  it('tekent de hele route blauw zolang er niets is afgemeld', () => {
    // Arrange
    const fresh = {
      ...trip(),
      stops: trip().stops.map((stop) => ({ ...stop, status: 'pending' as const })),
    };

    // Act
    const { route } = tripFeatures(fresh);

    // Assert
    expect(route.features).toHaveLength(1);
    expect(route.features[0]?.properties.part).toBe('todo');
    expect(route.features[0]?.geometry.coordinates).toHaveLength(2);
  });

  it('zoekt het gereden punt alleen vooruit, ook als de weg terugkomt', () => {
    // Arrange: de weg komt aan het eind terug langs het beginpunt.
    const coordinates: Array<[number, number]> = [
      [5.0, 52.0],
      [5.1, 52.0],
      [5.2, 52.0],
      [5.0, 52.0],
    ];
    const done = trip()
      .stops.slice(0, 2)
      .map((stop, index) => ({
        ...stop,
        coordinates: index === 0 ? { lng: 5.2, lat: 52.0 } : { lng: 5.0, lat: 52.0 },
      }));

    // Act and assert: tweede stop ligt op punt 0 én 3, maar na punt 2 kan alleen 3.
    expect(drivenIndex(coordinates, done)).toBe(3);
  });

  it('laat de route weg zonder geometrie', () => {
    // Act
    const { route } = tripFeatures({ ...trip(), geometry: null });

    // Assert
    expect(route.features).toEqual([]);
  });

  it('berekent het kader om stops en route', () => {
    expect(tripBounds(trip())).toEqual([5.0, 52.0, 5.3, 52.2]);
  });
});
