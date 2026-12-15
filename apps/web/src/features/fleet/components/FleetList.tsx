// Bron: shadcn-ui/ui, apps/v4/app/(examples)/dashboard/components/data-table.tsx (MIT): tabel met een
// actiemenu per rij (DropdownMenu achter een icoonknop). Aangepast: geen tanstack-table, vaste kolommen,
// op mobiel gestapelde rijen in plaats van een horizontaal scrollende tabel.
import { EllipsisIcon } from 'lucide-react';
import { useRef, type ReactNode } from 'react';

import { EmptyFleet } from '@/components/empty/EmptyFleet';
import { Button } from '@/components/ui/Button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/DropdownMenu';
import { EmptyState } from '@/components/ui/EmptyState';
import { Skeleton } from '@/components/ui/Skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/Table';
import { useMediaQuery } from '@/lib/useMediaQuery';
import { cn } from '@/lib/utils';

export interface RowAction {
  label: string;
  /** Krijgt de menuknop mee, zodat de focus daar terugkomt als het paneel sluit. */
  onSelect: (trigger: HTMLElement | null) => void;
}

export interface Column<T> {
  header: string;
  cell: (row: T) => ReactNode;
  className?: string;
}

interface FleetListProps<T> {
  /** Naam van de tabelregio en de lijst, bijvoorbeeld "Busjes". */
  label: string;
  rows: T[];
  columns: Column<T>[];
  rowKey: (row: T) => string;
  rowName: (row: T) => string;
  inactive: (row: T) => boolean;
  /** Eén rij op mobiel: kernfeiten onder de naam, status rechts. */
  mobileFacts: (row: T) => ReactNode;
  mobileStatus: (row: T) => ReactNode;
  /** Avatar voor de mobiele rij (busje of persoon); op desktop zit hij in de eerste kolom. */
  leading?: (row: T) => ReactNode;
  actions: (row: T) => RowAction[];
}

export function FleetList<T>({
  label,
  rows,
  columns,
  rowKey,
  rowName,
  inactive,
  mobileFacts,
  mobileStatus,
  leading,
  actions,
}: FleetListProps<T>) {
  const desktop = useMediaQuery('(min-width: 768px)');

  if (!desktop) {
    return (
      <ul aria-label={label} className="rounded-2xl border border-gray-200 bg-white">
        {rows.map((row) => (
          <li
            key={rowKey(row)}
            className={cn(
              'flex items-center gap-3 border-b border-gray-100 py-3 ps-4 pe-2 last:border-0',
              inactive(row) && 'text-gray-500',
            )}
          >
            {leading ? leading(row) : null}
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <p className="text-theme-sm font-medium break-words text-gray-800">{rowName(row)}</p>
              <div className="text-theme-xs break-words text-gray-500">{mobileFacts(row)}</div>
              <div>{mobileStatus(row)}</div>
            </div>
            <RowActions name={rowName(row)} actions={actions(row)} />
          </li>
        ))}
      </ul>
    );
  }

  return (
    <div className="min-w-0">
      <Table label={label}>
        <TableHeader>
          <TableRow>
            {columns.map((column) => (
              <TableHead key={column.header} className={column.className}>
                {column.header}
              </TableHead>
            ))}
            <TableHead className="w-12">
              <span className="sr-only">Acties</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => (
            <TableRow key={rowKey(row)} className={cn(inactive(row) && 'text-gray-500')}>
              {columns.map((column) => (
                <TableCell key={column.header} className={column.className}>
                  {column.cell(row)}
                </TableCell>
              ))}
              <TableCell className="w-12 text-right">
                <RowActions name={rowName(row)} actions={actions(row)} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

function RowActions({ name, actions }: { name: string; actions: RowAction[] }) {
  const trigger = useRef<HTMLButtonElement>(null);
  // Opent een actie een paneel, dan hoort de focus daar en niet terug op de menuknop.
  const opened = useRef(false);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          ref={trigger}
          variant="ghost"
          size="icon"
          aria-label={`Acties voor ${name}`}
          className="text-gray-500 hover:text-gray-700 md:size-9"
        >
          <EllipsisIcon aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        onCloseAutoFocus={(event) => {
          if (opened.current) event.preventDefault();
          opened.current = false;
        }}
      >
        {actions.map((action) => (
          <DropdownMenuItem
            key={action.label}
            onSelect={() => {
              opened.current = true;
              action.onSelect(trigger.current);
            }}
          >
            {action.label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Vorm van de lijst tijdens het laden, zonder verspringen. */
export function FleetListSkeleton({ label }: { label: string }) {
  return (
    <div aria-busy="true" className="rounded-2xl border border-gray-200 bg-white px-4 py-2">
      <span className="sr-only">{label} laden</span>
      {[0, 1, 2, 3].map((index) => (
        <div
          key={index}
          className="flex h-16 items-center gap-4 border-b border-qw-divider last:border-0 md:h-12"
        >
          <Skeleton className="h-4 w-32" />
          <Skeleton className="hidden h-4 w-24 md:block" />
          <Skeleton className="h-4 flex-1" />
          <Skeleton className="h-4 w-14" />
        </div>
      ))}
    </div>
  );
}

export function FleetListError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div
      role="alert"
      className="flex flex-col items-start gap-3 rounded-qw-card bg-qw-danger-soft px-4 py-4 md:flex-row md:items-center"
    >
      <p className="flex-1 text-qw-body font-medium text-qw-danger">{message}</p>
      <Button variant="secondary" onClick={onRetry}>
        Opnieuw proberen
      </Button>
    </div>
  );
}

export function FleetListEmpty({ title, description }: { title: string; description: ReactNode }) {
  return (
    <div className="rounded-2xl border border-gray-200 bg-white">
      <EmptyState illustration={EmptyFleet} title={title} description={description} />
    </div>
  );
}
