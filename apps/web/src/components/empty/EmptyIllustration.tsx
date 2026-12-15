import type { ReactNode } from 'react';

import { cn } from '@/lib/utils';

export interface EmptyIllustrationProps {
  className?: string;
}

/**
 * Gedeelde basis voor de eigen Qweon-lege-staat-tekeningen: 96 × 96, lijnen van 1.75 px met ronde
 * uiteinden, alleen Qweon-kleuren (bosgroen, lime, zacht, lijn). Puur decoratief: de tekst van de
 * lege staat draagt de betekenis, dus verborgen voor hulptechnologie.
 */
export function EmptyIllustrationSvg({
  className,
  children,
}: EmptyIllustrationProps & { children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 96 96"
      aria-hidden="true"
      focusable="false"
      fill="none"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={cn('size-24 shrink-0', className)}
    >
      {children}
    </svg>
  );
}
