import { Outlet, useNavigate } from 'react-router';

import { AppNav } from '@/app/AppNav';
import { useLogout, useMe } from '@/features/auth/session';
import { DemoContext } from '@/features/demo/context';
import { DemoBanner } from '@/features/demo/DemoBanner';

/**
 * App-schil in Google Maps-stijl: menu als rail links (desktop) of balk onderin (mobiel);
 * de pagina vult de rest. Kaartpagina's gebruiken die ruimte volledig, andere pagina's
 * scrollen binnen het inhoudsvlak.
 */
export function AppShell() {
  const { data: me } = useMe();
  const logout = useLogout();
  const navigate = useNavigate();
  if (!me) return null;

  const signOut = () =>
    logout.mutate(undefined, { onSettled: () => navigate('/inloggen', { replace: true }) });

  return (
    <DemoContext value={me.demo ?? null}>
      <div className="flex h-[100dvh] flex-col bg-gray-50 md:flex-row">
        <AppNav me={me} onSignOut={signOut} signingOut={logout.isPending} />
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <DemoBanner />
          <main
            id="inhoud"
            className="relative min-h-0 min-w-0 flex-1 overflow-y-auto pb-16 md:pb-0"
          >
            <Outlet />
          </main>
        </div>
      </div>
    </DemoContext>
  );
}
