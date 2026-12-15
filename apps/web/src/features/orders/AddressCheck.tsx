import { useQueryClient } from '@tanstack/react-query';
import { TriangleAlert } from 'lucide-react';
import { useState } from 'react';

import { Badge, StopKindBadge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import type { Order, StopKind } from '@/features/orders/api';
import {
  outcomeOf,
  pendingStops,
  runAddressCheck,
  type StopOutcome,
} from '@/features/orders/addressCheck';
import { needsCorrection } from '@/features/orders/labels';
import { storeOrder } from '@/features/orders/queries';

const OUTCOME_LABEL: Record<StopOutcome['status'], string> = {
  resolved: 'Gevonden',
  ambiguous: 'Meerdere adressen',
  not_found: 'Niet gevonden',
  error: 'Niet gelukt',
};

function OutcomeStatus({ status }: { status: StopOutcome['status'] }) {
  if (status === 'resolved') return <Badge variant="positive">{OUTCOME_LABEL.resolved}</Badge>;
  return (
    <Badge variant={status === 'ambiguous' ? 'attention' : 'danger'}>{OUTCOME_LABEL[status]}</Badge>
  );
}

interface AddressCheckProps {
  orders: Order[];
  onCorrect: (order: Order, kind: StopKind) => void;
}

/**
 * Adrescontrole voor de hele dag: zoekt alle stops zonder locatie op (twee tegelijk), toont de
 * voortgang voor screenreaders en per stop de uitkomst. Stops die niet of dubbel gevonden zijn
 * blijven in de lijst staan tot ze gecorrigeerd zijn, ook na verversen.
 *
 * Vorm naar TailAdmin/free-nextjs-admin-dashboard, ui/alert/Alert.tsx (MIT), variant warning:
 * rounded-xl, volle rand en zachte tint, icoon links, titel sm semibold gray-800, uitleg gray-500.
 * Het icoon is donkerder dan bij TailAdmin (5,2:1 in plaats van 3,3:1).
 */
export function AddressCheck({ orders, onCorrect }: AddressCheckProps) {
  const queryClient = useQueryClient();
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [results, setResults] = useState<StopOutcome[]>([]);
  const [error, setError] = useState<string>();

  const pending = pendingStops(orders);
  // Uitkomsten van deze ronde, plus stops die al eerder op correctie wachtten.
  const seen = new Set(results.map((result) => `${result.orderId}:${result.kind}`));
  const open = orders.flatMap((order) =>
    (['pickup', 'delivery'] as const)
      .filter((kind) => needsCorrection(order[kind]) && !seen.has(`${order.id}:${kind}`))
      .map((kind) => outcomeOf(order, kind)),
  );
  const current = results.map((result) => {
    const order = orders.find((item) => item.id === result.orderId);
    if (!order || result.status === 'error') return result;
    return outcomeOf(order, result.kind);
  });
  const shown = [...current, ...open];

  async function run() {
    const tasks = pendingStops(orders);
    if (tasks.length === 0) return;
    setRunning(true);
    setError(undefined);
    setResults([]);
    setProgress({ done: 0, total: tasks.length });
    const failure = await runAddressCheck(tasks, {
      onResult: (outcome, updated) => {
        if (updated) storeOrder(queryClient, updated);
        setResults((previous) => [...previous, outcome]);
        setProgress((previous) => ({ ...previous, done: previous.done + 1 }));
      },
    });
    if (failure) {
      setError(
        `${failure.message} De controle is gestopt; er is niets verloren gegaan. Probeer het later opnieuw.`,
      );
    }
    setRunning(false);
  }

  if (pending.length === 0 && shown.length === 0 && !error && !running) return null;

  const status = running
    ? `Adressen controleren: ${progress.done} van ${progress.total}`
    : progress.total > 0
      ? `Adrescontrole klaar: ${progress.done} van ${progress.total} gecontroleerd`
      : '';

  return (
    <section
      aria-labelledby="adrescontrole-titel"
      className="flex flex-col gap-3 rounded-xl border border-warning-500 bg-warning-50 p-4"
    >
      <div className="grid grid-cols-[auto_1fr] items-start gap-x-3 gap-y-3 sm:grid-cols-[auto_1fr_auto] sm:items-center">
        <TriangleAlert
          aria-hidden="true"
          className="mt-0.5 size-5 shrink-0 text-warning-700 sm:mt-0"
        />
        <div className="flex min-w-0 flex-col gap-0.5">
          <h2 id="adrescontrole-titel" className="text-theme-sm font-semibold text-gray-800">
            {pending.length === 1
              ? '1 adres nog niet gecontroleerd'
              : pending.length > 1
                ? `${pending.length} adressen nog niet gecontroleerd`
                : shown.length > 0
                  ? `${shown.filter((result) => result.status !== 'resolved').length} adressen vragen aandacht`
                  : 'Alle adressen gecontroleerd'}
          </h2>
          <p className="text-theme-sm text-gray-500">
            Opdrachten gaan pas mee in een voorstel als beide adressen kloppen.
          </p>
        </div>
        {pending.length > 0 || running ? (
          <Button
            variant="secondary"
            size="sm"
            className="col-start-2 justify-self-start max-sm:min-h-11 sm:col-start-3"
            onClick={() => void run()}
            pending={running}
          >
            Adressen controleren
          </Button>
        ) : null}
      </div>
      <p role="status" aria-live="polite" className="text-theme-sm text-gray-700 empty:hidden">
        {status}
      </p>
      {error ? (
        <p role="alert" className="text-theme-sm font-medium text-qw-danger">
          {error}
        </p>
      ) : null}
      {shown.length > 0 ? (
        <ul
          aria-label="Uitkomst per stop"
          className="flex flex-col rounded-lg border border-gray-200 bg-white px-3"
        >
          {shown.map((result) => (
            <li
              key={`${result.orderId}:${result.kind}`}
              className="flex flex-col gap-2 border-t border-gray-100 py-3 first:border-t-0 sm:flex-row sm:items-center sm:gap-3"
            >
              <div className="flex min-w-0 flex-1 items-start gap-3">
                <StopKindBadge kind={result.kind} className="mt-0.5 shrink-0" />
                <div className="min-w-0 flex-1">
                  <p className="text-theme-sm break-words text-gray-800">
                    <span className="font-medium">{result.label}</span>, {result.address}
                  </p>
                  {result.note && result.status !== 'resolved' ? (
                    <p className="text-theme-xs text-gray-500">{result.note}</p>
                  ) : null}
                </div>
              </div>
              <div className="flex items-center gap-3 ps-0 sm:ps-0">
                <OutcomeStatus status={result.status} />
                {result.status === 'ambiguous' || result.status === 'not_found' ? (
                  <Button
                    variant="secondary"
                    size="sm"
                    className="max-md:min-h-11"
                    onClick={() => {
                      const order = orders.find((item) => item.id === result.orderId);
                      if (order) onCorrect(order, result.kind);
                    }}
                  >
                    Corrigeren
                    <span className="sr-only">
                      {` ${result.kind === 'pickup' ? 'ophaaladres' : 'afleveradres'} ${result.label}`}
                    </span>
                  </Button>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
