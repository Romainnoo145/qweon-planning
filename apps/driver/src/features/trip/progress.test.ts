import type { Trip } from '@/lib/api-schemas';

import {
  canComplete,
  canUndo,
  UNDO_WINDOW_MS,
  formatDuration,
  formatContents,
  formatKm,
  formatPackages,
  packagesAfter,
  formatQuantity,
  stopNumber,
  tripProgress,
} from './progress';

function trip(statuses: Array<'pending' | 'completed'>): Trip {
  return {
    id: 't1',
    date: '2026-09-25',
    status: 'in_progress',
    revision: 1,
    vehicle: { id: 'v1', name: 'Bus 1', plate: null, color: 'petrol' },
    distanceMeters: 0,
    durationSeconds: 0,
    geometry: null,
    // Bewust in omgekeerde volgorde aangeleverd: de app sorteert op `sequence`.
    stops: statuses
      .map((status, index) => ({
        id: `s${index + 1}`,
        sequence: index,
        kind: 'pickup' as const,
        reference: `R${index + 1}`,
        name: null,
        address: 'Straat',
        note: null,
        packages: null,
        goods: null,
        coordinates: { lat: 52, lng: 5 },
        demand: null,
        load: null,
        status,
        completedAt: null,
      }))
      .reverse(),
  };
}

describe('voortgang van de rit', () => {
  it('kiest de eerste openstaande stop in rijvolgorde', () => {
    // Act
    const progress = tripProgress(trip(['completed', 'pending', 'pending']));

    // Assert
    expect(progress.current?.id).toBe('s2');
    expect(progress).toMatchObject({ completed: 1, total: 3, finished: false });
  });

  it('is klaar als alle stops zijn afgemeld', () => {
    // Act
    const progress = tripProgress(trip(['completed', 'completed']));

    // Assert
    expect(progress).toMatchObject({ current: null, finished: true });
  });

  it('staat alleen afmelden van de eerstvolgende stop toe', () => {
    // Arrange
    const current = trip(['completed', 'pending', 'pending']);

    // Act and assert
    expect(canComplete(current, 's2')).toBe(true);
    expect(canComplete(current, 's3')).toBe(false);
    expect(canComplete(current, 's1')).toBe(false);
  });

  it('nummert stops 1 t/m n in rijvolgorde', () => {
    expect(stopNumber(trip(['pending', 'pending', 'pending']), 's3')).toBe(3);
  });
});

describe('terugdraaien', () => {
  const completedAt = '2026-09-25T08:00:00.000Z';
  const at = Date.parse(completedAt);
  const current = trip(['completed', 'pending']);
  const stop = { ...current.stops.find((item) => item.id === 's1')!, completedAt };

  it('kan binnen 10 minuten na afmelden', () => {
    expect(canUndo(current, stop, false, at + UNDO_WINDOW_MS - 1)).toBe(true);
  });

  it('kan niet meer na 10 minuten', () => {
    expect(canUndo(current, stop, false, at + UNDO_WINDOW_MS)).toBe(false);
  });

  it('kan niet zolang de afmelding nog op verbinding wacht', () => {
    expect(canUndo(current, stop, true, at + 1_000)).toBe(false);
  });

  it('kan niet als de rit klaar is of de stop nog open staat', () => {
    expect(canUndo({ ...current, status: 'completed' }, stop, false, at + 1_000)).toBe(false);
    expect(canUndo(current, { ...stop, status: 'pending' }, false, at + 1_000)).toBe(false);
  });
});

describe('opmaak', () => {
  it.each([
    [12_345, '12,3 km'],
    [800, '0,8 km'],
  ])('%i meter is %s', (meters, text) => {
    expect(formatKm(meters)).toBe(text);
  });

  it.each([
    [1_500, '25 min'],
    [3_600, '1 u'],
    [14_880, '4 u 08'],
  ])('%i seconden is %s', (seconds, text) => {
    expect(formatDuration(seconds)).toBe(text);
  });

  it('toont alleen de hoeveelheden die er zijn', () => {
    expect(formatQuantity({ weightKg: 1250, volumeLiters: 1500, loadMeterHundredths: 240 })).toBe(
      '1.250 kg, 1,5 m³, 2,4 laadmeter',
    );
    expect(formatQuantity({ weightKg: 80 })).toBe('80 kg');
    expect(formatQuantity(null)).toBe('');
  });

  it.each([
    [1, '1 stuk'],
    [4, '4 stuks'],
    [1250, '1.250 stuks'],
    [null, ''],
  ])('noemt %j stuks als %j', (packages, text) => {
    expect(formatPackages(packages)).toBe(text);
  });

  it.each([
    [4, 'Koffiebonen', '4 stuks Koffiebonen'],
    [4, null, '4 stuks'],
    [null, 'Koffiebonen', 'Koffiebonen'],
    [null, null, ''],
  ])('zet %j stuks en inhoud %j samen als %j', (packages, goods, text) => {
    expect(formatContents(packages, goods)).toBe(text);
  });

  it('telt de stuks in het busje na elke stop: ophalen erbij, afleveren eraf', () => {
    // Arrange: A (4) en B (2) ophalen, A afleveren, B afleveren; volgorde door elkaar aangeleverd.
    const base = trip(['pending', 'pending', 'pending', 'pending']);
    const plan: Array<[number, 'pickup' | 'delivery', string, number]> = [
      [3, 'delivery', 'B', 2],
      [0, 'pickup', 'A', 4],
      [2, 'delivery', 'A', 4],
      [1, 'pickup', 'B', 2],
    ];
    const stops = plan.map(([sequence, kind, reference, packages]) => ({
      ...base.stops[0]!,
      id: `s${sequence}`,
      sequence,
      kind,
      reference,
      packages,
    }));

    // Act
    const after = ['s0', 's1', 's2', 's3'].map((id) => packagesAfter({ ...base, stops }, id));

    // Assert
    expect(after).toEqual([4, 6, 2, 0]);
  });

  it('telt niet als van een opdracht het aantal stuks onbekend is', () => {
    // Arrange
    const base = trip(['pending', 'pending']);
    const stops = base.stops.map((stop, index) => ({ ...stop, packages: index === 0 ? 3 : null }));

    // Act
    const after = packagesAfter({ ...base, stops }, 's2');

    // Assert: liever niets dan een verkeerd getal.
    expect(after).toBeNull();
  });
});
