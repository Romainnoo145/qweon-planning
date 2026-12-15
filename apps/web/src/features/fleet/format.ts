import type { Vehicle } from '@/features/fleet/api';

const number = new Intl.NumberFormat('nl-NL', { maximumFractionDigits: 3 });

/** Gewicht eerst; volume en laadmeters alleen als ze zijn ingesteld (DESIGN.md). */
export function capacityParts(
  vehicle: Pick<Vehicle, 'capacityKg' | 'volumeM3' | 'loadMeters'>,
): string[] {
  const parts = [`${number.format(vehicle.capacityKg)} kg`];
  if (vehicle.volumeM3 !== null) parts.push(`${number.format(vehicle.volumeM3)} m³`);
  if (vehicle.loadMeters !== null) {
    parts.push(`${number.format(vehicle.loadMeters)} laadmeter`);
  }
  return parts;
}

export function formatCapacity(
  vehicle: Pick<Vehicle, 'capacityKg' | 'volumeM3' | 'loadMeters'>,
): string {
  return capacityParts(vehicle).join(', ');
}
