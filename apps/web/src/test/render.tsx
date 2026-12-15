import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { vi } from 'vitest';

import { routes } from '@/app/router';

/** Rendert de echte routes met een verse QueryClient per test. */
export function renderApp(path: string) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  const view = render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return { ...view, router, queryClient };
}

type Handler = (init: RequestInit | undefined) => { status: number; body?: unknown };

/** Vervangt fetch door vaste antwoorden per "METHODE pad". Onbekende verzoeken falen luid. */
export function mockApi(handlers: Record<string, Handler>) {
  const calls: Array<{ key: string; init: RequestInit | undefined }> = [];
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const key = `${init?.method ?? 'GET'} ${String(input)}`;
    calls.push({ key, init });
    const handler = handlers[key];
    if (!handler) throw new Error(`Onverwacht verzoek in test: ${key}`);
    const { status, body } = handler(init);
    return new Response(body === undefined ? null : JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json' },
    });
  });
  vi.stubGlobal('fetch', fetchMock);
  return { calls };
}

export const PLANNER = {
  id: '5b0c3f6e-3a47-4c0f-9d0f-1f6a7c1e2b3a',
  email: 'planner@vandijk.nl',
  name: 'Sanne Planner',
  role: 'planner',
  organisation: { id: '0f6b1e0a-5c2d-4e7a-8b9c-1d2e3f4a5b6c', name: 'Van Dijk Transport' },
} as const;
