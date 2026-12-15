import { Accessibility, type Draggable } from '@dnd-kit/dom';
import { DragDropProvider } from '@dnd-kit/react';
import { isSortable, useSortable } from '@dnd-kit/react/sortable';
import { ArrowDown, ArrowUp, Check, EllipsisIcon, GripVertical, Package } from 'lucide-react';
import { type ReactNode, useRef } from 'react';

import { Button } from '@/components/ui/Button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/DropdownMenu';
import type { Order } from '@/features/orders/api';
import type { PlannedStop } from '@/features/planning/api';
import { StopContents } from '@/features/planning/StopShipment';
import { cn } from '@/lib/utils';
import { RouteStopList } from './RouteStopList';
import { StopLoad } from './StopLoad';

interface StopTimelineProps {
  grouped?: boolean;
  depot?: { lat: number; lng: number };
  vehicleName: string;
  stops: PlannedStop[];
  /** Slepen en het menu per stop; uit na vrijgeven. */
  editable: boolean;
  /** Tijdens opslaan kan er niet opnieuw geschoven worden. */
  pending: boolean;
  /** Na vrijgeven: stops die de chauffeur al heeft afgemeld (orderStopId). */
  completed?: ReadonlySet<string>;
  onMove: (from: number, to: number) => void;
  onTransfer?: (orderIds: string[], label: string) => void;
  /** Klik op de stuks toont wat er meegaat (plandatum en opdrachten van die dag). */
  shipments?: { date: string; orders: ReadonlyMap<string, Order> | undefined };
}

/** Plek (vanaf 1) van de gesleepte stop: waar hij begon of waar hij nu staat. */
function place(source: Draggable | null, key: 'index' | 'initialIndex'): number | null {
  if (!source || !isSortable(source)) return null;
  return (key === 'index' ? source.index : source.initialIndex) + 1;
}

type AccessibilityOptions = NonNullable<ConstructorParameters<typeof Accessibility>[1]>;

/** Nederlandse uitleg en meldingen voor slepen met het toetsenbord (dnd-kit is standaard Engels). */
const DUTCH_ACCESSIBILITY_OPTIONS: AccessibilityOptions = {
  screenReaderInstructions: {
    draggable:
      'Druk op spatie om de stop op te pakken. Verplaats hem met de pijltjes omhoog en omlaag, druk op spatie om los te laten of op Escape om te annuleren. Het menu van de stop heeft ook Omhoog en Omlaag.',
  },
  announcements: {
    dragstart: ({ operation: { source } }) => {
      const from = place(source, 'initialIndex');
      return from === null ? undefined : `Stop ${from} opgepakt.`;
    },
    dragover: ({ operation: { source } }) => {
      const to = place(source, 'index');
      return to === null ? undefined : `Op plek ${to}.`;
    },
    dragend: ({ operation: { source }, canceled }) => {
      const to = place(source, 'index');
      if (canceled) return 'Verplaatsen geannuleerd.';
      return to === null ? undefined : `Losgelaten op plek ${to}.`;
    },
  },
};
const DUTCH_ACCESSIBILITY = Accessibility.configure(DUTCH_ACCESSIBILITY_OPTIONS);

/**
 * Dienstregeling van één busje: genummerde stops op een verticale lijn. Slepen gaat met muis,
 * vinger of toetsenbord (dnd-kit); het menu per stop biedt Omhoog en Omlaag als alternatief
 * zonder slepen (WCAG 2.5.7).
 */
export function StopTimeline({
  vehicleName,
  stops,
  editable,
  pending,
  completed,
  onMove,
  onTransfer,
  shipments,
  grouped,
  depot,
}: StopTimelineProps) {
  const contentsFor = (stop: PlannedStop, index: number): ReactNode =>
    shipments ? (
      <StopContents
        stop={stop}
        number={index + 1}
        stops={stops}
        order={shipments.orders?.get(stop.orderId)}
        date={shipments.date}
        done={completed?.has(stop.orderStopId) ?? false}
      />
    ) : null;

  if (grouped)
    return (
      <RouteStopList
        vehicleName={vehicleName}
        stops={stops}
        depot={depot}
        editable={editable}
        pending={pending}
        completed={completed}
        onMove={onMove}
        onTransfer={onTransfer}
        shipments={shipments}
      />
    );
  // Na vrijgeven geen dnd-kit: zonder greep maakt dnd-kit het lijstitem zelf tot knop
  // (role=button in een <ol>, WCAG 1.3.1).
  if (!editable) {
    return (
      <ol aria-label={`Stops van ${vehicleName}`} className="flex flex-col">
        {stops.map((stop, index) => (
          <StopRowView
            key={stop.orderStopId}
            stop={stop}
            index={index}
            last={index === stops.length - 1}
            done={completed?.has(stop.orderStopId) ?? false}
            contents={contentsFor(stop, index)}
          />
        ))}
      </ol>
    );
  }

  return (
    <DragDropProvider
      plugins={(defaults) => [...defaults, DUTCH_ACCESSIBILITY]}
      onDragEnd={(event) => {
        const { source } = event.operation;
        if (event.canceled || !isSortable(source)) return;
        const { initialIndex, index } = source;
        if (initialIndex !== index) onMove(initialIndex, index);
      }}
    >
      <ol aria-label={`Stops van ${vehicleName}`} className="flex flex-col">
        {stops.map((stop, index) => (
          <SortableStopRow
            key={stop.orderStopId}
            stop={stop}
            index={index}
            last={index === stops.length - 1}
            count={stops.length}
            pending={pending}
            onMove={onMove}
            onTransfer={onTransfer}
            contents={contentsFor(stop, index)}
          />
        ))}
      </ol>
    </DragDropProvider>
  );
}

interface SortableStopRowProps {
  stop: PlannedStop;
  index: number;
  last: boolean;
  count: number;
  pending: boolean;
  onMove: (from: number, to: number) => void;
  onTransfer?: (orderIds: string[], label: string) => void;
  contents?: ReactNode;
}

function SortableStopRow({
  stop,
  index,
  last,
  count,
  pending,
  onMove,
  onTransfer,
  contents,
}: SortableStopRowProps) {
  const number = index + 1;
  const { ref, handleRef, isDragSource } = useSortable({
    id: stop.orderStopId,
    index,
    disabled: pending,
  });
  return (
    <StopRowView
      stop={stop}
      index={index}
      last={last}
      itemRef={ref}
      dragging={isDragSource}
      contents={contents}
      handle={
        <button
          ref={handleRef}
          type="button"
          disabled={pending}
          aria-label={`Versleep stop ${number}`}
          className="-ms-2 flex size-8 shrink-0 cursor-grab touch-none items-center justify-center rounded-qw text-qw-secondary hover:bg-qw-fill hover:text-qw-forest focus-visible:ring-2 focus-visible:ring-qw-forest focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-60"
        >
          <GripVertical aria-hidden="true" className="size-4" />
        </button>
      }
      menu={
        <StopMenu
          number={number}
          count={count}
          disabled={pending}
          onMove={onMove}
          onTransfer={onTransfer}
          index={index}
        />
      }
    />
  );
}

interface StopRowViewProps {
  stop: PlannedStop;
  index: number;
  last: boolean;
  itemRef?: (element: Element | null) => void;
  dragging?: boolean;
  /**
   * Afgemeld door de chauffeur: wit vinkje op donkergroen (13:1) in plaats van het nummer, adres
   * gedempt. Geen extra woord in beeld: het vinkje zegt het al; een schermlezer hoort "gedaan".
   */
  done?: boolean;
  /** Aantal stuks-label met pop-up; zonder: alleen het aantal. */
  contents?: ReactNode;
  handle?: ReactNode;
  menu?: ReactNode;
}

/** Eén stop op de tijdlijn; greep en menu alleen zolang de volgorde nog kan veranderen. */
function StopRowView({
  stop,
  index,
  last,
  itemRef,
  dragging = false,
  done = false,
  contents,
  handle,
  menu,
}: StopRowViewProps) {
  const number = index + 1;
  const kindLabel = stop.kind === 'pickup' ? 'Ophalen' : 'Afleveren';
  // Inhoud voorop: in één oogopslag zien wat er bij deze stop in of uit gaat.
  const detail = [stop.goods, stop.name, stop.reference].filter(Boolean).join(', ');
  return (
    <li
      ref={itemRef}
      className={cn(
        'relative flex min-w-0 items-start gap-2 pb-3 transition-opacity motion-reduce:transition-none',
        dragging && 'z-10 opacity-60',
      )}
    >
      {handle}

      <div className="relative flex shrink-0 flex-col items-center self-stretch">
        <span
          aria-hidden="true"
          className={cn(
            'relative z-[1] flex size-8 items-center justify-center rounded-full text-qw-meta font-bold tabular-nums',
            done
              ? 'bg-brand-950 text-white'
              : stop.kind === 'pickup'
                ? 'bg-qw-lime text-qw-forest'
                : 'bg-qw-delivery text-qw-delivery-ink',
          )}
        >
          {done ? <Check className="size-4" strokeWidth={3} /> : number}
        </span>
        {last ? null : (
          <span
            aria-hidden="true"
            className="absolute top-8 -bottom-3 left-1/2 w-0.5 -translate-x-1/2 bg-qw-timeline"
          />
        )}
      </div>

      <div className="flex min-w-0 flex-1 flex-col pt-1">
        <p
          className={cn(
            'text-qw-body font-medium break-words',
            done ? 'text-qw-secondary' : 'text-qw-forest',
          )}
        >
          <span className="sr-only">{`Stop ${number}, ${kindLabel}${done ? ', gedaan' : ''}: `}</span>
          {stop.address}
        </p>
        {detail ? (
          <p className="truncate text-qw-meta text-qw-secondary">{detail}</p>
        ) : (
          <p className="text-qw-meta text-qw-secondary">{kindLabel}</p>
        )}
        <StopLoad stop={stop} />
      </div>

      {contents ??
        (stop.packages === null ? null : (
          <p className="flex shrink-0 items-center gap-1 pt-1 text-qw-body font-medium text-qw-forest">
            <Package aria-hidden="true" className="size-4 text-qw-secondary" />
            <span className="tabular-nums">{stop.packages.toLocaleString('nl-NL')}</span>
            <span className="sr-only">{stop.packages === 1 ? ' stuk' : ' stuks'}</span>
          </p>
        ))}

      {menu}
    </li>
  );
}

interface StopMenuProps {
  number: number;
  index: number;
  count: number;
  disabled: boolean;
  onMove: (from: number, to: number) => void;
  onTransfer?: (orderIds: string[], label: string) => void;
}

/** Omhoog en Omlaag. De actie draait pas als het menu dicht is en de focus terug is op de knop. */
function StopMenu({ number, index, count, disabled, onMove }: StopMenuProps) {
  const trigger = useRef<HTMLButtonElement>(null);
  const pendingMove = useRef<number | null>(null);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          ref={trigger}
          variant="ghost"
          size="icon-sm"
          disabled={disabled}
          aria-label={`Acties voor stop ${number}`}
          className="-me-2 shrink-0"
        >
          <EllipsisIcon aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        onCloseAutoFocus={(event) => {
          const to = pendingMove.current;
          pendingMove.current = null;
          if (to === null) return;
          event.preventDefault();
          trigger.current?.focus();
          onMove(index, to);
        }}
      >
        <DropdownMenuItem
          disabled={index === 0}
          aria-label={`Stop ${number} omhoog`}
          onSelect={() => {
            pendingMove.current = index - 1;
          }}
        >
          <ArrowUp aria-hidden="true" />
          Omhoog
        </DropdownMenuItem>
        <DropdownMenuItem
          disabled={index === count - 1}
          aria-label={`Stop ${number} omlaag`}
          onSelect={() => {
            pendingMove.current = index + 1;
          }}
        >
          <ArrowDown aria-hidden="true" />
          Omlaag
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
