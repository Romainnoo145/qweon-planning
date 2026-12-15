import { ApiError, NetworkError } from '@/lib/api-client';
import type { Trip } from '@/lib/api-schemas';

import {
  createCompletionQueue,
  type PendingCompletion,
  type QueueStorage,
  withPending,
} from './completion-queue';

function memoryStorage(
  initial: PendingCompletion[] = [],
): QueueStorage & { items: () => PendingCompletion[] } {
  let items = [...initial];
  return {
    load: async () => [...items],
    save: async (next) => {
      items = [...next];
    },
    items: () => items,
  };
}

function trip(stops: Array<{ id: string; status?: 'pending' | 'completed' }>): Trip {
  return {
    id: 't1',
    date: '2026-09-25',
    status: 'released',
    revision: 1,
    vehicle: { id: 'v1', name: 'Bus 1', plate: null, color: 'petrol' },
    distanceMeters: 1000,
    durationSeconds: 600,
    geometry: null,
    stops: stops.map((stop, index) => ({
      id: stop.id,
      sequence: index,
      kind: index % 2 === 0 ? 'pickup' : 'delivery',
      reference: `R${index}`,
      name: null,
      address: `Straat ${index}`,
      note: null,
      packages: null,
      goods: null,
      coordinates: { lat: 52, lng: 5 },
      demand: null,
      load: null,
      status: stop.status ?? 'pending',
      completedAt: null,
    })),
  };
}

function keys() {
  let n = 0;
  return () => `key-${++n}`;
}

describe('wachtrij voor afmelden', () => {
  it('meldt twee keer tikken als één afmelding met dezelfde sleutel', async () => {
    // Arrange
    const storage = memoryStorage();
    const queue = createCompletionQueue({ storage, send: jest.fn(), newKey: keys() });

    // Act
    const first = await queue.enqueue('s1', new Date('2026-09-25T08:00:00Z'));
    const second = await queue.enqueue('s1', new Date('2026-09-25T08:00:05Z'));

    // Assert
    expect(second).toEqual(first);
    expect(storage.items()).toHaveLength(1);
    expect(first.completedAt).toBe('2026-09-25T08:00:00.000Z');
  });

  it('bewaart de afmelding zonder verbinding en verstuurt hem later met dezelfde sleutel', async () => {
    // Arrange
    const storage = memoryStorage();
    const send = jest
      .fn()
      .mockRejectedValueOnce(new NetworkError())
      .mockResolvedValueOnce(trip([{ id: 's1', status: 'completed' }]));
    const queue = createCompletionQueue({ storage, send, newKey: keys() });
    await queue.enqueue('s1', new Date('2026-09-25T08:00:00Z'));

    // Act
    const offline = await queue.flush();
    const later = await queue.flush();

    // Assert
    expect(offline).toEqual({ kind: 'offline', remaining: 1 });
    expect(later.kind).toBe('done');
    expect(send).toHaveBeenCalledTimes(2);
    expect(send.mock.calls[0][0].idempotencyKey).toBe(send.mock.calls[1][0].idempotencyKey);
    expect(storage.items()).toEqual([]);
  });

  it('houdt een serverstoring (5xx) vast en probeert later opnieuw', async () => {
    // Arrange
    const storage = memoryStorage();
    const send = jest.fn().mockRejectedValue(new ApiError(503, 'HTTP_503', 'Storing'));
    const queue = createCompletionQueue({ storage, send, newKey: keys() });
    await queue.enqueue('s1', new Date());

    // Act
    const result = await queue.flush();

    // Assert
    expect(result).toEqual({ kind: 'offline', remaining: 1 });
    expect(storage.items()).toHaveLength(1);
  });

  it('geeft een afwijzing (4xx) terug aan de chauffeur en herhaalt hem niet', async () => {
    // Arrange
    const storage = memoryStorage();
    const rejection = new ApiError(409, 'PICKUP_FIRST', 'Haal eerst R0 op.');
    const send = jest.fn().mockRejectedValue(rejection);
    const queue = createCompletionQueue({ storage, send, newKey: keys() });
    await queue.enqueue('s2', new Date());

    // Act
    const result = await queue.flush();
    const again = await queue.flush();

    // Assert
    expect(result).toMatchObject({ kind: 'rejected', error: rejection, item: { stopId: 's2' } });
    expect(again).toEqual({ kind: 'done', trip: null });
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('verstuurt in volgorde en stopt bij de eerste die niet lukt', async () => {
    // Arrange
    const storage = memoryStorage();
    const sent: string[] = [];
    const send = jest.fn(async (item: PendingCompletion) => {
      sent.push(item.stopId);
      if (item.stopId === 's2') throw new NetworkError();
      return trip([{ id: item.stopId, status: 'completed' }]);
    });
    const queue = createCompletionQueue({ storage, send, newKey: keys() });
    await queue.enqueue('s1', new Date());
    await queue.enqueue('s2', new Date());
    await queue.enqueue('s3', new Date());

    // Act
    const result = await queue.flush();

    // Assert
    expect(sent).toEqual(['s1', 's2']);
    expect(result).toEqual({ kind: 'offline', remaining: 2 });
    expect(storage.items().map((item) => item.stopId)).toEqual(['s2', 's3']);
  });

  it('voert gelijktijdige flushes één keer uit', async () => {
    // Arrange
    const storage = memoryStorage();
    let release: (value: Trip) => void = () => {};
    const send = jest.fn(
      () =>
        new Promise<Trip>((resolve) => {
          release = resolve;
        }),
    );
    const queue = createCompletionQueue({ storage, send, newKey: keys() });
    await queue.enqueue('s1', new Date());

    // Act
    const a = queue.flush();
    const b = queue.flush();
    await Promise.resolve();
    await Promise.resolve();
    release(trip([{ id: 's1', status: 'completed' }]));
    await Promise.all([a, b]);

    // Assert
    expect(send).toHaveBeenCalledTimes(1);
    expect(a).toBe(b);
  });

  it('toont stops uit de wachtrij al als afgemeld', () => {
    // Arrange
    const current = trip([{ id: 's1' }, { id: 's2' }]);

    // Act
    const shown = withPending(current, [
      { stopId: 's1', idempotencyKey: 'k', completedAt: '2026-09-25T08:00:00.000Z' },
    ]);

    // Assert
    expect(shown.stops.map((stop) => stop.status)).toEqual(['completed', 'pending']);
    expect(shown.stops[0]?.completedAt).toBe('2026-09-25T08:00:00.000Z');
    expect(current.stops[0]?.status).toBe('pending');
  });
});
