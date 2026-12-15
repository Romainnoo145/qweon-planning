// Vorm naar TailAdmin/free-nextjs-admin-dashboard (MIT): tabel als tables/BasicTableOne.tsx en
// ecommerce/RecentOrders.tsx (kaart met werkbalk, eerste kolom vet met meta eronder, status als
// badge). Statusfilter als filterchips in één regel (Google Maps-chips). Ophalen en afleveren onder elkaar met een stip in de
// stopkleur (lime, oranje) zoals op de kaart; het vaste busje met zijn eigen kleur-avatar.
// Werkbalkgedrag (filter, zoeken) naar shadcn-ui/ui dashboard data-table (MIT).
import { Search } from 'lucide-react';
import type { KeyboardEvent, MouseEvent } from 'react';

import { VanAvatar } from '@/components/Avatars';
import { Badge } from '@/components/ui/Badge';
import { Input } from '@/components/ui/Input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/Table';
import type { Order, OrderCounts, Stop, Vehicle } from '@/features/orders/api';
import {
  formatPackages,
  formatWeight,
  STATUS_FILTERS,
  statusDisplay,
  type StatusFilter,
  triggerId,
} from '@/features/orders/labels';
import { cn } from '@/lib/utils';

export function OrderStatus({
  order,
}: {
  order: Pick<Order, 'status' | 'issues' | 'executionStatus'>;
}) {
  const display = statusDisplay(order);
  const execution = order.executionStatus
    ? { not_started: 'Nog niet gestart', in_progress: 'Onderweg', completed: 'Afgerond' }[
        order.executionStatus
      ]
    : null;
  return (
    <span className="inline-flex flex-col items-start gap-1">
      <Badge variant={display.variant}>{display.label}</Badge>
      {execution ? <span className="text-xs text-gray-500">{execution}</span> : null}
    </span>
  );
}

interface StatusSegmentsProps {
  value: StatusFilter;
  counts: OrderCounts | undefined;
  onChange: (value: StatusFilter) => void;
}

/**
 * Statusfilter als chips in één regel, met aantallen. Gekozen: donkergroen vlak met witte tekst en
 * een limoen aantal (13:1 en 8,7:1); niet gekozen: wit met grijze rand. Op een smal scherm schuift
 * de regel opzij in plaats van naar twee regels te springen. De chip is 36 px hoog, het aanraakvlak
 * 44 px (onzichtbare rand boven en onder).
 */
export function StatusSegments({ value, counts, onChange }: StatusSegmentsProps) {
  const total = counts ? Object.values(counts).reduce((sum, count) => sum + count, 0) : undefined;
  return (
    <div
      role="group"
      aria-label="Filter op status"
      className="-mx-1 flex max-w-full min-w-0 gap-2 overflow-x-auto px-1 py-1 [scrollbar-width:none]"
    >
      {STATUS_FILTERS.map((option) => {
        const active = option.value === value;
        const count = option.value === 'all' ? total : counts?.[option.value];
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={active}
            // Label en aantal staan in aparte elementen; zonder deze naam leest een schermlezer
            // "Alle2" in plaats van "Alle 2".
            aria-label={count === undefined ? option.label : `${option.label} ${count}`}
            onClick={() => onChange(option.value)}
            className={cn(
              'relative inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-theme-sm font-medium whitespace-nowrap transition-[color,background-color,border-color] duration-150 ease-qw',
              'after:absolute after:inset-x-0 after:-inset-y-1',
              active
                ? 'border-brand-950 bg-brand-950 text-white'
                : 'border-gray-200 bg-white text-gray-700 hover:border-gray-300 hover:bg-gray-50',
            )}
          >
            {option.label}
            {count === undefined ? null : (
              <span
                className={cn(
                  'text-theme-xs tabular-nums',
                  active ? 'font-semibold text-brand-300' : 'text-gray-500',
                )}
              >
                {count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

export function SearchField({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="relative w-full md:max-w-sm">
      <Search
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-gray-500"
      />
      <Input
        type="search"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-label="Zoeken in opdrachten"
        placeholder="Zoek op referentie, nummer of adres"
        className="ps-11"
      />
    </div>
  );
}

/** Ophalen boven, afleveren onder, elk met een stip in de stopkleur (dezelfde als op de kaart). */
function StopLegs({ pickup, delivery }: { pickup: Stop; delivery: Stop }) {
  return (
    <ul className="flex min-w-0 flex-col gap-1">
      {[pickup, delivery].map((stop) => (
        <li key={stop.kind} className="flex min-w-0 items-center gap-2.5">
          <span
            aria-hidden="true"
            className={cn(
              'size-2 shrink-0 rounded-full',
              stop.kind === 'pickup' ? 'bg-qw-lime' : 'bg-qw-delivery',
            )}
          />
          <span className="sr-only">{stop.kind === 'pickup' ? 'Ophalen: ' : 'Afleveren: '}</span>
          <span className="min-w-0 truncate">
            {stop.address}
            {stop.name ? <span className="text-gray-500">, {stop.name}</span> : null}
          </span>
        </li>
      ))}
    </ul>
  );
}

/**
 * Aantal stuks voorop (die telt de chauffeur); inhoud en gewicht klein eronder (daar rekent de
 * planner mee).
 */
function Load({ order }: { order: Order }) {
  const packages = formatPackages(order.packages);
  const detail = [order.goods, formatWeight(order.weightKg)].filter(Boolean).join(', ');
  if (!packages) return <span>{detail}</span>;
  return (
    <span className="ms-auto flex max-w-48 flex-col items-end">
      <span className="font-medium text-gray-800">{packages}</span>
      {detail ? <span className="text-theme-xs text-gray-500">{detail}</span> : null}
    </span>
  );
}

function VehicleCell({ vehicle }: { vehicle: Vehicle | undefined }) {
  if (!vehicle) return null;
  return (
    <span className="flex items-center gap-2">
      <VanAvatar color={vehicle.color} size="sm" />
      {vehicle.name}
    </span>
  );
}

interface OrdersViewProps {
  orders: Order[];
  vehicles: Vehicle[] | undefined;
  label: string;
  onOpen: (order: Order) => void;
}

function findVehicle(vehicles: Vehicle[] | undefined, id: string | null): Vehicle | undefined {
  return id ? vehicles?.find((vehicle) => vehicle.id === id) : undefined;
}

/** Tabel vanaf `md`: de referentie is de knop, de hele rij is ook klikbaar met de muis. */
export function OrdersTable({ orders, vehicles, label, onOpen }: OrdersViewProps) {
  function onRowClick(event: MouseEvent<HTMLTableRowElement>, order: Order) {
    if ((event.target as HTMLElement).closest('button')) return;
    onOpen(order);
  }

  return (
    <Table label={label} framed={false}>
      <TableHeader>
        <TableRow>
          <TableHead>Opdracht</TableHead>
          <TableHead>Ophalen en afleveren</TableHead>
          <TableHead className="text-right">Lading</TableHead>
          <TableHead>Busje</TableHead>
          <TableHead>Status</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {orders.map((order) => (
          <TableRow
            key={order.id}
            className="cursor-pointer"
            onClick={(event) => onRowClick(event, order)}
          >
            <TableCell>
              <button
                type="button"
                id={triggerId(order)}
                onClick={() => onOpen(order)}
                className="rounded-md text-start font-medium text-gray-800 underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-qw-forest"
              >
                {order.reference || order.externalId}
              </button>
              {order.reference && order.reference !== order.externalId ? (
                <p className="text-theme-xs text-gray-500">{order.externalId}</p>
              ) : null}
            </TableCell>
            <TableCell className="max-w-md min-w-64">
              <StopLegs pickup={order.pickup} delivery={order.delivery} />
            </TableCell>
            <TableCell className="text-right">
              <Load order={order} />
            </TableCell>
            <TableCell>
              <VehicleCell vehicle={findVehicle(vehicles, order.preferredVehicleId)} />
            </TableCell>
            <TableCell>
              <OrderStatus order={order} />
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

/** Onder `md`: gestapelde kaarten zonder rand, elke kaart is één knop. */
export function OrderCards({ orders, vehicles, label, onOpen }: OrdersViewProps) {
  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>, order: Order) {
    if (event.key === ' ') {
      event.preventDefault();
      onOpen(order);
    }
  }

  return (
    <ul aria-label={label} className="flex flex-col gap-2">
      {orders.map((order) => {
        const vehicle = findVehicle(vehicles, order.preferredVehicleId);
        return (
          <li key={order.id}>
            <button
              type="button"
              id={triggerId(order)}
              onClick={() => onOpen(order)}
              onKeyDown={(event) => onKeyDown(event, order)}
              className="flex w-full min-w-0 flex-col gap-3 rounded-2xl border border-gray-200 bg-white p-4 text-left transition-colors duration-150 ease-qw hover:bg-gray-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-qw-forest"
            >
              <span className="flex w-full items-start justify-between gap-3">
                <span className="min-w-0">
                  <span className="block text-theme-sm font-medium break-words text-gray-800">
                    {order.reference || order.externalId}
                  </span>
                  {order.reference && order.reference !== order.externalId ? (
                    <span className="block text-theme-xs text-gray-500">{order.externalId}</span>
                  ) : null}
                </span>
                <OrderStatus order={order} />
              </span>
              <span className="w-full text-theme-sm text-gray-700">
                <StopLegs pickup={order.pickup} delivery={order.delivery} />
              </span>
              {order.packages !== null || order.goods || order.weightKg !== null || vehicle ? (
                <span className="flex items-center gap-3 text-theme-xs text-gray-500">
                  {order.packages !== null || order.goods || order.weightKg !== null ? (
                    <span>
                      {[formatPackages(order.packages), order.goods, formatWeight(order.weightKg)]
                        .filter(Boolean)
                        .join(', ')}
                    </span>
                  ) : null}
                  {vehicle ? <VehicleCell vehicle={vehicle} /> : null}
                </span>
              ) : null}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
