import { ChevronLeft, ChevronRight } from 'lucide-react';
import { VanAvatar } from '@/components/Avatars';
import { Button } from '@/components/ui/Button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/Select';
import type { PlannedRoute } from './api';

export function RoutePicker({
  routes,
  selectedVehicleId,
  onSelect,
}: {
  routes: PlannedRoute[];
  selectedVehicleId: string | null;
  onSelect: (id: string) => void;
}) {
  const sorted = [...routes].sort((a, b) =>
    a.vehicleName.localeCompare(b.vehicleName, 'nl', { numeric: true }),
  );
  const index = sorted.findIndex((route) => route.vehicleId === selectedVehicleId);
  const selected = sorted[index];
  return (
    <div
      className="flex h-11 min-w-0 items-center rounded-lg border border-qw-line bg-white shadow-theme-xs"
      role="group"
      aria-label="Ronde kiezen"
    >
      <Button
        variant="ghost"
        size="icon"
        aria-label="Vorige bus"
        className="h-10 w-7 shrink-0 rounded-r-none"
        disabled={index <= 0}
        onClick={() => onSelect(sorted[index - 1]!.vehicleId)}
      >
        <ChevronLeft aria-hidden="true" className="size-4" />
      </Button>
      <Select value={selectedVehicleId ?? ''} onValueChange={onSelect}>
        <SelectTrigger
          aria-label="Bus kiezen"
          className="h-10 min-w-0 flex-1 gap-1 rounded-none border-0 px-1 shadow-none [&>svg]:size-3"
        >
          <SelectValue>
            <span className="flex min-w-0 items-center gap-1.5">
              {selected && <VanAvatar size="sm" color={selected.vehicleColor} />}
              <span className="truncate font-medium">
                {selected?.vehicleName ?? 'Kies een bus'}
              </span>
            </span>
          </SelectValue>
        </SelectTrigger>
        <SelectContent>
          {sorted.map((route) => (
            <SelectItem key={route.vehicleId} value={route.vehicleId} textValue={route.vehicleName}>
              <span className="flex items-center gap-3">
                <VanAvatar size="sm" color={route.vehicleColor} />
                <span>
                  <span className="block font-medium">{route.vehicleName}</span>
                  <span className="block text-xs text-gray-500">
                    {route.driverName ?? 'Geen chauffeur'} ·{' '}
                    {new Set(route.stops.map((s) => s.orderId)).size} opdrachten
                  </span>
                </span>
              </span>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Button
        variant="ghost"
        size="icon"
        aria-label="Volgende bus"
        className="h-10 w-7 shrink-0 rounded-l-none"
        disabled={index < 0 || index >= sorted.length - 1}
        onClick={() => onSelect(sorted[index + 1]!.vehicleId)}
      >
        <ChevronRight aria-hidden="true" className="size-4" />
      </Button>
    </div>
  );
}
