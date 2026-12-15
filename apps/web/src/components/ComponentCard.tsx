import type { ReactNode } from 'react';

import { cn } from '@/lib/utils';

/**
 * Kaart naar TailAdmin/free-nextjs-admin-dashboard, common/ComponentCard.tsx (MIT): rounded-2xl,
 * rand gray-200, wit; kop px-6 py-5 met titel text-base medium gray-800 en een regel uitleg
 * theme-sm gray-500; inhoud gescheiden door border-t gray-100. `toolbar` staat rechts in de kop
 * (filters, zoeken); `flush` laat de inhoud tot de rand lopen (tabellen).
 */
export function ComponentCard({
  title,
  description,
  toolbar,
  flush = false,
  className,
  children,
}: {
  title?: string;
  description?: ReactNode;
  toolbar?: ReactNode;
  flush?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const hasHead = Boolean(title || description || toolbar);
  return (
    <section className={cn('rounded-2xl border border-gray-200 bg-white', className)}>
      {hasHead ? (
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 sm:px-6 sm:py-5">
          {title || description ? (
            <div className="min-w-0">
              {title ? <h2 className="text-base font-medium text-gray-800">{title}</h2> : null}
              {description ? (
                <p className="mt-1 text-theme-sm text-gray-500">{description}</p>
              ) : null}
            </div>
          ) : null}
          {toolbar ? (
            <div className="flex min-w-0 flex-wrap items-center gap-3">{toolbar}</div>
          ) : null}
        </div>
      ) : null}
      <div className={cn(hasHead && 'border-t border-gray-100', !flush && 'p-4 sm:p-6')}>
        {children}
      </div>
    </section>
  );
}
