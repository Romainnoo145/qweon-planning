import { FileUp, Plus } from 'lucide-react';
import { useState } from 'react';
import { useSearchParams } from 'react-router';

import { EmptyOrders } from '@/components/empty/EmptyOrders';
import { PageHeader } from '@/components/PageHeader';
import { Button } from '@/components/ui/Button';
import { DatePicker } from '@/components/ui/DatePicker';
import { EmptyState } from '@/components/ui/EmptyState';
import { Skeleton } from '@/components/ui/Skeleton';
import { AddressCheck } from '@/features/orders/AddressCheck';
import type { Order, StopKind } from '@/features/orders/api';
import { CorrectionPanel } from '@/features/orders/CorrectionPanel';
import { ImportPanel } from '@/features/orders/ImportPanel';
import {
  filterOrders,
  isStatusFilter,
  type StatusFilter,
  triggerId,
} from '@/features/orders/labels';
import { OrderDetail } from '@/features/orders/OrderDetail';
import { OrderForm } from '@/features/orders/OrderForm';
import { OrderCards, OrdersTable, SearchField, StatusSegments } from '@/features/orders/OrdersList';
import { useOrders, useVehicles } from '@/features/orders/queries';
import { ApiError } from '@/lib/api';
import { formatDutchDate, toIsoDate } from '@/lib/dates';
import { useMediaQuery } from '@/lib/useMediaQuery';
import { useDemo, scenarioDate } from '@/features/demo/context';

/** Planners bereiden de volgende dag voor: zonder datum in de URL is het morgen. */
function tomorrowIso(now: Date = new Date()): string {
  return toIsoDate(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1));
}

/**
 * Radix zet de focus bij sluiten terug op de knop die het paneel opende. Bestaat die knop niet
 * meer (bijvoorbeeld de knop in de lege staat na importeren), dan valt de focus op de pagina;
 * alleen in dat geval gaat hij hierheen.
 */
function restoreFocus(id: string) {
  window.setTimeout(() => {
    window.setTimeout(() => {
      const active = document.activeElement;
      if (active && active !== document.body) return;
      document.getElementById(id)?.focus();
    }, 0);
  }, 0);
}

type Panel =
  | { kind: 'import' }
  | { kind: 'create' }
  | { kind: 'edit'; order: Order }
  | { kind: 'correct'; order: Order; stop: StopKind; returnTo: string };

/** Opdrachten: lijst per plandatum, import, adrescontrole en detail. */
export function OpdrachtenPage() {
  const [params, setParams] = useSearchParams();
  const rawDate = params.get('datum') ?? '';
  const date = scenarioDate(rawDate, useDemo(), tomorrowIso());
  const rawStatus = params.get('status');
  const status: StatusFilter = isStatusFilter(rawStatus) ? rawStatus : 'all';
  // Vanaf een stop in de dagplanning: ?zoek=DT-4812 zet de lijst meteen op die opdracht.
  const [query, setQuery] = useState(() => params.get('zoek') ?? '');
  const [selected, setSelected] = useState<Order | null>(null);
  const [panel, setPanel] = useState<Panel | null>(null);
  const desktop = useMediaQuery('(min-width: 768px)');

  const orders = useOrders(date);
  const vehicles = useVehicles();

  function update(next: { datum?: string; status?: StatusFilter }) {
    setParams(
      (previous) => {
        const merged = new URLSearchParams(previous);
        if (next.datum !== undefined) merged.set('datum', next.datum);
        if (next.status !== undefined) {
          if (next.status === 'all') merged.delete('status');
          else merged.set('status', next.status);
        }
        return merged;
      },
      { replace: true },
    );
  }

  const all = orders.data?.orders ?? [];
  const visible = filterOrders(
    status === 'all' ? all : all.filter((order) => order.status === status),
    query,
  );
  // Detail volgt de lijst, zodat een wijziging elders (bijvoorbeeld adrescontrole) direct zichtbaar is.
  const current = selected ? (all.find((order) => order.id === selected.id) ?? selected) : null;

  function closePanel(returnTo: string) {
    setPanel(null);
    restoreFocus(returnTo);
  }

  let content;
  if (orders.isPending) {
    content = (
      <div aria-busy="true" className="flex flex-col gap-2">
        <span className="sr-only" role="status">
          Opdrachten laden
        </span>
        {Array.from({ length: 5 }, (_, index) => (
          <Skeleton key={index} className="h-16 w-full md:h-12" />
        ))}
      </div>
    );
  } else if (orders.isError) {
    content = (
      <div
        role="alert"
        className="flex flex-col items-start gap-3 rounded-2xl border border-gray-200 bg-white p-4"
      >
        <p className="text-qw-body">
          {orders.error instanceof ApiError
            ? orders.error.message
            : 'De opdrachten konden niet worden geladen.'}
        </p>
        <Button variant="secondary" onClick={() => void orders.refetch()}>
          Opnieuw proberen
        </Button>
      </div>
    );
  } else if (all.length === 0) {
    content = (
      <EmptyState
        className="rounded-2xl border border-gray-200 bg-white"
        illustration={EmptyOrders}
        title={`Geen opdrachten op ${formatDutchDate(date)}`}
        description="Voeg een opdracht toe om deze dag te plannen."
        action={
          <Button onClick={() => setPanel({ kind: 'create' })}>
            <Plus aria-hidden="true" />
            Opdracht toevoegen
          </Button>
        }
      />
    );
  } else if (visible.length === 0) {
    content = (
      <div className="flex flex-col items-start gap-3 border-t border-gray-100 px-5 py-6">
        <p className="text-theme-sm text-gray-500">Geen opdrachten gevonden met dit filter.</p>
        <Button
          variant="secondary"
          onClick={() => {
            setQuery('');
            update({ status: 'all' });
          }}
        >
          Filter wissen
        </Button>
      </div>
    );
  } else {
    const label = `Opdrachten op ${formatDutchDate(date)}`;
    content = desktop ? (
      <div className="min-w-0">
        <OrdersTable orders={visible} vehicles={vehicles.data} label={label} onOpen={setSelected} />
      </div>
    ) : (
      <OrderCards orders={visible} vehicles={vehicles.data} label={label} onOpen={setSelected} />
    );
  }

  // Vorm naar TailAdmin/free-nextjs-admin-dashboard (MIT): paginakop met acties rechts, melding
  // (ui/alert/Alert.tsx), daarna één kaart met werkbalk en tabel (ecommerce/RecentOrders.tsx).
  const tableCard = !orders.isPending && !orders.isError && all.length > 0;
  return (
    <div className="flex min-w-0 flex-col pb-8">
      <PageHeader
        title="Opdrachten"
        actions={
          <>
            <DatePicker
              label="Plandatum"
              value={date}
              onChange={(iso) => {
                if (iso) update({ datum: iso });
              }}
              className="w-full sm:w-44 [&_label]:sr-only"
            />
            <Button
              id="opdracht-toevoegen"
              variant="secondary"
              onClick={() => setPanel({ kind: 'create' })}
            >
              <Plus aria-hidden="true" />
              Toevoegen
            </Button>
            <Button id="opdrachten-importeren" onClick={() => setPanel({ kind: 'import' })}>
              <FileUp aria-hidden="true" />
              Importeren
            </Button>
          </>
        }
      />
      <div className="flex min-w-0 flex-col gap-4 px-4 pb-8 md:px-6">
        {orders.data ? (
          <AddressCheck
            key={date}
            orders={all}
            onCorrect={(order, stop) =>
              setPanel({ kind: 'correct', order, stop, returnTo: 'opdrachten-importeren' })
            }
          />
        ) : null}
        {tableCard ? (
          <section className="min-w-0 rounded-2xl border border-gray-200 bg-white">
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-5">
              <StatusSegments
                value={status}
                counts={orders.data?.counts}
                onChange={(value) => update({ status: value })}
              />
              <SearchField value={query} onChange={setQuery} />
            </div>
            <div className={desktop ? 'min-w-0' : 'border-t border-gray-100 p-3'}>{content}</div>
          </section>
        ) : (
          content
        )}
      </div>

      {current ? (
        <OrderDetail
          order={current}
          vehicles={vehicles.data}
          returnFocusId={triggerId(current)}
          onClose={() => setSelected(null)}
          onEdit={() => setPanel({ kind: 'edit', order: current })}
          onCorrect={(stop) =>
            setPanel({ kind: 'correct', order: current, stop, returnTo: 'detail-bewerken' })
          }
          onUpdated={setSelected}
        />
      ) : null}

      {panel?.kind === 'import' ? (
        <ImportPanel
          pageDate={date}
          onClose={() => closePanel('opdrachten-importeren')}
          onImported={(importDate) => {
            closePanel('opdrachten-importeren');
            setSelected(null);
            update({ datum: importDate, status: 'all' });
          }}
        />
      ) : null}
      {panel?.kind === 'create' || panel?.kind === 'edit' ? (
        <OrderForm
          order={panel.kind === 'edit' ? (current ?? panel.order) : null}
          date={date}
          onClose={() =>
            closePanel(panel.kind === 'edit' ? 'detail-bewerken' : 'opdracht-toevoegen')
          }
          onSaved={(saved) => {
            if (panel.kind === 'edit') {
              setSelected(saved);
              closePanel('detail-bewerken');
            } else {
              closePanel('opdracht-toevoegen');
              if (saved.date !== date) update({ datum: saved.date });
            }
          }}
        />
      ) : null}
      {panel?.kind === 'correct' ? (
        <CorrectionPanel
          order={all.find((order) => order.id === panel.order.id) ?? panel.order}
          kind={panel.stop}
          onClose={() => closePanel(panel.returnTo)}
          onUpdated={(order) => {
            if (selected?.id === order.id) setSelected(order);
          }}
        />
      ) : null}
    </div>
  );
}
