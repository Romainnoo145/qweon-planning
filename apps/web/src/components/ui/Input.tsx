// Bron: shadcn-ui/ui, apps/v4/registry/new-york-v4/ui/input.tsx (MIT). Aangepast: Qweon-tokens, 44 px hoog,
// 16 px tekst onder `md` (geen iOS-zoom), daarboven de body-trede; focus als 2 px inktrand.
import type { ComponentProps } from 'react';

import { FIELD_BASE, FIELD_SINGLE } from '@/components/ui/fieldStyles';
import { cn } from '@/lib/utils';

function Input({ className, type, ...props }: ComponentProps<'input'>) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        FIELD_BASE,
        FIELD_SINGLE,
        'selection:bg-brand-100 aria-invalid:border-qw-danger aria-invalid:focus:border-qw-danger aria-invalid:focus:ring-qw-danger/15',
        className,
      )}
      {...props}
    />
  );
}

export { Input };
