import { describe, expect, it } from 'vitest';

import {
  formatDutchDate,
  fromIsoDate,
  longDutchDate,
  parseDutchDate,
  toIsoDate,
  todayIso,
} from '@/lib/dates';

describe('plandatums', () => {
  it.each([
    ['24-09-2026', '2026-09-24'],
    ['1-2-2026', '2026-02-01'],
    ['24/09/2026', '2026-09-24'],
    [' 24.09.2026 ', '2026-09-24'],
    ['29-02-2028', '2028-02-29'],
    ['29-02-2026', null],
    ['31-04-2026', null],
    ['2026-09-24', null],
    ['24-9-26', null],
    ['', null],
  ])('leest %j als %j', (input, expected) => {
    expect(parseDutchDate(input)).toBe(expected);
  });

  it.each([
    ['2026-09-24', '24-09-2026'],
    ['2026-01-05', '05-01-2026'],
    ['2026-02-30', ''],
    ['24-09-2026', ''],
  ])('toont %j als %j', (iso, expected) => {
    expect(formatDutchDate(iso)).toBe(expected);
  });

  it('houdt de kalenderdag vast rond middernacht en zomertijd', () => {
    // Arrange: 23:30 lokale tijd, en de ochtend dat de zomertijd begint (Amsterdam).
    // Draait ook correct in andere tijdzones (gecontroleerd met TZ=Pacific/Auckland en UTC).
    const lateEvening = new Date(2026, 9, 24, 23, 30);
    const earlyMorning = new Date(2026, 2, 29, 0, 15);

    // Act
    const evening = toIsoDate(lateEvening);
    const morning = toIsoDate(earlyMorning);
    const roundTrip = toIsoDate(fromIsoDate('2026-10-25') as Date);

    // Assert
    expect(evening).toBe('2026-10-24');
    expect(morning).toBe('2026-03-29');
    expect(roundTrip).toBe('2026-10-25');
  });

  it('gebruikt de injecteerbare klok voor vandaag', () => {
    expect(todayIso(new Date(2026, 8, 24, 0, 5))).toBe('2026-09-24');
  });

  it('schrijft een datum voluit in het Nederlands', () => {
    expect(longDutchDate('2026-09-24')).toBe('donderdag 24 september 2026');
  });
});
