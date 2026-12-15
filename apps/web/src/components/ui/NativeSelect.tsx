import { ChevronDownIcon } from 'lucide-react';
import type { ComponentProps } from 'react';
import { FIELD_BASE, FIELD_SINGLE } from './fieldStyles';
import { cn } from '@/lib/utils';

/** Native select with the same text inset, height and border as Input. */
export function NativeSelect({ className, ...props }: ComponentProps<'select'>) {
  return (
    <span className="relative block w-full min-w-0">
      <select
        className={cn(
          FIELD_BASE,
          FIELD_SINGLE,
          'appearance-none pr-10 text-left font-normal',
          className,
        )}
        {...props}
      />
      <ChevronDownIcon
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 right-3 size-5 -translate-y-1/2 text-gray-500"
      />
    </span>
  );
}
