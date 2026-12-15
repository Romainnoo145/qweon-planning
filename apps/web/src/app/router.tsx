import type { RouteObject } from 'react-router';

import { AppShell } from '@/app/AppShell';
import { devRoutes } from '@/app/devRoutes';
import { HomeRedirect } from '@/app/HomeRedirect';
import { ForgotPasswordPage } from '@/features/auth/pages/ForgotPasswordPage';
import { AcceptInvitationPage, ResetPasswordPage } from '@/features/auth/pages/LinkTokenPages';
import { LoginPage } from '@/features/auth/pages/LoginPage';
import { RequireAuth } from '@/features/auth/RequireAuth';
import { Navigate } from 'react-router';
import { InstellingenPage } from '@/pages/InstellingenPage';
import { BeheerRoute } from '@/pages/BeheerRoute';
import { DagplanningPage } from '@/pages/DagplanningPage';
import { OpdrachtenPage } from '@/pages/OpdrachtenPage';
import { OrganisatiesPage } from '@/pages/OrganisatiesPage';
import { NotFoundPage } from '@/pages/PlaceholderPage';

export const routes: RouteObject[] = [
  { path: '/inloggen', element: <LoginPage /> },
  { path: '/wachtwoord-vergeten', element: <ForgotPasswordPage /> },
  { path: '/wachtwoord-herstellen', element: <ResetPasswordPage /> },
  { path: '/uitnodiging', element: <AcceptInvitationPage /> },
  ...devRoutes,
  {
    element: <RequireAuth />,
    children: [
      {
        element: <AppShell />,
        children: [
          { path: '/', element: <HomeRedirect /> },
          { path: '/dagplanning', element: <DagplanningPage /> },
          { path: '/opdrachten', element: <OpdrachtenPage /> },
          { path: '/beheer', element: <BeheerRoute /> },
          { path: '/platformbeheer', element: <OrganisatiesPage /> },
          { path: '/instellingen', element: <InstellingenPage /> },
          { path: '/account', element: <Navigate to="/instellingen" replace /> },
          { path: '*', element: <NotFoundPage /> },
        ],
      },
    ],
  },
];
