// Wachtrij voor "stop afmelden" (taak 12). Eisen:
//  - Nooit dubbel: iedere afmelding krijgt één vaste idempotency-key die bij iedere herhaling
//    gelijk blijft; de API geeft voor een al afgemelde stop gewoon dezelfde rit terug.
//  - Werkt zonder verbinding: de afmelding staat meteen in de wachtrij (met het tijdstip van de
//    chauffeur) en wordt verstuurd zodra het kan, in volgorde.
//  - Een afwijzing door de server (bijvoorbeeld eerst ophalen) wordt niet eindeloos herhaald: die
//    gaat met de melding terug naar de chauffeur.
// Pure logica met ingespoten opslag en verzending, zodat het zonder toestel te testen is.
import { ApiError, NetworkError } from '@/lib/api-client';
import type { Trip } from '@/lib/api-schemas';

export interface PendingCompletion {
  stopId: string;
  idempotencyKey: string;
  /** Tijdstip waarop de chauffeur afmeldde (ISO); de API begrenst het zelf. */
  completedAt: string;
}

export interface QueueStorage {
  load: () => Promise<PendingCompletion[]>;
  save: (items: PendingCompletion[]) => Promise<void>;
}

export type SendCompletion = (item: PendingCompletion) => Promise<Trip>;

export type FlushResult =
  | { kind: 'done'; trip: Trip | null }
  | { kind: 'offline'; remaining: number }
  | { kind: 'rejected'; item: PendingCompletion; error: ApiError; trip: Trip | null };

export interface CompletionQueue {
  enqueue: (stopId: string, completedAt: Date) => Promise<PendingCompletion>;
  flush: () => Promise<FlushResult>;
  pending: () => Promise<PendingCompletion[]>;
}

export function createCompletionQueue({
  storage,
  send,
  newKey,
}: {
  storage: QueueStorage;
  send: SendCompletion;
  newKey: () => string;
}): CompletionQueue {
  // Eén flush tegelijk: twee gelijktijdige flushes zouden dezelfde stop twee keer versturen (met
  // dezelfde sleutel, dus veilig, maar wel dubbel verkeer en een verwarrende volgorde).
  let running: Promise<FlushResult> | null = null;

  async function enqueue(stopId: string, completedAt: Date): Promise<PendingCompletion> {
    const items = await storage.load();
    const existing = items.find((item) => item.stopId === stopId);
    if (existing) return existing; // Twee keer tikken = één afmelding met dezelfde sleutel.
    const item = { stopId, idempotencyKey: newKey(), completedAt: completedAt.toISOString() };
    await storage.save([...items, item]);
    return item;
  }

  async function runFlush(): Promise<FlushResult> {
    let trip: Trip | null = null;
    for (;;) {
      const items = await storage.load();
      const next = items[0];
      if (!next) return { kind: 'done', trip };
      try {
        trip = await send(next);
      } catch (error) {
        if (error instanceof NetworkError) return { kind: 'offline', remaining: items.length };
        if (error instanceof ApiError && error.status >= 500) {
          return { kind: 'offline', remaining: items.length };
        }
        if (error instanceof ApiError) {
          // 4xx: de server wijst deze afmelding af. Uit de wachtrij, terug naar de chauffeur.
          await storage.save(items.slice(1));
          return { kind: 'rejected', item: next, error, trip };
        }
        throw error;
      }
      // Alleen deze ene weghalen; intussen toegevoegde afmeldingen blijven staan.
      const now = await storage.load();
      await storage.save(now.filter((item) => item.idempotencyKey !== next.idempotencyKey));
    }
  }

  function flush(): Promise<FlushResult> {
    if (!running) {
      running = runFlush().finally(() => {
        running = null;
      });
    }
    return running;
  }

  return { enqueue, flush, pending: () => storage.load() };
}

/**
 * Toont de rit zoals de chauffeur hem ziet: stops die in de wachtrij staan gelden al als afgemeld,
 * ook als de server ze nog niet heeft.
 */
export function withPending(trip: Trip, pending: PendingCompletion[]): Trip {
  if (pending.length === 0) return trip;
  const byStop = new Map(pending.map((item) => [item.stopId, item]));
  return {
    ...trip,
    stops: trip.stops.map((stop) => {
      const item = byStop.get(stop.id);
      return item && stop.status === 'pending'
        ? { ...stop, status: 'completed' as const, completedAt: item.completedAt }
        : stop;
    }),
  };
}
