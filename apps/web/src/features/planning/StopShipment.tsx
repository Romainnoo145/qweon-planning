import { ArrowRight, Package } from 'lucide-react';
import { useId } from 'react';
import { Link } from 'react-router';

import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/Popover';
import type { Order } from '@/features/orders/api';
import { formatPackages, formatWeight } from '@/features/orders/labels';
import type { PlannedStop } from '@/features/planning/api';
import { useMediaQuery } from '@/lib/useMediaQuery';
import { cn } from '@/lib/utils';

/*
 * Wat er bij een stop mee gaat, als pop-up op het stuks-label. Zoals een pakbon of de
 * zendingregel bij DHL en Amazon (en de fulfilment-kaart in saleor-dashboard; alleen het patroon,
 * geen code): eerst wat het is en hoeveel, dan van en naar, dan de instructie. Wijzigen gaat via
 * Opdrachten; de link zet de lijst daar op deze opdracht.
 */

interface StopContentsProps {
  stop: PlannedStop;
  number: number;
  /** Alle stops van dit busje, om ophalen en afleveren van dezelfde opdracht te vinden. */
  stops: PlannedStop[];
  order: Order | undefined;
  date: string;
  /** Afgemeld: label gedempt, net als het adres. */
  done: boolean;
}

/** \"3 stuks koffiebonen\" of \"3 stuks, inhoud onbekend\": zo leest een schermlezer het label. */
function spoken(packages: string, goods: string | null): string {
  const count = packages || 'stuks onbekend';
  return goods ? `${count} ${goods.toLocaleLowerCase('nl-NL')}` : `${count}, inhoud onbekend`;
}

export function StopContents({ stop, number, stops, order, date, done }: StopContentsProps) {
  const titleId = useId();
  // Op desktop naast de lijst, zodat de lijst leesbaar blijft; op een smal scherm eronder, over de
  // volle breedte, anders valt hij buiten beeld.
  const wide = useMediaQuery('(min-width: 768px)');
  const goods = stop.goods ?? order?.goods ?? null;
  const packageCount = stop.packages ?? order?.packages ?? null;
  const packages = formatPackages(packageCount);
  const weight = formatWeight(order?.weightKg);
  const reference = stop.reference ?? order?.reference ?? order?.externalId ?? null;
  const find = (kind: PlannedStop['kind']) => {
    const index = stops.findIndex((item) => item.orderId === stop.orderId && item.kind === kind);
    return index === -1 ? null : { stop: stops[index]!, number: index + 1 };
  };
  const places = [
    ['pickup', find('pickup'), order?.pickup.address],
    ['delivery', find('delivery'), order?.delivery.address],
  ] as const;
  const link = `/opdrachten?${new URLSearchParams({ datum: date, zoek: reference ?? '' }).toString()}`;

  return (
    <Popover>
      <PopoverTrigger
        aria-label={`Stop ${number}: ${spoken(packages, goods)}`}
        className={cn(
          'flex h-8 shrink-0 items-center gap-1 rounded-full border border-gray-200 bg-white px-2.5 text-qw-body font-medium transition-[background-color,border-color] duration-150 ease-qw hover:border-gray-300 hover:bg-gray-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-qw-forest data-[state=open]:border-brand-950',
          done ? 'text-qw-secondary' : 'text-qw-forest',
        )}
      >
        <Package aria-hidden="true" className="size-4 text-qw-secondary" />
        <span className="tabular-nums">
          {packageCount === null ? '?' : packageCount.toLocaleString('nl-NL')}
        </span>
      </PopoverTrigger>
      <PopoverContent
        side={wide ? 'right' : 'bottom'}
        align={wide ? 'start' : 'end'}
        aria-labelledby={titleId}
        className="flex max-h-(--radix-popover-content-available-height) w-80 flex-col gap-3 overflow-y-auto p-0 text-qw-body"
      >
        <div className="flex flex-col gap-1 border-b border-gray-100 px-4 pt-4 pb-3">
          <h3 id={titleId} className="text-base font-semibold break-words text-gray-800">
            {goods ?? 'Inhoud onbekend'}
          </h3>
          <p className="text-qw-meta text-qw-secondary">
            {[packages || 'Aantal stuks onbekend', weight].filter(Boolean).join(', ')}
            {reference ? (
              <>
                <span aria-hidden="true"> · </span>
                <span className="sr-only">, opdracht </span>
                {reference}
              </>
            ) : null}
          </p>
        </div>

        {/* Van en naar in dezelfde kleuren als de stops in de lijst en op de kaart: limoen is
            ophalen, oranje afleveren; het stopnummer staat in de cirkel. */}
        <ol aria-label="Ophalen en afleveren" className="flex flex-col px-4">
          {places.map(([term, place, fallback], index) => (
            <li key={term} className="relative flex gap-3 pb-3 last:pb-0">
              {index === 0 ? (
                <span
                  aria-hidden="true"
                  className="absolute top-7 bottom-0 left-3.5 w-0.5 -translate-x-1/2 bg-qw-timeline"
                />
              ) : null}
              <span
                aria-hidden="true"
                className={cn(
                  'relative z-[1] flex size-7 shrink-0 items-center justify-center rounded-full text-qw-meta font-bold tabular-nums',
                  index === 0 ? 'bg-qw-lime text-qw-forest' : 'bg-qw-delivery text-qw-delivery-ink',
                )}
              >
                {place?.number ?? ''}
              </span>
              <div className="flex min-w-0 flex-col">
                <span
                  className={cn(
                    'text-qw-meta font-semibold',
                    index === 0 ? 'text-qw-forest' : 'text-qw-delivery-fg',
                  )}
                >
                  {index === 0 ? 'Ophalen' : 'Afleveren'}
                  {place ? <span className="sr-only">, stop {place.number}</span> : null}
                </span>
                <span className="break-words text-qw-forest">
                  {place?.stop.address ?? fallback ?? 'Onbekend'}
                </span>
                {place?.stop.name ? (
                  <span className="text-qw-meta text-qw-secondary">{place.stop.name}</span>
                ) : null}
              </div>
            </li>
          ))}
        </ol>

        {order?.note ? (
          <div className="mx-4 flex flex-col gap-0.5 rounded-lg bg-gray-50 px-3 py-2">
            <p className="text-qw-meta text-qw-secondary">Instructie</p>
            <p className="break-words whitespace-pre-line text-qw-forest">{order.note}</p>
          </div>
        ) : null}

        <div className="border-t border-gray-100 px-4 py-3">
          <Link
            to={link}
            className="inline-flex w-fit items-center gap-1 rounded-sm text-qw-meta font-medium text-qw-forest underline underline-offset-4 hover:no-underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-qw-forest"
          >
            Bekijk bij Opdrachten
            <ArrowRight aria-hidden="true" className="size-3.5" />
          </Link>
        </div>
      </PopoverContent>
    </Popover>
  );
}
