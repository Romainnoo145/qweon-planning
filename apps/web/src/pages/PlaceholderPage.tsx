import type { ComponentType } from 'react';

import type { EmptyIllustrationProps } from '@/components/empty/EmptyIllustration';
import { EmptyRoutes } from '@/components/empty/EmptyRoutes';
import { PageHeader } from '@/components/PageHeader';
import { EmptyState } from '@/components/ui/EmptyState';

interface PlaceholderPageProps {
  title: string;
  description: string;
  illustration?: ComponentType<EmptyIllustrationProps>;
}

/** Tijdelijke pagina voor onderdelen die in een volgende taak gebouwd worden. */
export function PlaceholderPage({
  title,
  description,
  illustration = EmptyRoutes,
}: PlaceholderPageProps) {
  return (
    <div className="flex min-h-full flex-col">
      <PageHeader title={title} />
      <EmptyState illustration={illustration} description={description} />
    </div>
  );
}

export function NotFoundPage() {
  return (
    <PlaceholderPage
      title="Pagina niet gevonden"
      description="Deze pagina bestaat niet (meer). Gebruik het menu om verder te gaan."
    />
  );
}
