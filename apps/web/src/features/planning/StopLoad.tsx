import type { PlannedStop } from './api';

export function StopLoad({ stop }: { stop: PlannedStop }) {
  const amount = (value: Record<string, unknown>) =>
    [
      typeof value.weightKg === 'number' ? `${value.weightKg.toLocaleString('nl-NL')} kg` : null,
      typeof value.volumeLiters === 'number'
        ? `${(value.volumeLiters / 1000).toLocaleString('nl-NL')} m³`
        : null,
    ]
      .filter(Boolean)
      .join(' · ');
  return (
    <p className="mt-1 text-xs text-gray-600">
      Na deze stop: {amount(stop.load)} beladen; {amount(stop.remaining)} vrij.
    </p>
  );
}
