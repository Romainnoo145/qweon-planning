// Bron: TailAdmin/free-nextjs-admin-dashboard, src/components/tables/BasicTableOne.tsx (MIT) voor de
// vorm: eigen kader (rounded-xl, gray-200), kolomkoppen px-5 py-3 theme-xs gray-500, rijen gescheiden
// door gray-100, cellen px-5 py-4 theme-sm. Onderdelen uit shadcn-ui/ui table.tsx (MIT). Geen
// tabular-nums op de hele tabel: in Schibsted Grotesk maakt dat ook punten en komma's cijferbreed;
// alleen op kale cijferreeksen (DESIGN.md, Typografie). De scrollcontainer is altijd een benoemde, focusbare
// regio (`label` verplicht), zodat een brede tabel op mobiel ook met het toetsenbord te scrollen is
// (WCAG 2.1.1).
import type { ComponentProps } from 'react';

import { cn } from '@/lib/utils';

function Table({
  className,
  label,
  framed = true,
  ...props
}: ComponentProps<'table'> & {
  label: string;
  /** Eigen kader zoals TailAdmin; uit als de tabel al de hele kaart vult. */
  framed?: boolean;
}) {
  return (
    <div
      data-slot="table-container"
      role="region"
      aria-label={label}
      tabIndex={0}
      className={cn(
        'relative w-full overflow-x-auto focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-qw-forest',
        framed ? 'rounded-xl border border-gray-200 bg-white' : 'border-t border-gray-100',
      )}
    >
      <table
        data-slot="table"
        className={cn('min-w-full caption-bottom text-theme-sm text-gray-700', className)}
        {...props}
      />
    </div>
  );
}

function TableHeader({ className, ...props }: ComponentProps<'thead'>) {
  return (
    <thead
      data-slot="table-header"
      className={cn(
        '[&_tr]:border-b [&_tr]:border-gray-100 [&_tr]:hover:bg-transparent',
        className,
      )}
      {...props}
    />
  );
}

function TableBody({ className, ...props }: ComponentProps<'tbody'>) {
  return (
    <tbody
      data-slot="table-body"
      className={cn('[&_tr:last-child]:border-0', className)}
      {...props}
    />
  );
}

function TableFooter({ className, ...props }: ComponentProps<'tfoot'>) {
  return (
    <tfoot
      data-slot="table-footer"
      className={cn(
        'border-t border-gray-100 bg-gray-50 font-medium [&>tr]:last:border-b-0',
        className,
      )}
      {...props}
    />
  );
}

function TableRow({ className, ...props }: ComponentProps<'tr'>) {
  return (
    <tr
      data-slot="table-row"
      className={cn(
        'border-b border-gray-100 transition-colors duration-150 ease-qw hover:bg-gray-50 has-aria-expanded:bg-gray-50 data-[state=selected]:bg-brand-50',
        className,
      )}
      {...props}
    />
  );
}

function TableHead({ className, ...props }: ComponentProps<'th'>) {
  return (
    <th
      data-slot="table-head"
      className={cn(
        'px-5 py-3 text-start align-middle text-theme-xs font-medium whitespace-nowrap text-gray-500 [&:has([role=checkbox])]:pr-0',
        className,
      )}
      {...props}
    />
  );
}

function TableCell({ className, ...props }: ComponentProps<'td'>) {
  return (
    <td
      data-slot="table-cell"
      className={cn(
        'px-5 py-4 align-middle whitespace-nowrap [&:has([role=checkbox])]:pr-0',
        className,
      )}
      {...props}
    />
  );
}

function TableCaption({ className, ...props }: ComponentProps<'caption'>) {
  return (
    <caption
      data-slot="table-caption"
      className={cn('mt-3 text-start text-theme-xs text-gray-500', className)}
      {...props}
    />
  );
}

export { Table, TableBody, TableCaption, TableCell, TableFooter, TableHead, TableHeader, TableRow };
