import { CircleCheck, RefreshCw, Send, Undo2 } from 'lucide-react';
import { useId, useState } from 'react';

import { RoutePicker } from './RoutePicker';
import { Button } from '@/components/ui/Button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/Dialog';
import type { Order } from '@/features/orders/api';
import type { Proposal } from '@/features/planning/api';
import {
  formatClock,
  formatDuration,
  formatKm,
  moveItem,
  routesWithoutDriver,
} from '@/features/planning/model';
import {
  type PlanningDriver,
  type usePlanningActions,
  useTripProgress,
} from '@/features/planning/queries';
import { RouteCard } from '@/features/planning/RouteCard';
import { moveVisit, progressForRoute } from './visits';
import { TransferStopDialog, type TransferChoice } from './TransferStopDialog';
import { DemoControls } from '@/features/demo/DemoControls';

interface ProposalViewProps {
  showActions?: boolean;
  showRoutePicker?: boolean;
  readOnly?: boolean;
  proposal: Proposal;
  selectedVehicleId: string | null;
  drivers: PlanningDriver[];
  actions: ReturnType<typeof usePlanningActions>;
  onSelect: (vehicleId: string) => void;
  onRecalculate: () => void;
  announce: (message: string) => void;
  /** Opdrachten van de dag op id: een stop klapt daarmee zijn zending uit. */
  orders?: ReadonlyMap<string, Order>;
  depots?: ReadonlyMap<string, { lat: number; lng: number }>;
}

/** Voorstel met één kaart per busje, niet ingeplande opdrachten en vrijgeven. */
export function ProposalView({
  proposal,
  showActions = true,
  showRoutePicker = true,
  readOnly = false,
  selectedVehicleId,
  drivers,
  actions,
  onSelect,
  onRecalculate,
  announce,
  orders,
  depots,
}: ProposalViewProps) {
  const released = proposal.status === 'released';
  const [transferChoice, setTransferChoice] = useState<TransferChoice | null>(null);
  const trips = useTripProgress(proposal.date, released);
  const { reorder, driver, release, withdraw, calculate } = actions;

  function move(vehicleId: string, from: number, to: number) {
    const route = proposal.routes.find((item) => item.vehicleId === vehicleId);
    if (!route || reorder.isPending) return;
    const orderStopIds =
      proposal.roundMode === 'single_depot_round'
        ? moveVisit(route.stops, from, to)
        : moveItem(
            route.stops.map((stop) => stop.orderStopId),
            from,
            to,
          );
    announce(`Stop ${from + 1} verplaatst naar plek ${to + 1}. Route wordt herberekend.`);
    reorder.mutate(
      { proposal, vehicleId, orderStopIds },
      {
        onSuccess: (next) => {
          const updated = next.routes.find((item) => item.vehicleId === vehicleId);
          if (!updated) return;
          announce(
            `Volgorde opgeslagen. ${updated.vehicleName}: ${formatKm(updated.distanceMeters)} in ${formatDuration(updated.durationSeconds)}.`,
          );
        },
      },
    );
  }

  return (
    <div className="flex flex-col gap-2">
      {proposal.warnings?.map((warning) => (
        <p
          key={warning}
          role="status"
          className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900"
        >
          {warning}
        </p>
      ))}
      {showRoutePicker && (
        <RoutePicker
          routes={proposal.routes}
          selectedVehicleId={selectedVehicleId}
          onSelect={onSelect}
        />
      )}
      <ul aria-label="Gekozen rit" className="flex flex-col">
        {proposal.routes
          .filter((route) => route.vehicleId === selectedVehicleId)
          .map((route) => (
            <RouteCard
              key={route.vehicleId}
              route={route}
              expanded
              drivers={drivers}
              released={released}
              readOnly={readOnly}
              progress={released ? progressForRoute(route, trips.data ?? []) : undefined}
              singleRound={proposal.roundMode === 'single_depot_round'}
              depot={depots?.get(route.vehicleId)}
              reorderPending={reorder.isPending || actions.transfer.isPending}
              driverPending={driver.isPending}
              onSelect={() => onSelect(route.vehicleId)}
              onMove={(from, to) => move(route.vehicleId, from, to)}
              onTransfer={
                !readOnly && !released && proposal.routes.length > 1
                  ? (orderIds, label) => {
                      actions.transfer.reset();
                      setTransferChoice({ sourceVehicleId: route.vehicleId, orderIds, label });
                    }
                  : undefined
              }
              date={proposal.date}
              orders={orders}
              onDriver={(driverId) =>
                driver.mutate(
                  { proposal, vehicleId: route.vehicleId, driverId },
                  {
                    onSuccess: (next) => {
                      const name = next.routes.find(
                        (item) => item.vehicleId === route.vehicleId,
                      )?.driverName;
                      announce(
                        name
                          ? `${name} rijdt ${route.vehicleName}.`
                          : `${route.vehicleName} heeft geen chauffeur meer.`,
                      );
                    },
                  },
                )
              }
            />
          ))}
      </ul>
      {released ? (
        <DemoControls
          key={selectedVehicleId}
          day={proposal.date}
          trip={trips.data?.find(
            (trip) =>
              trip.id ===
              proposal.routes.find((route) => route.vehicleId === selectedVehicleId)?.tripId,
          )}
        />
      ) : null}

      <Unplanned proposal={proposal} />
      {transferChoice && (
        <TransferStopDialog
          choice={transferChoice}
          proposal={proposal}
          depots={depots}
          pending={actions.transfer.isPending}
          error={
            actions.transfer.error instanceof Error ? actions.transfer.error.message : undefined
          }
          onClose={() => setTransferChoice(null)}
          onConfirm={(targetVehicleId, beforeOrderStopId) =>
            actions.transfer.mutate(
              { proposal, ...transferChoice, targetVehicleId, beforeOrderStopId },
              {
                onSuccess: () => {
                  setTransferChoice(null);
                  onSelect(targetVehicleId);
                  announce('Stop verplaatst. Beide rondes zijn bijgewerkt.');
                },
              },
            )
          }
        />
      )}

      {showActions ? (
        released ? (
          <ReleasedActions
            proposal={proposal}
            pending={withdraw.isPending}
            onWithdraw={() =>
              withdraw.mutate(proposal, {
                onSuccess: () =>
                  announce('Vrijgave ingetrokken. Het voorstel is weer een concept.'),
              })
            }
          />
        ) : (
          <DraftActions
            proposal={proposal}
            recalculating={calculate.isPending}
            releasing={release.isPending}
            onRecalculate={onRecalculate}
            onRelease={() =>
              release.mutate(proposal, {
                onSuccess: (next) =>
                  announce(
                    next.releasedAt
                      ? `Vrijgegeven om ${formatClock(next.releasedAt)}.`
                      : 'Voorstel vrijgegeven.',
                  ),
              })
            }
          />
        )
      ) : null}
    </div>
  );
}

function Unplanned({ proposal }: { proposal: Proposal }) {
  const headingId = useId();
  const rows = [
    ...proposal.unassigned.map((item) => ({
      id: item.orderId,
      reference: item.reference,
      reason: item.reason,
    })),
    ...proposal.notPlannable.map((item) => ({
      id: item.orderId,
      reference: item.reference,
      reason: item.issues.join(' '),
    })),
  ];
  if (rows.length === 0) return null;

  return (
    <section
      aria-labelledby={headingId}
      className="flex flex-col gap-3 rounded-2xl border border-gray-200 bg-white p-4"
    >
      <h3 id={headingId} className="text-qw-heading text-qw-forest">
        Niet ingepland <span className="text-qw-secondary tabular-nums">{rows.length}</span>
      </h3>
      <ul className="flex flex-col gap-2">
        {rows.map((row) => (
          <li key={row.id} className="flex min-w-0 flex-col">
            <span className="text-qw-body font-medium break-words text-qw-forest">
              {row.reference ?? 'Opdracht zonder referentie'}
            </span>
            <span className="text-qw-meta break-words text-qw-secondary">{row.reason}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

interface DraftActionsProps {
  proposal: Proposal;
  recalculating: boolean;
  releasing: boolean;
  onRecalculate: () => void;
  onRelease: () => void;
}

function DraftActions({
  proposal,
  recalculating,
  releasing,
  onRecalculate,
  onRelease,
}: DraftActionsProps) {
  const reasonId = useId();
  const missing = routesWithoutDriver(proposal);
  const empty = proposal.routes.every((route) => route.stops.length === 0);
  const reason =
    missing.length > 0
      ? `Kies eerst een chauffeur voor ${missing.map((route) => route.vehicleName).join(', ')}.`
      : empty
        ? 'Er staan geen stops in dit voorstel.'
        : null;
  const busy = recalculating || releasing;

  return (
    <div className="flex flex-col gap-2 rounded-2xl border border-gray-200 bg-white p-4">
      <div className="flex flex-wrap gap-2">
        <Button
          variant="secondary"
          className="flex-1"
          pending={recalculating}
          disabled={busy}
          onClick={onRecalculate}
        >
          <RefreshCw aria-hidden="true" />
          Opnieuw berekenen
        </Button>
        <Button
          className="flex-1"
          pending={releasing}
          disabled={busy || reason !== null}
          aria-describedby={reason ? reasonId : undefined}
          onClick={onRelease}
        >
          <Send aria-hidden="true" />
          Vrijgeven
        </Button>
      </div>
      {reason ? (
        <p id={reasonId} className="text-qw-meta text-qw-secondary">
          {reason}
        </p>
      ) : null}
    </div>
  );
}

interface ReleasedActionsProps {
  proposal: Proposal;
  pending: boolean;
  onWithdraw: () => void;
}

function ReleasedActions({ proposal, pending, onWithdraw }: ReleasedActionsProps) {
  const [confirming, setConfirming] = useState(false);
  const time = proposal.releasedAt ? formatClock(proposal.releasedAt) : '';

  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-gray-200 bg-white p-4">
      <p className="flex items-center gap-2 text-qw-body font-medium text-qw-forest">
        <CircleCheck aria-hidden="true" className="size-5 shrink-0 text-qw-forest" />
        {time ? (
          <span>
            Vrijgegeven om <span>{time}</span>
          </span>
        ) : (
          <span>Vrijgegeven</span>
        )}
      </p>
      <p className="text-qw-meta text-qw-secondary">
        De chauffeurs zien hun ritten. De chauffeur kun je nog wisselen zolang de rit niet is
        gestart. Trek de vrijgave in om stops te wijzigen.
      </p>
      <Button variant="secondary" pending={pending} onClick={() => setConfirming(true)}>
        <Undo2 aria-hidden="true" />
        Vrijgave intrekken
      </Button>

      <Dialog open={confirming} onOpenChange={setConfirming}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Vrijgave intrekken?</DialogTitle>
            <DialogDescription>
              De ritten verdwijnen bij de chauffeurs en het voorstel wordt weer een concept. Een rit
              die al is gestart, kan niet meer worden ingetrokken.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter showCloseButton>
            <Button
              variant="destructive"
              onClick={() => {
                setConfirming(false);
                onWithdraw();
              }}
            >
              Intrekken
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
