import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import {
  fetchFleet,
  lookupPlace,
  renewDriverPassword,
  saveDriver,
  savePlace,
  saveVehicle,
  type DriverBody,
  type PlaceBody,
  type Revisioned,
  type VehicleBody,
} from '@/features/fleet/api';

/** Eén sleutel voor busjes, chauffeurs en adresboek; iedere wijziging ververst hem. */
export const fleetQueryKey = ['fleet'] as const;

export function useFleet() {
  return useQuery({
    queryKey: fleetQueryKey,
    queryFn: ({ signal }) => fetchFleet(signal),
    staleTime: 30_000,
  });
}

interface SaveVariables<T> {
  body: T;
  target?: Revisioned;
}

/**
 * Opslaan en daarna de vlootlijst verversen. Bewust invalidate in plaats van setQueryData: een
 * antwoord met `initialPassword` komt zo nooit in de cache.
 */
function useSave<T, R>(save: (body: T, target?: Revisioned) => Promise<R>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ body, target }: SaveVariables<T>) => save(body, target),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: fleetQueryKey }),
  });
}

export function useSaveVehicle() {
  return useSave<VehicleBody, Awaited<ReturnType<typeof saveVehicle>>>(saveVehicle);
}

export function useSaveDriver() {
  return useSave<DriverBody, Awaited<ReturnType<typeof saveDriver>>>(saveDriver);
}

export function useSavePlace() {
  return useSave<PlaceBody, Awaited<ReturnType<typeof savePlace>>>(savePlace);
}

export function useRenewDriverPassword() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: renewDriverPassword,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: fleetQueryKey }),
  });
}

export function useLookupPlace() {
  return useMutation({ mutationFn: lookupPlace });
}
