import { expect, it } from 'vitest';
import { groupAdjacentVisits, moveVisit, progressForRoute } from './visits';
import type { PlannedStop } from './api';
const stop = (id: string, lng: number) =>
  ({ orderStopId: id, orderId: id, coordinates: { lat: 50.9, lng } }) as PlannedStop;
it('groups only adjacent locations and preserves every task id', () => {
  const a = stop('a', 3.2),
    b = stop('b', 3.2),
    c = stop('c', 3.3);
  expect(groupAdjacentVisits([a, b, c]).map((g) => g.stops.length)).toEqual([2, 1]);
  expect(groupAdjacentVisits([a, c, b])).toHaveLength(3);
  expect(moveVisit([a, b, c], 0, 1)).toEqual(['c', 'a', 'b']);
});
it('ignores a different trip of the same vehicle', () => {
  expect(
    progressForRoute({ tripId: 'current', vehicleId: 'van' }, [
      {
        id: 'old',
        vehicleId: 'van',
        status: 'completed',
        stopCount: 2,
        completedCount: 2,
        completedStopIds: [],
      },
    ]),
  ).toBeUndefined();
});
