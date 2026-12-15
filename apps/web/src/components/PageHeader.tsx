import type { ReactNode } from 'react';

import { Mark } from '@/components/Mark';

interface PageHeaderProps {
  title: string;
  description?: ReactNode;
  /** Knoppen rechts naast de titel (bijvoorbeeld Importeren). */
  actions?: ReactNode;
  /** Tabs onderin de kop (TabsList variant line); de actieve tab staat op de onderrand. */
  tabs?: ReactNode;
}

/**
 * Witte bovenbalk naar TailAdmin/free-nextjs-admin-dashboard, layout/AppHeader.tsx (wit, border-b
 * gray-200, sticky) met de titel en acties van common/PageBreadCrumb.tsx (MIT). Zo ontstaat de
 * rangorde donkergroen menu, witte kop, grijs werkvlak, witte kaarten. Tabs horen bij de kop en
 * staan erin, niet los op het werkvlak. Een broodkruimel laten we weg: de app is één niveau diep. Op
 * mobiel staat het beeldmerk voor de titel omdat de rail daar ontbreekt.
 */
export function PageHeader({ title, description, actions, tabs }: PageHeaderProps) {
  return (
    <header className="sticky top-0 z-20 mb-4 border-b border-gray-200 bg-white px-4 md:mb-6 md:px-6">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 py-4">
        <div className="flex min-w-0 flex-col gap-1">
          <div className="flex items-center gap-3">
            <Mark className="size-7 md:hidden" />
            <h1 className="text-xl leading-[30px] font-semibold text-gray-800">{title}</h1>
          </div>
          {description ? <p className="text-theme-sm text-gray-500">{description}</p> : null}
        </div>
        {actions ? <div className="flex flex-wrap items-center gap-3">{actions}</div> : null}
      </div>
      {tabs ? <div className="-mb-px">{tabs}</div> : null}
    </header>
  );
}
