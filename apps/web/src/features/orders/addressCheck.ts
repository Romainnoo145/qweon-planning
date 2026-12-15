import { ApiError } from '@/lib/api';
import { resolveStop, type Order, type StopKind } from '@/features/orders/api';
import { isLocked, isPendingStop } from '@/features/orders/labels';

export interface StopTask {
  order: Order;
  kind: StopKind;
}

export interface StopOutcome {
  orderId: string;
  kind: StopKind;
  label: string;
  address: string;
  status: 'resolved' | 'ambiguous' | 'not_found' | 'error';
  note: string | null;
}

/** Alle stops van de dag die nog op controle wachten; ingeplande en geannuleerde niet. */
export function pendingStops(orders: Order[]): StopTask[] {
  return orders
    .filter((order) => !isLocked(order))
    .flatMap((order) =>
      (['pickup', 'delivery'] as const)
        .filter((kind) => isPendingStop(order[kind]))
        .map((kind) => ({ order, kind })),
    );
}

export function outcomeOf(order: Order, kind: StopKind): StopOutcome {
  const stop = order[kind];
  const status =
    stop.geocodeStatus === 'ambiguous' || stop.geocodeStatus === 'not_found'
      ? stop.geocodeStatus
      : 'resolved';
  return {
    orderId: order.id,
    kind,
    label: order.reference || order.externalId,
    address: stop.address,
    status,
    note: stop.geocodeNote,
  };
}

interface RunOptions {
  concurrency?: number;
  onResult: (outcome: StopOutcome, order: Order | null) => void;
  resolve?: typeof resolveStop;
}

/**
 * Zoekt de stops op, hooguit `concurrency` tegelijk. Als de adresdienst niet beschikbaar is
 * (PLANNER_UNAVAILABLE) stopt de hele ronde: de stops blijven zoals ze waren en de fout gaat terug
 * naar de aanroeper. Andere fouten gelden alleen voor die ene stop.
 */
export async function runAddressCheck(
  tasks: StopTask[],
  { concurrency = 2, onResult, resolve = resolveStop }: RunOptions,
): Promise<ApiError | null> {
  let next = 0;
  let stopped: ApiError | null = null;

  async function worker() {
    while (!stopped && next < tasks.length) {
      const { order, kind } = tasks[next++]!;
      try {
        const updated = await resolve(order.id, kind);
        if (stopped) return;
        onResult(outcomeOf(updated, kind), updated);
      } catch (error) {
        if (error instanceof ApiError && error.code === 'PLANNER_UNAVAILABLE') {
          stopped ??= error;
          return;
        }
        onResult(
          {
            ...outcomeOf(order, kind),
            status: 'error',
            note: error instanceof ApiError ? error.message : 'Er ging iets mis.',
          },
          null,
        );
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, tasks.length) }, worker));
  return stopped;
}
