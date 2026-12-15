// Bron: shadcn-ui/ui, apps/v4/registry/new-york-v4/ui/skeleton.tsx (MIT). Aangepast: Qweon-tokens; decoratief.
import type { ComponentProps } from 'react';

import { cn } from '@/lib/utils';

/**
 * Tijdelijke vorm in de maat van de uiteindelijke inhoud. Zet de laadstatus zelf op de container
 * (aria-busy) of in tekst voor screenreaders; het skelet zelf is verborgen.
 */
function Skeleton({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      data-slot="skeleton"
      aria-hidden="true"
      className={cn('animate-pulse rounded-qw bg-qw-fill motion-reduce:animate-none', className)}
      {...props}
    />
  );
}

export { Skeleton };
