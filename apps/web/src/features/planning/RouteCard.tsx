import { ChevronRight } from 'lucide-react';
import { useId } from 'react';

import { VanAvatar } from '@/components/Avatars';
import { LicensePlate } from '@/components/LicensePlate';
import { Badge } from '@/components/ui/Badge';
import { Label } from '@/components/ui/Label';
import { VanDriver } from '@/components/VanDriver';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/Select';
import type { Order } from '@/features/orders/api';
import { formatPackages } from '@/features/orders/labels';
import type { PlannedRoute, PlannedStop, TripProgress } from '@/features/planning/api';
import { formatDuration, formatKm, stopsLabel } from '@/features/planning/model';
import type { PlanningDriver } from '@/features/planning/queries';
import { groupAdjacentVisits, sameLocation } from './visits';
import { StopTimeline } from '@/features/planning/StopTimeline';

const NO_DRIVER = 'geen';

interface RouteCardProps {
  route: PlannedRoute;
  expanded: boolean;
  drivers: PlanningDriver[];
  released: boolean;
  readOnly?: boolean;
  /** Voortgang van de rit na vrijgeven (afgemelde stops door de chauffeur). */
  progress?: TripProgress;
  reorderPending: boolean;
  driverPending: boolean;
  onSelect: () => void;
  onMove: (from: number, to: number) => void;
  onTransfer?: (orderIds: string[], label: string) => void;
  onDriver: (driverId: string | null) => void;
  /** Plandatum en opdrachten van die dag: een stop klapt zijn zending uit. */
  date: string;
  orders?: ReadonlyMap<string, Order>;
  singleRound?: boolean;
  depot?: { lat: number; lng: number };
}

/** Aantal stuks in de rit: elke opdracht telt één keer (bij ophalen). Leeg als niets bekend is. */
function routePackages(stops: PlannedStop[]): string {
  const known = stops.filter((stop) => stop.kind === 'pickup' && stop.packages !== null);
  if (known.length === 0) return '';
  const total = known.reduce((sum, stop) => sum + (stop.packages ?? 0), 0);
  return `, ${formatPackages(total)}`;
}

/** Voortgang van de chauffeur: badge "Klaar", "3 van 12 gedaan" of "Nog niet begonnen". */
function ProgressLabel({ progress }: { progress: TripProgress }) {
  if (progress.status === 'completed') return <Badge variant="positive">Klaar</Badge>;
  if (progress.completedCount === 0) {
    return <Badge variant="done">Nog niet begonnen</Badge>;
  }
  return (
    <Badge variant="attention">
      <span className="tabular-nums">{progress.completedCount}</span> van{' '}
      <span className="tabular-nums">{progress.stopCount}</span> taken afgerond
    </Badge>
  );
}

/** Eén busje: dicht als rij, open als dienstregeling met chauffeurkeuze. */
export function RouteCard({
  route,
  expanded,
  drivers,
  released,
  readOnly = false,
  progress,
  reorderPending,
  driverPending,
  onSelect,
  onMove,
  onTransfer,
  onDriver,
  date,
  orders,
  singleRound,
  depot,
}: RouteCardProps) {
  const headingId = useId();
  const driverId = useId();
  const count = singleRound ? groupAdjacentVisits(route.stops).length : route.stops.length;
  const packages = routePackages(route.stops);
  const orderCount = new Set(route.stops.map((stop) => stop.orderId)).size;
  const visits = groupAdjacentVisits(route.stops);
  const customerStops = visits.filter(
    (visit) => !sameLocation(visit.coordinates, depot ?? null),
  ).length;
  const hasDepot = visits.some((visit) => sameLocation(visit.coordinates, depot ?? null));

  if (!expanded) {
    return (
      <li>
        <button
          type="button"
          onClick={onSelect}
          aria-label={`${route.vehicleName} tonen, ${route.driverName ?? 'geen chauffeur'}, ${stopsLabel(count)}${progress ? `, ${progress.completedCount} van ${progress.stopCount} gedaan` : ''}`}
          className="flex w-full min-w-0 items-center gap-3 rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-start transition-colors duration-150 ease-qw hover:bg-gray-50 focus-visible:ring-2 focus-visible:ring-qw-forest focus-visible:outline-none"
        >
          <VanDriver
            van={<VanAvatar color={route.vehicleColor} />}
            driver={route.driverName}
            title={
              <span className="truncate text-theme-sm font-medium text-gray-800">
                {route.vehicleName}
              </span>
            }
          />
          {progress ? (
            <ProgressLabel progress={progress} />
          ) : (
            <span className="shrink-0 text-theme-xs text-gray-500">
              <span className="tabular-nums">{count}</span> {count === 1 ? 'stop' : 'stops'}
            </span>
          )}
          <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-gray-400" />
        </button>
      </li>
    );
  }

  const options = drivers.filter((driver) => driver.active || driver.id === route.driverId);
  if (route.driverId && !options.some((driver) => driver.id === route.driverId)) {
    options.push({
      id: route.driverId,
      name: route.driverName ?? 'Onbekende chauffeur',
      active: false,
    });
  }

  return (
    <li>
      <section
        aria-labelledby={headingId}
        aria-current="true"
        className="flex flex-col gap-5 bg-white px-1 py-3"
      >
        <header className="flex min-w-0">
          <VanDriver
            van={<VanAvatar color={route.vehicleColor} />}
            driver={route.driverName}
            hideDriver
            title={
              <div className="flex w-full min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1">
                <h3 id={headingId} className="text-base font-medium text-gray-800">
                  {route.vehicleName}
                </h3>
                {route.plate ? <LicensePlate plate={route.plate} /> : null}
              </div>
            }
          >
            <p className="mt-1 text-sm font-medium text-gray-800">
              {orderCount} {orderCount === 1 ? 'opdracht' : 'opdrachten'}
            </p>
            {singleRound && (
              <p className="text-theme-xs text-gray-500">
                {customerStops} klantstops{hasDepot ? ' + vertrek en terugkomst depot' : ''}
              </p>
            )}
            <p className="mt-1 text-theme-xs text-gray-500">
              <span>{formatKm(route.distanceMeters)}</span> · Geschatte rijtijd{' '}
              <span className="tabular-nums">{formatDuration(route.durationSeconds)}</span>,{' '}
              <span className="tabular-nums">{count}</span> {count === 1 ? 'stop' : 'stops'}
              {packages}
            </p>
            <p className="text-theme-xs text-gray-500">
              Capaciteit: {route.capacity?.weightKg ?? 'Onbekend'} kg ·{' '}
              {typeof route.capacity?.volumeLiters === 'number'
                ? `${(route.capacity.volumeLiters / 1000).toLocaleString('nl-NL')} m³`
                : 'Volume onbekend'}
            </p>
            {route.manual ? (
              <p className="text-theme-xs text-gray-500">Volgorde met de hand aangepast</p>
            ) : null}
            {progress ? (
              <p className="pt-1" aria-live="polite">
                <ProgressLabel progress={progress} />
              </p>
            ) : null}
          </VanDriver>
        </header>

        {readOnly ? (
          route.driverName && (
            <div className="flex flex-col gap-1">
              <p className="text-xs text-gray-500">Chauffeur</p>
              <p className="text-sm font-medium text-gray-800">{route.driverName}</p>
            </div>
          )
        ) : (
          <div className="flex flex-col gap-2">
            <Label htmlFor={driverId}>Chauffeur</Label>
            <Select
              value={route.driverId ?? NO_DRIVER}
              disabled={
                reorderPending || driverPending || (released && (progress?.completedCount ?? 0) > 0)
              }
              onValueChange={(value) => {
                const next = value === NO_DRIVER ? null : value;
                if (next !== route.driverId) onDriver(next);
              }}
            >
              <SelectTrigger id={driverId} aria-label={`Chauffeur voor ${route.vehicleName}`}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {!released && <SelectItem value={NO_DRIVER}>Geen chauffeur</SelectItem>}
                {options.map((driver) => (
                  <SelectItem key={driver.id} value={driver.id}>
                    {driver.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-xs leading-5 text-gray-500">
              {released && (progress?.completedCount ?? 0) > 0
                ? progress?.status === 'completed'
                  ? 'Deze ronde is afgerond. Chauffeur en stopvolgorde staan vast.'
                  : 'Deze ronde is gestart. Chauffeur en stopvolgorde staan vast.'
                : 'Kies een andere chauffeur. Is die al gekoppeld, dan wisselen de chauffeurs van busje.'}
            </p>
          </div>
        )}

        {!readOnly && count > 0 && (
          <p className="text-xs leading-5 text-gray-500">
            {released
              ? (progress?.completedCount ?? 0) > 0
                ? 'Stops van een gestarte of afgeronde ronde kunnen niet worden versleept.'
                : 'Trek de vrijgave in om de stopvolgorde weer aan te passen.'
              : 'Versleep stops met de zes puntjes. De route op de kaart wordt direct bijgewerkt.'}
          </p>
        )}
        {reorderPending && (
          <p role="status" className="text-sm font-medium text-qw-forest">
            Route en rijtijd worden bijgewerkt…
          </p>
        )}
        {count === 0 ? (
          <p className="text-qw-meta text-qw-secondary">
            Dit busje heeft geen stops in dit voorstel.
          </p>
        ) : (
          <StopTimeline
            grouped={singleRound}
            depot={depot}
            vehicleName={route.vehicleName}
            stops={route.stops}
            editable={!readOnly && !released}
            pending={reorderPending}
            completed={progress ? new Set(progress.completedStopIds) : undefined}
            onMove={onMove}
            onTransfer={onTransfer}
            shipments={{ date, orders }}
          />
        )}
      </section>
    </li>
  );
}
