import type { RouteObject } from 'react-router';

/**
 * Overzicht van alle UI-bouwstenen op /_ui; alleen in ontwikkeling. In de productiebuild is
 * `import.meta.env.DEV` false, waardoor Vite de pagina en al haar imports volledig weglaat.
 * De pagina laadt via de lazy-route van React Router (eigen bestand, pas bij bezoek).
 */
export const devRoutes: RouteObject[] = import.meta.env.DEV
  ? [
      {
        path: '/_ui',
        lazy: async () => ({ Component: (await import('@/pages/UiShowcasePage')).default }),
      },
    ]
  : [];
