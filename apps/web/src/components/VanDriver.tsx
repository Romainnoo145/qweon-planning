import type { ReactNode } from 'react';

import { Badge } from '@/components/ui/Badge';
import { cn } from '@/lib/utils';

interface VanDriverProps {
  /** De getekende bus (VanAvatar). */
  van: ReactNode;
  /** Eerste regel: busnaam, eventueel met kentekenplaat. */
  title: ReactNode;
  driver: string | null | undefined;
  /**
   * Naam weglaten als de chauffeur er vlak onder al te kiezen is. De waarschuwing "Geen
   * chauffeur" blijft: zonder chauffeur kan de rit niet vrij.
   */
  hideDriver?: boolean;
  /** Extra regels onder de chauffeur (afstand, voortgang). */
  children?: ReactNode;
}

/**
 * Busje met chauffeur: de bus links, rechts de busnaam en daaronder rustig de naam van de
 * chauffeur, zonder foto. Ontbreekt de chauffeur, dan staat er een waarschuwing.
 */
export function VanDriver({ van, title, driver, hideDriver = false, children }: VanDriverProps) {
  return (
    <div className={cn('flex min-w-0 flex-1 gap-3', children ? 'items-start' : 'items-center')}>
      <span className={cn('flex shrink-0', children && 'pt-0.5')}>{van}</span>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">{title}</div>
        {driver ? (
          hideDriver ? null : (
            <span className="truncate text-theme-xs text-gray-500">{driver}</span>
          )
        ) : (
          <span>
            <Badge variant="attention">Geen chauffeur</Badge>
          </span>
        )}
        {children}
      </div>
    </div>
  );
}
