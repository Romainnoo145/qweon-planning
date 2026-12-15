import { lazy, Suspense, useId, type ComponentProps } from 'react';
import { Button } from '@/components/ui/Button';
import { DatePicker } from '@/components/ui/DatePicker';
import { RoutePicker } from './RoutePicker';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/Dialog';
import { Alert } from '@/components/ui/Alert';
import {
  buildMapFeatures,
  formatClock,
  routeBounds,
  routesWithoutDriver,
  summarize,
} from './model';
import { ProposalView } from './ProposalView';
import type { PlanningProblem } from './queries';
const MapCanvas = lazy(() => import('@/features/map/MapCanvas'));
type Props = ComponentProps<typeof ProposalView> & {
  open: boolean;
  onChangeDay: (day: string) => void;
  onClose: () => void;
  problem: PlanningProblem | null;
};
export function ProposalDialog({ open, onClose, onChangeDay, problem, ...props }: Props) {
  const { proposal, selectedVehicleId, actions, onRecalculate, onSelect } = props;
  const busy =
    actions.calculate.isPending ||
    actions.reorder.isPending ||
    actions.transfer.isPending ||
    actions.driver.isPending ||
    actions.release.isPending;
  const reasonId = useId();
  const missing = routesWithoutDriver(proposal);
  const canRelease = proposal.routes.some((r) => r.stops.length) && missing.length === 0;
  const map = buildMapFeatures(proposal.routes, selectedVehicleId, true, props.depots);
  const bounds = routeBounds(proposal.routes.find((r) => r.vehicleId === selectedVehicleId));
  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        if (!value && !busy) onClose();
      }}
    >
      <DialogContent
        showCloseButton={!busy}
        className="flex h-[90dvh] w-[calc(100vw-3rem)] max-w-[1400px] flex-col gap-0 overflow-hidden p-0 sm:max-w-[1400px] sm:p-0"
      >
        <DialogHeader className="shrink-0 border-b border-gray-200 px-6 py-5 pr-16">
          <DialogTitle>Routevoorstel controleren</DialogTitle>
          <DialogDescription>
            {summarize(proposal)}. Pas de volgorde en chauffeurs aan. Pas na vrijgeven verschijnen
            de rondes in de chauffeursapp.
          </DialogDescription>
          <div className="mt-3 grid w-full max-w-[376px] grid-cols-2 items-center gap-2">
            <DatePicker
              label="Plandatum"
              value={proposal.date}
              onChange={onChangeDay}
              className="min-w-0 [&_label]:sr-only [&_button]:gap-2 [&_button]:px-3"
            />
            <RoutePicker
              routes={proposal.routes}
              selectedVehicleId={selectedVehicleId}
              onSelect={onSelect}
            />
          </div>
        </DialogHeader>
        {problem && (
          <div className="px-6 pt-3">
            <Alert tone="error">
              {problem.message}
              {problem.code === 'PROPOSAL_STALE' && (
                <Button variant="secondary" disabled={busy} onClick={onRecalculate}>
                  Opnieuw berekenen
                </Button>
              )}
            </Alert>
          </div>
        )}
        <div className="grid min-h-0 flex-1 grid-cols-1 md:grid-cols-[400px_minmax(0,1fr)]">
          <div className="min-h-0 overflow-y-auto px-5 pb-5">
            <ProposalView {...props} showActions={false} showRoutePicker={false} />
          </div>
          <div className="relative hidden min-h-0 border-l border-gray-200 md:block">
            <Suspense fallback={<div className="h-full bg-gray-50" />}>
              <MapCanvas
                routes={map}
                onSelectVehicle={onSelect}
                fitTo={bounds ? { key: `${proposal.id}:${selectedVehicleId}`, bounds } : null}
              />
            </Suspense>
          </div>
        </div>
        <footer className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-gray-200 bg-white px-6 py-4">
          <div id={reasonId} className="text-sm text-gray-600">
            {missing.length
              ? `Kies eerst een chauffeur voor ${missing.map((r) => r.vehicleName).join(', ')}.`
              : 'Dit is een concept. Er is nog niets vrijgegeven.'}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" disabled={busy} onClick={onClose}>
              Later verder
            </Button>
            <Button
              variant="secondary"
              disabled={busy}
              pending={actions.calculate.isPending}
              onClick={onRecalculate}
            >
              Opnieuw berekenen
            </Button>
            <Button
              aria-describedby={reasonId}
              disabled={busy || !canRelease}
              pending={actions.release.isPending}
              onClick={() =>
                actions.release.mutate(proposal, {
                  onSuccess: (next) =>
                    props.announce(
                      next.releasedAt
                        ? `Vrijgegeven om ${formatClock(next.releasedAt)}.`
                        : 'Voorstel vrijgegeven.',
                    ),
                })
              }
            >
              Vrijgeven aan chauffeurs
            </Button>
          </div>
        </footer>
      </DialogContent>
    </Dialog>
  );
}
