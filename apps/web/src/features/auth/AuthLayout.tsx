import type { ReactNode } from 'react';

import { Logo } from '@/components/Logo';

interface AuthLayoutProps {
  title: string;
  intro?: string;
  children: ReactNode;
}

/**
 * Split voor inloggen en accountlinks (opbouw als shadcn login-02, MIT): links een gecentreerde
 * kaart met logo en formulier, rechts een routekaart in Qweon-kleuren. Op mobiel wordt de
 * routekaart een band bovenaan en schuift de formulierkaart er half overheen. De kaart is
 * decoratief.
 */
export function AuthLayout({ title, intro, children }: AuthLayoutProps) {
  return (
    <div className="grid min-h-[100dvh] grid-cols-[minmax(0,1fr)] grid-rows-[auto_1fr] bg-qw-canvas lg:grid-cols-[minmax(480px,5fr)_7fr] lg:grid-rows-1">
      <div
        aria-hidden="true"
        className="relative h-44 overflow-hidden sm:h-56 lg:order-2 lg:h-auto lg:border-l lg:border-qw-divider"
      >
        <img
          src="/login-routes.webp"
          alt=""
          width={905}
          height={1358}
          decoding="async"
          fetchPriority="high"
          className="absolute inset-0 size-full object-cover object-[60%_45%]"
        />
      </div>

      <div className="flex justify-center px-4 pb-10 sm:px-8 lg:order-1 lg:items-center lg:py-12">
        <main className="relative -mt-12 flex w-full max-w-[420px] flex-col gap-7 self-start rounded-qw-dialog bg-qw-card p-6 shadow-qw-float sm:p-9 lg:mt-0 lg:self-auto">
          <Logo />
          <div className="flex flex-col gap-2">
            <h1 className="text-qw-display">{title}</h1>
            {intro ? <p className="text-qw-body text-qw-secondary">{intro}</p> : null}
          </div>
          {children}
        </main>
      </div>
    </div>
  );
}
