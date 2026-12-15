// Eén plek voor sessie, API, wachtrij en rit. Schermen lezen via de hooks in hooks.ts.
import { QueryClient, QueryClientProvider, useQueryClient } from '@tanstack/react-query';
import * as Crypto from 'expo-crypto';
import * as Network from 'expo-network';
import { type ReactNode, useCallback, useEffect, useMemo, useState } from 'react';
import { AppState } from 'react-native';

import { AppContext, type AuthState, TRIP_KEY } from '@/features/app/app-context';
import { createNavAppStorage, DEFAULT_NAV_APP, type NavApp } from '@/features/navigation/nav-app';
import { createCompletionQueue, type PendingCompletion } from '@/features/trip/completion-queue';
import { createFileQueueStorage } from '@/features/trip/queue-storage';
import { ApiError, createApiClient } from '@/lib/api-client';
import { type LoginResult, loginSchema, tripSchema } from '@/lib/api-schemas';
import { config } from '@/lib/config';
import { createSessionStore } from '@/lib/session';

/**
 * Signaal "de server wees de sessie af" (401), van de API-client naar de provider. Een klein
 * extern systeem zonder React: de client roept `notify` aan, de provider abonneert in een effect.
 */
function createUnauthorizedSignal() {
  const listeners = new Set<() => void>();
  return {
    notify: () => listeners.forEach((listener) => listener()),
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: (count, error) =>
        count < 2 && !(error instanceof ApiError && error.status < 500 && error.status !== 408),
      staleTime: 15_000,
    },
  },
});

function AppState_({ children }: { children: ReactNode }) {
  const client = useQueryClient();
  const session = useMemo(() => createSessionStore(), []);
  const [auth, setAuth] = useState<AuthState>('loading');
  const [pending, setPending] = useState<PendingCompletion[]>([]);
  const [rejection, setRejection] = useState<string | null>(null);
  const navStorage = useMemo(() => createNavAppStorage(), []);
  const [navApp, setNavAppState] = useState<NavApp>(DEFAULT_NAV_APP);

  const unauthorized = useMemo(() => createUnauthorizedSignal(), []);
  const api = useMemo(
    () =>
      createApiClient({
        baseUrl: config.apiUrl,
        getToken: () => session.read(),
        onUnauthorized: unauthorized.notify,
      }),
    [session, unauthorized],
  );

  // Een 401 midden in een rit: sessie wissen en naar inloggen. Meerdere 401's tegelijk wissen
  // hooguit een paar keer extra; dat is onschadelijk.
  useEffect(
    () =>
      unauthorized.subscribe(() => {
        void session.clear().finally(() => {
          client.clear();
          setAuth('signed-out');
        });
      }),
    [client, session, unauthorized],
  );

  const queue = useMemo(
    () =>
      createCompletionQueue({
        storage: createFileQueueStorage(),
        newKey: () => Crypto.randomUUID(),
        send: (item) =>
          api.request(`/api/driver/stops/${item.stopId}/complete`, {
            method: 'POST',
            body: { idempotencyKey: item.idempotencyKey, completedAt: item.completedAt },
            schema: tripSchema,
          }),
      }),
    [api],
  );

  const flush = useCallback(async () => {
    const result = await queue.flush();
    if (result.kind !== 'offline' && result.trip) {
      client.setQueryData(TRIP_KEY, { trip: result.trip });
    }
    if (result.kind === 'rejected') {
      setRejection(result.error.message);
      await client.invalidateQueries({ queryKey: TRIP_KEY });
    }
    setPending(await queue.pending());
    return result;
  }, [client, queue]);

  // Opstarten: sessie, openstaande afmeldingen en navigatie-app van vorige keer.
  useEffect(() => {
    let active = true;
    void (async () => {
      const [token, items, app] = await Promise.all([
        session.read(),
        queue.pending(),
        navStorage.load().catch(() => DEFAULT_NAV_APP),
      ]);
      if (!active) return;
      setPending(items);
      setNavAppState(app);
      setAuth(token ? 'signed-in' : 'signed-out');
    })();
    return () => {
      active = false;
    };
  }, [navStorage, queue, session]);

  // Keuze direct tonen; lukt opslaan niet, dan geldt hij alleen tot de app herstart.
  const setNavApp = useCallback(
    (app: NavApp) => {
      setNavAppState(app);
      void navStorage.save(app).catch(() => undefined);
    },
    [navStorage],
  );

  // Versturen zodra er weer verbinding is of de app terug op de voorgrond komt.
  useEffect(() => {
    if (auth !== 'signed-in') return undefined;
    // Eerste poging meteen na inloggen of opstarten, buiten de effect-body (flush zet state).
    const first = setTimeout(() => void flush(), 0);
    const network = Network.addNetworkStateListener((state) => {
      if (state.isInternetReachable !== false && state.isConnected) void flush();
    });
    const appState = AppState.addEventListener('change', (next) => {
      if (next === 'active') void flush();
    });
    const timer = setInterval(() => void flush(), 30_000);
    return () => {
      clearTimeout(first);
      network.remove();
      appState.remove();
      clearInterval(timer);
    };
  }, [auth, flush]);

  const login = useCallback(
    async (email: string, password: string) => {
      const result: LoginResult = await api.request('/api/driver/login', {
        method: 'POST',
        body: { email: email.trim(), password },
        schema: loginSchema,
        skipAuth: true,
      });
      await session.write(result.token, result.expiresAt);
      client.clear();
      setAuth('signed-in');
    },
    [api, client, session],
  );

  const logout = useCallback(async () => {
    try {
      await api.request('/api/driver/logout', { method: 'POST' });
    } catch {
      // Ook zonder verbinding uitloggen: het token wordt hier gewist en verloopt op de server.
    }
    await session.clear();
    client.clear();
    setAuth('signed-out');
  }, [api, client, session]);

  const complete = useCallback(
    async (stopId: string) => {
      await queue.enqueue(stopId, new Date());
      setPending(await queue.pending());
      await flush();
    },
    [flush, queue],
  );

  const value = useMemo(
    () => ({
      auth,
      login,
      logout,
      api,
      pending,
      complete,
      flush,
      rejection,
      clearRejection: () => setRejection(null),
      navApp,
      setNavApp,
    }),
    [api, auth, complete, flush, login, logout, navApp, pending, rejection, setNavApp],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function AppProvider({ children }: { children: ReactNode }) {
  return (
    <QueryClientProvider client={queryClient}>
      <AppState_>{children}</AppState_>
    </QueryClientProvider>
  );
}
