// Context, typen en querysleutels van de app-status (zonder componenten, zodat Fast Refresh werkt).
import { createContext } from 'react';

import type { NavApp } from '@/features/navigation/nav-app';
import type { FlushResult, PendingCompletion } from '@/features/trip/completion-queue';
import type { createApiClient } from '@/lib/api-client';

export const TRIP_KEY = ['trip', 'today'] as const;
export const ME_KEY = ['me'] as const;

export type AuthState = 'loading' | 'signed-in' | 'signed-out';

export interface AppContextValue {
  auth: AuthState;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  api: ReturnType<typeof createApiClient>;
  pending: PendingCompletion[];
  complete: (stopId: string) => Promise<void>;
  flush: () => Promise<FlushResult>;
  /** Laatste afwijzing van de server (bijvoorbeeld eerst ophalen), om te tonen. */
  rejection: string | null;
  clearRejection: () => void;
  /** Met welke app "Navigeer" de route opent; een keuze van dit toestel. */
  navApp: NavApp;
  setNavApp: (app: NavApp) => void;
}

export const AppContext = createContext<AppContextValue | null>(null);
