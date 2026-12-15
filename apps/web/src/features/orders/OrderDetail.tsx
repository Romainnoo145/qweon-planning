import { useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { toast } from 'sonner';

import { StopKindBadge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/Dialog';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/Sheet';
import {
  cancelOrder,
  resolveStop,
  type Order,
  type StopKind,
  type Vehicle,
} from '@/features/orders/api';
import {
  formatDecimal,
  formatPackages,
  formatWeight,
  GEOCODE_LABELS,
  isLocked,
  lockReason,
  needsCorrection,
} from '@/features/orders/labels';
import { OrderStatus } from '@/features/orders/OrdersList';
import { storeOrder } from '@/features/orders/queries';
import { ApiError } from '@/lib/api';
import { formatDutchDate } from '@/lib/dates';
import { useMediaQuery } from '@/lib/useMediaQuery';

interface OrderDetailProps {
  order: Order;
  vehicles: Vehicle[] | undefined;
  onClose: () => void;
  onEdit: () => void;
  onCorrect: (kind: StopKind) => void;
  onUpdated: (order: Order) => void;
  /** Waar de focus naartoe gaat na sluiten (de knop of kaart waarmee hij openging). */
  returnFocusId: string;
}

function StopBlock({
  order,
  kind,
  onCorrect,
  onUpdated,
}: Pick<OrderDetailProps, 'order' | 'onCorrect' | 'onUpdated'> & { kind: StopKind }) {
  const queryClient = useQueryClient();
  const stop = order[kind];
  const [checking, setChecking] = useState(false);
  const [message, setMessage] = useState<string>();
  const locked = isLocked(order);

  async function check() {
    setChecking(true);
    setMessage(undefined);
    try {
      const updated = await resolveStop(order.id, kind);
      storeOrder(queryClient, updated);
      onUpdated(updated);
      const next = updated[kind];
      setMessage(
        next.geocodeStatus === 'resolved'
          ? 'Adres gevonden.'
          : (next.geocodeNote ?? GEOCODE_LABELS[next.geocodeStatus]),
      );
    } catch (error) {
      setMessage(error instanceof ApiError ? error.message : 'Er ging iets mis.');
    } finally {
      setChecking(false);
    }
  }

  const label = kind === 'pickup' ? 'ophaaladres' : 'afleveradres';
  return (
    <section
      aria-label={kind === 'pickup' ? 'Ophalen' : 'Afleveren'}
      className="flex flex-col gap-2"
    >
      <div>
        <div className="mb-1 flex items-start justify-between gap-3">
          <p className="min-w-0 text-qw-body font-semibold break-words">
            {stop.name || (kind === 'pickup' ? 'Ophaaladres' : 'Afleveradres')}
          </p>
          <StopKindBadge kind={kind} className="shrink-0" />
        </div>
        <p className="text-qw-body break-words">{stop.address}</p>
      </div>
      <p className="text-qw-meta text-qw-secondary">
        {GEOCODE_LABELS[stop.geocodeStatus]}
        {stop.geocodeNote ? `: ${stop.geocodeNote}` : ''}
      </p>
      {locked ? null : (
        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            size="sm"
            className="max-md:min-h-11"
            pending={checking}
            onClick={() => void check()}
            aria-label={`Adres controleren (${label})`}
          >
            Adres controleren
          </Button>
          {needsCorrection(stop) ? (
            <Button
              variant="secondary"
              size="sm"
              className="max-md:min-h-11"
              onClick={() => onCorrect(kind)}
              aria-label={`Corrigeren (${label})`}
            >
              Corrigeren
            </Button>
          ) : null}
        </div>
      )}
      <p role="status" className="text-qw-meta empty:hidden">
        {message}
      </p>
    </section>
  );
}

/** Detailpaneel: rechts op desktop, onderin op mobiel. */
export function OrderDetail({
  order,
  vehicles,
  onClose,
  onEdit,
  onCorrect,
  onUpdated,
  returnFocusId,
}: OrderDetailProps) {
  const queryClient = useQueryClient();
  const desktop = useMediaQuery('(min-width: 768px)');
  const [confirming, setConfirming] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState<string>();
  const cancelButton = useRef<HTMLButtonElement>(null);
  const reason = lockReason(order);
  const vehicle = vehicles?.find((item) => item.id === order.preferredVehicleId)?.name;

  async function cancel() {
    setCancelling(true);
    setCancelError(undefined);
    try {
      const updated = await cancelOrder(order.id, order.revision);
      storeOrder(queryClient, updated);
      onUpdated(updated);
      setConfirming(false);
      toast.success('Opdracht geannuleerd');
    } catch (error) {
      setCancelError(error instanceof ApiError ? error.message : 'Er ging iets mis.');
    } finally {
      setCancelling(false);
    }
  }

  const facts: Array<[string, string]> = [
    ['Plandatum', formatDutchDate(order.date)],
    ['Inhoud', order.goods ?? 'Onbekend'],
    ['Aantal stuks', formatPackages(order.packages) || 'Onbekend'],
    ['Gewicht', formatWeight(order.weightKg) || 'Onbekend'],
  ];
  if (order.volumeM3 !== null) facts.push(['Volume', formatDecimal(order.volumeM3, 'm³')]);
  if (order.loadMeters !== null) facts.push(['Laadmeters', formatDecimal(order.loadMeters, 'm')]);
  facts.push(['Vast busje', vehicle ?? 'Geen']);

  return (
    <Sheet open onOpenChange={(open) => (open ? undefined : onClose())}>
      <SheetContent
        side={desktop ? 'right' : 'bottom'}
        className="gap-0 sm:max-w-md"
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          document.getElementById(returnFocusId)?.focus();
        }}
      >
        <SheetHeader className="pr-16">
          <div className="flex items-start justify-between gap-3">
            <SheetTitle className="min-w-0 break-words">
              {order.reference || order.externalId}
            </SheetTitle>
            <div className="shrink-0 text-right">
              <OrderStatus order={order} />
            </div>
          </div>
          <SheetDescription>Opdrachtnummer {order.externalId}</SheetDescription>
        </SheetHeader>

        <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-4 pb-4">
          {reason ? <p className="rounded-qw bg-qw-mist p-3 text-qw-meta">{reason}</p> : null}
          {order.issues.length > 0 ? (
            <section aria-labelledby="detail-problemen" className="flex flex-col gap-1">
              <h3 id="detail-problemen" className="text-qw-heading">
                Nog te regelen
              </h3>
              <ul className="list-disc ps-5 text-qw-body">
                {order.issues.map((issue) => (
                  <li key={issue}>{issue}</li>
                ))}
              </ul>
            </section>
          ) : null}
          <StopBlock order={order} kind="pickup" onCorrect={onCorrect} onUpdated={onUpdated} />
          <StopBlock order={order} kind="delivery" onCorrect={onCorrect} onUpdated={onUpdated} />
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-qw-body">
            {facts.map(([term, value]) => (
              <div key={term} className="contents">
                <dt className="text-qw-secondary">{term}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
          {order.note ? (
            <section aria-labelledby="detail-notitie" className="flex flex-col gap-1">
              <h3 id="detail-notitie" className="text-qw-heading">
                Notitie
              </h3>
              <p className="text-qw-body break-words whitespace-pre-line">{order.note}</p>
            </section>
          ) : null}
        </div>

        {reason ? null : (
          <SheetFooter className="flex-row flex-wrap">
            <Button id="detail-bewerken" onClick={onEdit}>
              Bewerken
            </Button>
            <Button ref={cancelButton} variant="ghost" onClick={() => setConfirming(true)}>
              Annuleren
            </Button>
          </SheetFooter>
        )}
      </SheetContent>

      <Dialog open={confirming} onOpenChange={setConfirming}>
        <DialogContent
          onCloseAutoFocus={(event) => {
            // Na annuleren is de knop weg; dan terug naar Sluiten van het detailpaneel.
            event.preventDefault();
            const fallback = document.querySelector<HTMLElement>(
              '[data-slot="sheet-content"] [data-slot="sheet-close"]',
            );
            (cancelButton.current ?? fallback)?.focus();
          }}
        >
          <DialogHeader>
            <DialogTitle>Opdracht annuleren?</DialogTitle>
            <DialogDescription>
              {`${order.reference || order.externalId} wordt niet meer ingepland. Dit kun je niet ongedaan maken.`}
            </DialogDescription>
          </DialogHeader>
          {cancelError ? (
            <p role="alert" className="text-qw-meta font-medium text-qw-danger">
              {cancelError}
            </p>
          ) : null}
          <DialogFooter>
            <Button variant="secondary" onClick={() => setConfirming(false)}>
              Terug
            </Button>
            <Button variant="destructive" pending={cancelling} onClick={() => void cancel()}>
              Opdracht annuleren
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Sheet>
  );
}
