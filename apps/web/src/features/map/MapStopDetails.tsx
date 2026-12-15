import { X } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import type { PlannedStop } from '@/features/planning/api';
export function MapStopDetails({
  stops,
  label,
  depot,
  photo,
  onClose,
}: {
  stops: PlannedStop[];
  label: string;
  depot: boolean;
  photo?: string;
  onClose: () => void;
}) {
  const first = stops[0];
  if (!first) return null;
  return (
    <section
      role="region"
      aria-label="Producten op deze stop"
      className="absolute top-16 right-4 z-10 flex max-h-[calc(100%-6rem)] w-80 max-w-[calc(100%-2rem)] flex-col overflow-hidden rounded-xl border border-gray-200 bg-white shadow-lg"
    >
      <header className="flex shrink-0 items-start gap-3 border-b border-gray-100 p-4">
        {photo && (
          <img src={photo} alt="Fictieve loods" className="size-12 rounded-lg object-cover" />
        )}
        <div className="min-w-0 flex-1">
          <p className="text-xs text-gray-500">
            {depot ? 'Vertrek en terugkomst' : `Stop ${label}`}
          </p>
          <h3 className="mt-1 text-base font-semibold text-gray-900">
            {first.name || (depot ? 'Depot' : first.address)}
          </h3>
          {first.name && <p className="mt-1 text-sm text-gray-600">{first.address}</p>}
        </div>
        <Button
          variant="ghost"
          size="icon"
          className="size-8 shrink-0"
          aria-label="Productdetails sluiten"
          onClick={onClose}
        >
          <X className="size-4" aria-hidden="true" />
        </Button>
      </header>
      <ul className="divide-y divide-gray-100 overflow-y-auto px-4">
        {stops.map((stop) => (
          <li key={stop.orderStopId} className="py-4">
            <div className="flex items-center justify-between gap-3">
              <Badge variant={stop.kind === 'pickup' ? 'positive' : 'delivery'}>
                {stop.kind === 'pickup'
                  ? depot
                    ? 'Laden'
                    : 'Ophalen'
                  : depot
                    ? 'Lossen'
                    : 'Afleveren'}
              </Badge>
              <span className="text-sm font-semibold tabular-nums">
                {stop.packages === null ? 'Aantal onbekend' : `${stop.packages} stuks`}
              </span>
            </div>
            <p className="mt-2 text-sm font-medium text-gray-900">
              {stop.goods || 'Inhoud onbekend'}
            </p>
            {stop.reference && <p className="mt-1 text-xs text-gray-500">{stop.reference}</p>}
          </li>
        ))}
      </ul>
    </section>
  );
}
