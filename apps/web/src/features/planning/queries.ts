import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';

import {
  assignDriver,
  transferStop,
  calculateProposal,
  fetchProposal,
  fetchTrips,
  releaseProposal,
  reorderRoute,
  withdrawProposal,
  type Proposal,
  type PlanningOptions,
} from '@/features/planning/api';
import { ApiError, apiRequest } from '@/lib/api';

export const proposalKey = (day: string) => ['planning', day, 'proposal'] as const;
export const tripsKey = (day: string) => ['planning', day, 'trips'] as const;

/**
 * Voortgang van de ritten na vrijgeven: hoeveel stops elke chauffeur al heeft afgemeld. Ververst
 * elke 30 seconden, alleen zolang het voorstel vrijgegeven is.
 */
export function useTripProgress(day: string, enabled: boolean) {
  return useQuery({
    queryKey: tripsKey(day),
    queryFn: ({ signal }) => fetchTrips(day, signal),
    enabled,
    refetchInterval: enabled ? 30_000 : false,
  });
}

export function useProposal(day: string) {
  return useQuery({
    queryKey: proposalKey(day),
    queryFn: ({ signal }) => fetchProposal(day, signal),
    staleTime: 15_000,
  });
}

// Losse objecten: de sleutel ['fleet'] wordt gedeeld met Beheer en Opdrachten. Zo blijft het
// volledige antwoord in de cache staan, wie hem ook als eerste ophaalt.
const planningFleetSchema = z.looseObject({
  places: z
    .array(
      z.looseObject({
        id: z.string(),
        active: z.boolean(),
        isDefault: z.boolean(),
        latitude: z.number(),
        longitude: z.number(),
      }),
    )
    .optional(),
  vehicles: z.array(
    z.looseObject({
      id: z.string(),
      name: z.string(),
      active: z.boolean(),
      plate: z.string().nullable().optional(),
      color: z.string().optional(),
      capacityKg: z.number().optional(),
      volumeM3: z.number().nullable().optional(),
      depotId: z.string().nullable().optional(),
      returnToDepot: z.boolean().optional(),
      defaultDriverId: z.string().nullable().optional(),
    }),
  ),
  drivers: z
    .array(z.looseObject({ id: z.string(), name: z.string(), active: z.boolean() }))
    .optional(),
});
export type PlanningFleet = z.infer<typeof planningFleetSchema>;
export type PlanningVehicle = PlanningFleet['vehicles'][number];
export type PlanningDriver = NonNullable<PlanningFleet['drivers']>[number];

export function usePlanningFleet() {
  return useQuery({
    queryKey: ['fleet'],
    queryFn: ({ signal }) => apiRequest('/api/fleet', { schema: planningFleetSchema, signal }),
    staleTime: 60_000,
  });
}

/** Fout uit een planningsactie, klaar om in het paneel te tonen. */
export interface PlanningProblem {
  message: string;
  code: string;
}

export function toProblem(error: unknown): PlanningProblem {
  if (error instanceof ApiError) return { message: error.message, code: error.code };
  return { message: 'Er ging iets mis. Probeer het opnieuw.', code: 'unknown' };
}

interface Callbacks {
  onSuccess?: (proposal: Proposal) => void;
  onError?: (problem: PlanningProblem) => void;
}

/**
 * Alle wijzigingen aan het voorstel van één dag. Elk antwoord vervangt het voorstel in de cache;
 * een verouderde revisie haalt het voorstel opnieuw op.
 */
export function usePlanningActions(day: string, { onSuccess, onError }: Callbacks) {
  const queryClient = useQueryClient();
  const key = proposalKey(day);

  function store(proposal: Proposal) {
    queryClient.setQueryData(key, proposal);
    onSuccess?.(proposal);
  }

  function fail(error: unknown) {
    const problem = toProblem(error);
    if (problem.code === 'stale_revision' || (error instanceof ApiError && error.status === 404)) {
      void queryClient.invalidateQueries({ queryKey: key });
      void queryClient.invalidateQueries({ queryKey: ['fleet'] });
      void queryClient.invalidateQueries({ queryKey: ['orders', day] });
    }
    onError?.(problem);
  }

  const refreshOrders = () => queryClient.invalidateQueries({ queryKey: ['orders', day] });

  const calculate = useMutation({
    mutationFn: ({ vehicleIds, options }: { vehicleIds: string[]; options: PlanningOptions }) =>
      calculateProposal(day, vehicleIds, options),
    onSuccess: (proposal) => {
      store(proposal);
      void refreshOrders();
    },
    onError: fail,
  });

  const reorder = useMutation({
    mutationFn: (input: { proposal: Proposal; vehicleId: string; orderStopIds: string[] }) =>
      reorderRoute(input.proposal.id, {
        revision: input.proposal.revision,
        vehicleId: input.vehicleId,
        orderStopIds: input.orderStopIds,
      }),
    // Direct de nieuwe volgorde tonen; bij een fout gaat de lijst terug naar de vorige stand.
    onMutate: async ({ proposal, vehicleId, orderStopIds }) => {
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<Proposal | null>(key);
      const routes = proposal.routes.map((route) => {
        if (route.vehicleId !== vehicleId) return route;
        const byId = new Map(route.stops.map((stop) => [stop.orderStopId, stop]));
        const stops = orderStopIds.flatMap((id) => {
          const stop = byId.get(id);
          return stop ? [stop] : [];
        });
        return { ...route, stops };
      });
      const optimistic: Proposal = { ...proposal, routes };
      queryClient.setQueryData(key, optimistic);
      return { previous };
    },
    onSuccess: store,
    onError: (error, _input, context) => {
      if (context) queryClient.setQueryData(key, context.previous);
      fail(error);
    },
  });

  const transfer = useMutation({
    mutationFn: ({
      proposal,
      sourceVehicleId,
      targetVehicleId,
      orderIds,
      beforeOrderStopId,
    }: {
      proposal: Proposal;
      sourceVehicleId: string;
      targetVehicleId: string;
      orderIds: string[];
      beforeOrderStopId: string | null;
    }) =>
      transferStop(proposal.id, {
        revision: proposal.revision,
        sourceVehicleId,
        targetVehicleId,
        orderIds,
        beforeOrderStopId,
      }),
    onSuccess: (proposal) => {
      store(proposal);
      void refreshOrders();
    },
    onError: fail,
  });

  const driver = useMutation({
    mutationFn: (input: { proposal: Proposal; vehicleId: string; driverId: string | null }) =>
      assignDriver(input.proposal.id, input.vehicleId, {
        revision: input.proposal.revision,
        driverId: input.driverId,
      }),
    onSuccess: (proposal) => {
      store(proposal);
      void queryClient.invalidateQueries({ queryKey: tripsKey(day) });
    },
    onError: fail,
  });

  const release = useMutation({
    mutationFn: (proposal: Proposal) => releaseProposal(proposal.id, proposal.revision),
    onSuccess: (proposal) => {
      store(proposal);
      void refreshOrders();
    },
    onError: fail,
  });

  const withdraw = useMutation({
    mutationFn: (proposal: Proposal) => withdrawProposal(proposal.id, proposal.revision),
    onSuccess: (proposal) => {
      store(proposal);
      void refreshOrders();
    },
    onError: fail,
  });

  return { calculate, reorder, transfer, driver, release, withdraw };
}
