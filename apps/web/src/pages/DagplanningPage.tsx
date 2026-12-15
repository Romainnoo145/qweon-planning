import { Pencil, RefreshCw } from 'lucide-react';
import { lazy, Suspense, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';

import { Mark } from '@/components/Mark';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { DatePicker } from '@/components/ui/DatePicker';
import { Skeleton } from '@/components/ui/Skeleton';
import { useOrders } from '@/features/orders/queries';
import { buildMapFeatures, routeBounds, summarize } from '@/features/planning/model';
import { ProposalView } from '@/features/planning/ProposalView';
import { RoutePicker } from '@/features/planning/RoutePicker';
import {
  usePlanningActions,
  usePlanningFleet,
  useProposal,
  type PlanningProblem,
} from '@/features/planning/queries';
import { VanSelection } from '@/features/planning/VanSelection';
import { todayIso } from '@/lib/dates';
import { ProposalDialog } from '@/features/planning/ProposalDialog';
import { PlanningOptions } from '@/features/planning/PlanningOptions';
import {
  roundModeFor,
  type Dimension,
  type PlanningOptions as Options,
} from '@/features/planning/api';
import { useDemo, scenarioDate } from '@/features/demo/context';

const MapCanvas = lazy(() => import('@/features/map/MapCanvas'));

const MAP_PADDING = { bottom: 0 };

/** Dagplanning met een apart conceptvoorstel vóór vrijgave aan chauffeurs. */
export function DagplanningPage() {
  const [params, setParams] = useSearchParams();
  const requested = params.get('datum') ?? '';
  const demo = useDemo();
  const day = scenarioDate(requested, demo, todayIso());

  const proposalQuery = useProposal(day);
  const storedProposal = proposalQuery.data ?? null;
  const orders = useOrders(day);
  const fleet = usePlanningFleet();
  const [choice, setChoice] = useState<{ day: string; value: Options } | null>(null);
  const defaultDepot = fleet.data?.places?.find((p) => p.active && p.isDefault);
  const roundMode = roundModeFor(demo);
  const options: Options =
    choice?.day === day
      ? choice.value
      : storedProposal
        ? {
            dimensions: storedProposal.dimensions as Dimension[],
            roundMode: storedProposal.roundMode ?? roundMode,
          }
        : {
            dimensions: demo ? ['weightKg', 'volumeLiters'] : ['weightKg'],
            roundMode,
          };
  const changed =
    storedProposal?.status === 'draft' &&
    (JSON.stringify(options.dimensions) !== JSON.stringify(storedProposal.dimensions) ||
      options.roundMode !== (storedProposal.roundMode ?? roundMode));
  const proposal = changed ? null : storedProposal;
  const noProposal = proposalQuery.isSuccess && proposal === null;

  const [reviewId, setReviewId] = useState<string | null>(null);
  const [chosen, setChosen] = useState<string | null>(null);
  const [problem, setProblem] = useState<PlanningProblem | null>(null);
  const [announcement, setAnnouncement] = useState('');
  // Opdrachten van de dag op id: een stop klapt daarmee zijn zending uit.
  const ordersById = useMemo(
    () => new Map((orders.data?.orders ?? []).map((order) => [order.id, order])),
    [orders.data],
  );

  const actions = usePlanningActions(day, {
    onSuccess: (next) => {
      setProblem(null);
      if (next.status === 'released') setReviewId(null);
    },
    onError: setProblem,
  });

  const routes = proposal?.routes;
  const selectedVehicleId = useMemo(() => {
    if (!routes || routes.length === 0) return null;
    if (chosen && routes.some((route) => route.vehicleId === chosen)) return chosen;
    return (
      [...routes].sort((a, b) =>
        a.vehicleName.localeCompare(b.vehicleName, 'nl', { numeric: true }),
      )[0]?.vehicleId ?? null
    );
  }, [routes, chosen]);

  const depots = useMemo(
    () =>
      new Map(
        (fleet.data?.vehicles ?? []).flatMap((v) => {
          const depot = fleet.data?.places?.find((p) => p.id === (v.depotId ?? defaultDepot?.id));
          return depot ? [[v.id, { lat: depot.latitude, lng: depot.longitude }] as const] : [];
        }),
      ),
    [fleet.data, defaultDepot],
  );

  const mapFeatures = useMemo(
    () =>
      routes
        ? buildMapFeatures(
            routes,
            selectedVehicleId,
            proposal?.roundMode === 'single_depot_round',
            depots,
          )
        : null,
    [routes, selectedVehicleId, proposal?.roundMode, depots],
  );
  const proposalId = proposal?.id;
  const fitTo = useMemo(() => {
    const bounds = routeBounds(routes?.find((route) => route.vehicleId === selectedVehicleId));
    if (bounds && proposalId) return { key: `${proposalId}:${selectedVehicleId}`, bounds };
    const depot = defaultDepot ?? fleet.data?.places?.find((p) => p.active);
    return depot
      ? {
          key: `depot:${depot.id}`,
          bounds: [
            [depot.longitude - 0.08, depot.latitude - 0.05],
            [depot.longitude + 0.08, depot.latitude + 0.05],
          ] as [[number, number], [number, number]],
        }
      : null;
  }, [routes, selectedVehicleId, proposalId, defaultDepot, fleet.data?.places]);

  function changeDay(next: string) {
    if (!next || next === day) return;
    setParams(
      (current) => {
        const updated = new URLSearchParams(current);
        updated.set('datum', next);
        return updated;
      },
      { replace: true },
    );
    setChosen(null);
    setReviewId(null);
    setProblem(null);
  }

  function calculate(vehicleIds: string[]) {
    if (actions.calculate.isPending) return;
    setProblem(null);
    setAnnouncement('Voorstel wordt berekend.');
    actions.calculate.mutate(
      { vehicleIds, options },
      {
        onSuccess: (next) => {
          setChosen(null);
          setReviewId(reviewId ? next.id : null);
          setAnnouncement(`Voorstel berekend: ${summarize(next)}.`);
        },
      },
    );
  }

  function recalculate() {
    if (proposal) calculate(proposal.routes.map((route) => route.vehicleId));
  }

  const drivers = fleet.data?.drivers ?? [];
  let status: string | null = null;
  if (proposal) status = summarize(proposal);
  else if (noProposal && orders.data) {
    const ready = orders.data.counts.ready;
    status = `${ready} ${ready === 1 ? 'opdracht' : 'opdrachten'} klaar om te plannen`;
  } else if (noProposal) status = 'Nog geen voorstel';
  else if (proposalQuery.isError) status = 'Voorstel niet geladen';

  let body;
  if (proposalQuery.isPending) {
    body = <PanelSkeleton />;
  } else if (proposalQuery.isError) {
    body = (
      <Retry message={proposalQuery.error.message} onRetry={() => void proposalQuery.refetch()} />
    );
  } else if (proposal) {
    body = (
      <ProposalView
        showRoutePicker={false}
        showActions={proposal.status === 'released'}
        readOnly={proposal.status === 'draft'}
        proposal={proposal}
        selectedVehicleId={selectedVehicleId}
        drivers={drivers}
        actions={actions}
        onSelect={setChosen}
        onRecalculate={recalculate}
        announce={setAnnouncement}
        orders={ordersById}
        depots={depots}
      />
    );
  } else if (orders.isPending || fleet.isPending) {
    body = <PanelSkeleton />;
  } else if (orders.isError) {
    body = <Retry message={orders.error.message} onRetry={() => void orders.refetch()} />;
  } else if (fleet.isError) {
    body = <Retry message={fleet.error.message} onRetry={() => void fleet.refetch()} />;
  } else {
    body = (
      <VanSelection
        key={day}
        day={day}
        readyCount={orders.data.counts.ready}
        vehicles={fleet.data.vehicles}
        drivers={drivers}
        pending={actions.calculate.isPending}
        onCalculate={calculate}
      />
    );
  }

  return (
    <>
      <div className="relative h-full min-h-[480px] overflow-hidden md:grid md:grid-cols-[420px_minmax(0,1fr)]">
        <div className="absolute inset-0 md:relative md:col-start-2 md:row-start-1">
          <Suspense fallback={<div className="absolute inset-0 bg-qw-app" />}>
            <MapCanvas
              padding={MAP_PADDING}
              routes={mapFeatures}
              onSelectVehicle={setChosen}
              fitTo={fitTo}
            />
          </Suspense>
        </div>

        <section
          aria-labelledby="dagplanning-titel"
          className="absolute inset-x-2 bottom-2 z-10 flex max-h-[60%] min-w-0 flex-col overflow-hidden rounded-2xl border border-gray-200 bg-gray-50 shadow-theme-xl md:relative md:inset-auto md:col-start-1 md:row-start-1 md:max-h-none md:rounded-none md:border-0 md:border-r md:bg-white md:shadow-none"
        >
          <span
            aria-hidden="true"
            className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-gray-300 md:hidden"
          />
          <header className="flex shrink-0 flex-col gap-3 px-4 pt-3 pb-3 md:px-5 md:pt-5 md:pb-4">
            <div className="flex min-w-0 items-center gap-3">
              <Mark className="size-8 shrink-0 md:hidden" />
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <h1
                  id="dagplanning-titel"
                  className="text-xl leading-[30px] font-semibold text-gray-800"
                >
                  Dagplanning
                </h1>
                {status === null ? (
                  <Skeleton className="h-5 w-40" />
                ) : (
                  <p className="text-theme-sm text-gray-500">{status}</p>
                )}
              </div>
            </div>
            <div className="grid grid-cols-2 items-center gap-2">
              <DatePicker
                label="Plandatum"
                value={day}
                onChange={changeDay}
                className="min-w-0 [&_label]:sr-only [&_button]:gap-2 [&_button]:px-3"
              />
              {proposal && (
                <RoutePicker
                  routes={proposal.routes}
                  selectedVehicleId={selectedVehicleId}
                  onSelect={setChosen}
                />
              )}
            </div>
            {proposal?.status === 'draft' && (
              <div className="flex items-center justify-between gap-3">
                <Badge variant="done">Concept</Badge>
                <Button variant="secondary" onClick={() => setReviewId(proposal.id)}>
                  <Pencil aria-hidden="true" />
                  Bewerken
                </Button>
              </div>
            )}
          </header>

          <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-5 pb-5">
            {!proposal && storedProposal?.status !== 'released' && (
              <PlanningOptions
                value={options}
                onChange={(value) => setChoice({ day, value })}
                disabled={actions.calculate.isPending}
              />
            )}
            {changed ? (
              <p role="status" className="px-2 text-sm text-gray-600">
                De opties zijn gewijzigd. Bereken een nieuw voorstel.
              </p>
            ) : null}
            {problem ? (
              <ProblemNotice
                problem={problem}
                recalculating={actions.calculate.isPending}
                onRecalculate={proposal ? recalculate : undefined}
              />
            ) : null}
            {body}
            {proposal?.status === 'draft' && (
              <details className="border-t border-gray-200 pt-4 text-sm text-gray-600">
                <summary className="cursor-pointer font-medium">Berekeningsinstellingen</summary>
                <div className="pt-3">
                  <PlanningOptions
                    value={options}
                    onChange={(value) => setChoice({ day, value })}
                    disabled={actions.calculate.isPending}
                  />
                </div>
              </details>
            )}
          </div>

          <p aria-live="polite" role="status" className="sr-only">
            {announcement}
          </p>
        </section>
      </div>
      {proposal?.status === 'draft' && (
        <ProposalDialog
          onChangeDay={changeDay}
          open={reviewId === proposal.id}
          onClose={() => setReviewId(null)}
          proposal={proposal}
          selectedVehicleId={selectedVehicleId}
          onSelect={setChosen}
          drivers={drivers}
          actions={actions}
          onRecalculate={recalculate}
          announce={setAnnouncement}
          orders={ordersById}
          problem={problem}
          depots={
            new Map(
              (fleet.data?.vehicles ?? []).flatMap((v) => {
                const depot = fleet.data?.places?.find(
                  (p) => p.id === (v.depotId ?? defaultDepot?.id),
                );
                return depot ? [[v.id, { lat: depot.latitude, lng: depot.longitude }]] : [];
              }),
            )
          }
        />
      )}
    </>
  );
}

function PanelSkeleton() {
  return (
    <div className="flex flex-col gap-2" aria-busy="true">
      <span className="sr-only">Dagplanning laden</span>
      <Skeleton className="h-40 rounded-qw-card" />
      <Skeleton className="h-14 rounded-qw-card" />
      <Skeleton className="h-14 rounded-qw-card" />
    </div>
  );
}

function Retry({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div role="alert" className="flex flex-col gap-3 rounded-qw-card bg-qw-danger-soft p-4">
      <p className="text-qw-body font-medium text-qw-danger">{message}</p>
      <Button variant="secondary" className="self-start" onClick={onRetry}>
        <RefreshCw aria-hidden="true" />
        Opnieuw proberen
      </Button>
    </div>
  );
}

interface ProblemNoticeProps {
  problem: PlanningProblem;
  recalculating: boolean;
  onRecalculate?: () => void;
}

/** Fout van de laatste actie, met de Nederlandse melding van de API. */
function ProblemNotice({ problem, recalculating, onRecalculate }: ProblemNoticeProps) {
  const stale = problem.code === 'PROPOSAL_STALE';
  return (
    <div role="alert" className="flex flex-col gap-3 rounded-qw-card bg-qw-danger-soft p-4">
      <p className="text-qw-body font-medium text-qw-danger">{problem.message}</p>
      {stale && onRecalculate ? (
        <Button
          variant="secondary"
          className="self-start"
          pending={recalculating}
          onClick={onRecalculate}
        >
          <RefreshCw aria-hidden="true" />
          Opnieuw berekenen
        </Button>
      ) : null}
    </div>
  );
}
