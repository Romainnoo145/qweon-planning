// Bron: shadcn-ui/ui, apps/v4/registry/new-york-v4/ui/empty.tsx (MIT). Aangepast: Qweon-typografie; de media is
// altijd een eigen Qweon-tekening uit components/empty (geen generiek icoon in een cirkel), plus `EmptyState`
// als kant-en-klare samenstelling.
import type { ComponentProps, ComponentType, ReactNode } from 'react';

import type { EmptyIllustrationProps } from '@/components/empty/EmptyIllustration';
import { cn } from '@/lib/utils';

function Empty({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      data-slot="empty"
      className={cn(
        'flex min-w-0 flex-1 flex-col items-center justify-center gap-4 p-6 text-center text-balance md:p-10',
        className,
      )}
      {...props}
    />
  );
}

function EmptyHeader({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      data-slot="empty-header"
      className={cn('flex max-w-[44ch] flex-col items-center gap-1.5 text-center', className)}
      {...props}
    />
  );
}

function EmptyMedia({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      data-slot="empty-media"
      className={cn('mb-1 flex shrink-0 items-center justify-center', className)}
      {...props}
    />
  );
}

function EmptyTitle({
  className,
  as: Comp = 'h2',
  ...props
}: ComponentProps<'h2'> & { as?: 'h2' | 'h3' | 'p' }) {
  return <Comp data-slot="empty-title" className={cn('text-qw-heading', className)} {...props} />;
}

function EmptyDescription({ className, ...props }: ComponentProps<'p'>) {
  return (
    <p
      data-slot="empty-description"
      className={cn(
        'text-qw-body text-qw-secondary [&>a]:underline [&>a]:underline-offset-4 [&>a:hover]:text-qw-forest',
        className,
      )}
      {...props}
    />
  );
}

function EmptyContent({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      data-slot="empty-content"
      className={cn(
        'flex w-full max-w-sm min-w-0 flex-col items-center gap-3 text-qw-body text-balance',
        className,
      )}
      {...props}
    />
  );
}

interface EmptyStateProps {
  /** Een van de Qweon-tekeningen uit `@/components/empty`. */
  illustration: ComponentType<EmptyIllustrationProps>;
  title?: ReactNode;
  titleAs?: 'h2' | 'h3' | 'p';
  description: ReactNode;
  /** Wat de gebruiker nu kan doen om de lege staat te vullen. */
  action?: ReactNode;
  className?: string;
}

/** Lege staat: tekening, korte titel, uitleg hoe je hem vult en eventueel één actie. */
function EmptyState({
  illustration: Illustration,
  title,
  titleAs,
  description,
  action,
  className,
}: EmptyStateProps) {
  return (
    <Empty className={className}>
      <EmptyHeader>
        <EmptyMedia>
          <Illustration />
        </EmptyMedia>
        {title ? <EmptyTitle as={titleAs}>{title}</EmptyTitle> : null}
        <EmptyDescription>{description}</EmptyDescription>
      </EmptyHeader>
      {action ? <EmptyContent>{action}</EmptyContent> : null}
    </Empty>
  );
}

export { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyState, EmptyTitle };
