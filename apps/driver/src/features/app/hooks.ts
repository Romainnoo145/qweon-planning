// Hooks voor schermen: app-status, rit van vandaag en de ingelogde chauffeur.
import { useQuery } from '@tanstack/react-query';
import { useContext } from 'react';

import { AppContext, type AppContextValue, ME_KEY, TRIP_KEY } from '@/features/app/app-context';
import { withPending } from '@/features/trip/completion-queue';
import { NetworkError } from '@/lib/api-client';
import { meSchema, type Trip, tripEnvelopeSchema } from '@/lib/api-schemas';

export function useApp(): AppContextValue {
  const value = useContext(AppContext);
  if (!value) throw new Error('useApp buiten AppProvider');
  return value;
}

/** Rit van vandaag, met afmeldingen uit de wachtrij al verwerkt. */
export function useTodayTrip() {
  const { api, pending, auth } = useApp();
  const query = useQuery({
    queryKey: TRIP_KEY,
    enabled: auth === 'signed-in',
    queryFn: () => api.request('/api/driver/trips/today', { schema: tripEnvelopeSchema }),
    refetchInterval: 60_000,
  });
  const trip: Trip | null = query.data?.trip ? withPending(query.data.trip, pending) : null;
  return { ...query, trip, offline: query.error instanceof NetworkError };
}

export function useMe() {
  const { api, auth } = useApp();
  return useQuery({
    queryKey: ME_KEY,
    enabled: auth === 'signed-in',
    queryFn: () => api.request('/api/driver/me', { schema: meSchema }),
    staleTime: 5 * 60_000,
  });
}
