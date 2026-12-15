import { Accessibility } from '@dnd-kit/dom';
import { DragDropProvider } from '@dnd-kit/react';
import { isSortable, useSortable } from '@dnd-kit/react/sortable';
import { Check, Ellipsis, GripVertical, Package } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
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
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/DropdownMenu';
import { NativeSelect } from '@/components/ui/NativeSelect';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/Popover';
import type { Order } from '@/features/orders/api';
import type { PlannedStop } from './api';
import { groupAdjacentVisits, sameLocation, type VisitGroup } from './visits';
import { StopLoad } from './StopLoad';
import { cn } from '@/lib/utils';

type Props = {
  vehicleName: string;
  stops: PlannedStop[];
  depot?: { lat: number; lng: number };
  editable: boolean;
  pending: boolean;
  completed?: ReadonlySet<string>;
  onMove: (from: number, to: number) => void;
  onTransfer?: (orderIds: string[], label: string) => void;
  shipments?: { date: string; orders: ReadonlyMap<string, Order> | undefined };
};
const DUTCH_ACCESSIBILITY_OPTIONS: NonNullable<ConstructorParameters<typeof Accessibility>[1]> = {
  screenReaderInstructions: {
    draggable:
      'Druk op spatie om de stop op te pakken. Verplaats met de pijltjestoetsen en druk op spatie om los te laten. Escape annuleert. Je kunt ook Verplaatsen kiezen in het stopmenu.',
  },
  announcements: {
    dragstart: () => 'Stop opgepakt.',
    dragover: ({ operation: { source } }) =>
      isSortable(source) ? `Op plek ${source.index + 1}.` : undefined,
    dragend: ({ canceled }) => (canceled ? 'Verplaatsen geannuleerd.' : 'Stop losgelaten.'),
  },
};
const DUTCH_ACCESSIBILITY = Accessibility.configure(DUTCH_ACCESSIBILITY_OPTIONS);

/** Consecutive tasks at the same coordinates share a numbered physical stop, never a customer accordion. */
export function RouteStopList({
  vehicleName,
  stops,
  depot,
  editable,
  pending,
  completed,
  onMove,
  onTransfer,
  shipments,
}: Props) {
  const visits = groupAdjacentVisits(stops);
  const [moving, setMoving] = useState<number | null>(null);
  const [destination, setDestination] = useState('');
  const fixed = (index: number) => sameLocation(visits[index]?.coordinates ?? null, depot ?? null);
  const rows = (
    <ol aria-label={`Stops van ${vehicleName}`} className="flex flex-col">
      {visits.map((visit, index) => {
        const props = {
          visit,
          index,
          last: index === visits.length - 1,
          depot: fixed(index),
          completed,
          shipments,
          actions:
            editable && !fixed(index) ? (
              <DropdownMenu>
                <DropdownMenuTrigger
                  aria-label={`Acties voor stop ${index + 1}`}
                  disabled={pending}
                  className="flex size-8 shrink-0 items-center justify-center rounded-md text-gray-500 hover:bg-gray-100 focus-visible:outline-2 focus-visible:outline-qw-forest"
                >
                  <Ellipsis aria-hidden="true" className="size-4" />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem
                    onSelect={() => {
                      setMoving(index);
                      setDestination(String(index));
                    }}
                  >
                    Verplaatsen…
                  </DropdownMenuItem>
                  {onTransfer && (
                    <DropdownMenuItem
                      onSelect={() =>
                        onTransfer(
                          [...new Set(visit.stops.map((s) => s.orderId))],
                          visit.stops[0]!.name || visit.stops[0]!.address,
                        )
                      }
                    >
                      Naar ander busje…
                    </DropdownMenuItem>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            ) : null,
        };
        return editable ? (
          <SortableRouteStop key={visit.key} {...props} disabled={fixed(index) || pending} />
        ) : (
          <RouteStopView key={visit.key} {...props} />
        );
      })}
    </ol>
  );
  return (
    <>
      {editable ? (
        <DragDropProvider
          plugins={(defaults) => [...defaults, DUTCH_ACCESSIBILITY]}
          onDragEnd={(event) => {
            const { source } = event.operation;
            if (pending || event.canceled || !isSortable(source)) return;
            if (
              source.index !== source.initialIndex &&
              !fixed(source.index) &&
              !fixed(source.initialIndex)
            )
              onMove(source.initialIndex, source.index);
          }}
        >
          {rows}
        </DragDropProvider>
      ) : (
        rows
      )}
      <Dialog
        open={moving !== null}
        onOpenChange={(open) => {
          if (!open) setMoving(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Stop verplaatsen</DialogTitle>
            <DialogDescription>
              Kies de nieuwe plek in de route. Vertrek en terugkomst bij het depot blijven vast
              staan.
            </DialogDescription>
          </DialogHeader>
          <label className="flex flex-col gap-2 text-sm font-medium">
            Nieuwe positie
            <NativeSelect
              value={destination}
              onChange={(event) => setDestination(event.target.value)}
            >
              {visits.map((visit, index) =>
                fixed(index) ? null : (
                  <option key={visit.key} value={index}>
                    {index + 1} · {visit.stops[0]?.name || visit.stops[0]?.address}
                  </option>
                ),
              )}
            </NativeSelect>
          </label>
          <DialogFooter>
            <Button variant="secondary" onClick={() => setMoving(null)}>
              Annuleren
            </Button>
            <Button
              disabled={moving === Number(destination) || pending}
              onClick={() => {
                if (moving !== null) onMove(moving, Number(destination));
                setMoving(null);
              }}
            >
              Verplaatsen
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

function SortableRouteStop(props: Parameters<typeof RouteStopView>[0] & { disabled: boolean }) {
  const { ref, handleRef, isDragSource } = useSortable({
    id: props.visit.key,
    index: props.index,
    disabled: props.disabled,
  });
  return (
    <RouteStopView
      {...props}
      itemRef={ref}
      dragging={isDragSource}
      handle={
        <button
          ref={handleRef}
          disabled={props.disabled}
          hidden={props.depot}
          type="button"
          aria-label={`Versleep stop ${props.index + 1}`}
          className="flex h-8 w-6 shrink-0 cursor-grab touch-none items-center justify-center rounded-md text-gray-400 hover:bg-gray-100 focus-visible:outline-2 focus-visible:outline-qw-forest"
        >
          <GripVertical className="size-4" aria-hidden="true" />
        </button>
      }
    />
  );
}

function RouteStopView({
  visit,
  index,
  last,
  depot,
  completed,
  shipments,
  itemRef,
  handle,
  actions,
  dragging,
}: {
  visit: VisitGroup;
  index: number;
  last: boolean;
  depot: boolean;
  completed?: ReadonlySet<string>;
  shipments?: Props['shipments'];
  itemRef?: (element: Element | null) => void;
  handle?: ReactNode;
  actions?: ReactNode;
  dragging?: boolean;
}) {
  const first = visit.stops[0]!;
  const title = depot
    ? index === 0
      ? 'Vertrek depot'
      : 'Terug bij depot'
    : first.name || first.address;
  const done = visit.stops.every((stop) => completed?.has(stop.orderStopId));
  const hasPickup = visit.stops.some((stop) => stop.kind === 'pickup');
  const hasDelivery = visit.stops.some((stop) => stop.kind === 'delivery');
  const kindLabel = (kind: 'pickup' | 'delivery') =>
    kind === 'pickup' ? (depot ? 'Laden' : 'Ophalen') : depot ? 'Lossen' : 'Afleveren';
  const handling = [hasDelivery && kindLabel('delivery'), hasPickup && kindLabel('pickup')]
    .filter(Boolean)
    .join(' + ');
  const quantities = visit.stops.map(
    (stop) => stop.packages ?? shipments?.orders?.get(stop.orderId)?.packages ?? null,
  );
  const quantity = quantities.some((count) => count === null)
    ? null
    : quantities.reduce<number>((sum, count) => sum + (count ?? 0), 0);
  return (
    <li
      ref={itemRef}
      className={cn('relative flex min-w-0 gap-3 py-4', dragging && 'z-10 bg-gray-50 opacity-60')}
    >
      <div className="relative flex w-8 shrink-0 justify-center">
        {!last && <span aria-hidden="true" className="absolute top-8 -bottom-4 w-px bg-gray-200" />}
        <span
          className={cn(
            'relative z-[1] flex size-8 items-center justify-center rounded-full text-sm font-semibold tabular-nums',
            hasPickup && hasDelivery
              ? 'bg-[linear-gradient(135deg,var(--color-qw-soft)_50%,var(--color-qw-delivery-bg)_50%)] text-qw-forest'
              : hasPickup
                ? 'bg-qw-soft text-brand-800'
                : 'bg-qw-delivery-bg text-qw-delivery-fg',
          )}
          aria-label={`Stop ${index + 1}, ${handling}${done ? ', afgerond' : ''}`}
        >
          {index + 1}
        </span>
      </div>
      <Popover>
        <PopoverTrigger
          aria-label={`Details stop ${index + 1}: ${title}`}
          className="min-w-0 flex-1 rounded-sm text-left focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-qw-forest"
        >
          <span className="block text-sm leading-5 font-semibold text-gray-900 hover:underline">
            {title}
          </span>
          {(depot || first.name) && (
            <span className="mt-1 block text-sm leading-5 text-gray-600">{first.address}</span>
          )}
          <span className="mt-1 block text-xs text-gray-500">{handling}</span>
          {done && (
            <span className="mt-1 flex items-center gap-1 text-xs text-qw-forest">
              <Check className="size-3" aria-hidden="true" />
              Afgerond
            </span>
          )}
        </PopoverTrigger>
        <PopoverTrigger
          aria-label={`Goederen stop ${index + 1}: ${title}, ${quantity === null ? 'aantal onbekend' : `${quantity} stuks`}`}
          className="flex h-8 shrink-0 items-center gap-1.5 rounded-md border border-gray-200 bg-white px-2 text-xs font-medium text-gray-600 hover:bg-gray-50 focus-visible:outline-2 focus-visible:outline-qw-forest data-[state=open]:bg-gray-100"
        >
          <Package aria-hidden="true" className="size-4" />
          <span className="tabular-nums">
            {quantity === null ? '?' : quantity.toLocaleString('nl-NL')}
          </span>
        </PopoverTrigger>
        <PopoverContent
          side="right"
          align="start"
          className="max-h-[65vh] w-80 overflow-y-auto"
          aria-label={`Inhoud stop ${index + 1}`}
        >
          <p className="font-semibold">
            Stop {index + 1} · {title}
          </p>
          <p className="mt-1 text-sm text-gray-500">{first.address}</p>
          <ul className="my-3 divide-y divide-gray-100">
            {visit.stops.map((stop) => {
              const order = shipments?.orders?.get(stop.orderId);
              const reference = stop.reference ?? order?.reference ?? order?.externalId ?? '';
              return (
                <li key={stop.orderStopId} className="py-3 text-sm">
                  <p className="font-medium">
                    {kindLabel(stop.kind)} ·{' '}
                    {stop.packages ?? shipments?.orders?.get(stop.orderId)?.packages ?? '?'} stuks
                  </p>
                  <p className="mt-1">{stop.goods ?? order?.goods ?? 'Inhoud onbekend'}</p>
                  {order?.note && <p className="mt-1 text-gray-600">{order.note}</p>}
                  {shipments && (
                    <Link
                      className="mt-2 inline-block text-qw-forest underline underline-offset-4"
                      to={`/opdrachten?${new URLSearchParams({ datum: shipments.date, zoek: reference })}`}
                    >
                      {reference || 'Bekijk opdracht'}
                    </Link>
                  )}
                </li>
              );
            })}
          </ul>
          <StopLoad stop={visit.stops.at(-1)!} />
        </PopoverContent>
      </Popover>
      <div className="flex shrink-0">
        {handle}
        {actions}
      </div>
    </li>
  );
}
