// Bron: shadcn-ui/ui, apps/v4/registry/new-york-v4/ui/textarea.tsx (MIT). Aangepast: zelfde rand,
// focus en tekstmaat als Input.
import type { ComponentProps } from 'react';

import { FIELD_BASE } from '@/components/ui/fieldStyles';
import { cn } from '@/lib/utils';

function Textarea({ className, ...props }: ComponentProps<'textarea'>) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        FIELD_BASE,
        'flex min-h-24 px-4 py-2.5 aria-invalid:border-qw-danger aria-invalid:focus:border-qw-danger aria-invalid:focus:ring-qw-danger/15',
        className,
      )}
      {...props}
    />
  );
}

export { Textarea };
