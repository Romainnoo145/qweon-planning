// Bron: shadcn-ui/ui, apps/v4/registry/new-york-v4/ui/badge.tsx (MIT). Vormgeving naar Squarespace Orders
// (Mobbin-referentie): gewone statussen zijn tekst; alleen een status die aandacht vraagt of iets afsluit
// krijgt een zachte ronde pil. Zo springt eruit wat de planner moet doen.
import type { VariantProps } from 'class-variance-authority';
import { Slot } from 'radix-ui';
import type { ComponentProps } from 'react';

import { badgeVariants } from '@/components/ui/badgeVariants';
import { cn } from '@/lib/utils';

function Badge({
  className,
  variant = 'done',
  asChild = false,
  ...props
}: ComponentProps<'span'> & VariantProps<typeof badgeVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot.Root : 'span';

  return (
    <Comp
      data-slot="badge"
      data-variant={variant}
      className={cn(badgeVariants({ variant }), className)}
      {...props}
    />
  );
}

/** Status zonder nadruk: gewone tekst in een tabelcel of rij (bijvoorbeeld Gepland, Geannuleerd). */
function StatusText({ className, ...props }: ComponentProps<'span'>) {
  return (
    <span
      data-slot="status-text"
      className={cn('text-qw-meta whitespace-nowrap text-qw-forest', className)}
      {...props}
    />
  );
}

const STOP_LABEL = { pickup: 'Ophalen', delivery: 'Afleveren' } as const;

/** Stopsoort: ophalen zacht groen, afleveren zacht oranje, gelijk aan de kaartkleuren. */
function StopKindBadge({
  kind,
  ...props
}: Omit<ComponentProps<'span'>, 'children'> & { kind: keyof typeof STOP_LABEL }) {
  return (
    <Badge variant={kind === 'pickup' ? 'positive' : 'delivery'} {...props}>
      {STOP_LABEL[kind]}
    </Badge>
  );
}

export { Badge, StatusText, StopKindBadge };
