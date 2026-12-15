// Afgeleide gegevens van een rit: welke stop nu aan de beurt is, wat er al gedaan is en wat de
// chauffeur mag afmelden. De volgorde wordt afgedwongen: alleen de eerste openstaande stop.
import type { Stop, Trip } from '@/lib/api-schemas';

export interface TripProgress {
  current: Stop | null;
  completed: number;
  total: number;
  finished: boolean;
}

export function tripProgress(trip: Trip): TripProgress {
  const ordered = [...trip.stops].sort((a, b) => a.sequence - b.sequence);
  const current = ordered.find((stop) => stop.status === 'pending') ?? null;
  const completed = ordered.filter((stop) => stop.status === 'completed').length;
  return {
    current,
    completed,
    total: ordered.length,
    finished: ordered.length > 0 && current === null,
  };
}

/** Alleen de eerstvolgende stop mag worden afgemeld (volgorde afgedwongen). */
export function canComplete(trip: Trip, stopId: string): boolean {
  return tripProgress(trip).current?.id === stopId;
}

/** Nummer zoals de chauffeur het ziet: 1 t/m n in rijvolgorde. */
export function stopNumber(trip: Trip, stopId: string): number {
  const ordered = [...trip.stops].sort((a, b) => a.sequence - b.sequence);
  return ordered.findIndex((stop) => stop.id === stopId) + 1;
}

/**
 * Aantal stuks in het busje na deze stop: ophalen telt erbij, afleveren eraf, in rijvolgorde. Null
 * als van een stop tot en met deze het aantal onbekend is: liever niets dan een verkeerd getal.
 */
export function packagesAfter(trip: Trip, stopId: string): number | null {
  const ordered = [...trip.stops].sort((a, b) => a.sequence - b.sequence);
  const end = ordered.findIndex((stop) => stop.id === stopId);
  if (end === -1) return null;
  let count = 0;
  for (const stop of ordered.slice(0, end + 1)) {
    if (stop.packages === null) return null;
    count += stop.kind === 'pickup' ? stop.packages : -stop.packages;
  }
  return count;
}

/** Terugdraaien kan binnen 10 minuten na afmelden, zolang de rit loopt (gelijk aan de API). */
export const UNDO_WINDOW_MS = 10 * 60 * 1000;

export function canUndo(trip: Trip, stop: Stop, queued: boolean, now: number): boolean {
  return (
    stop.status === 'completed' &&
    !queued &&
    trip.status !== 'completed' &&
    stop.completedAt !== null &&
    now - Date.parse(stop.completedAt) < UNDO_WINDOW_MS
  );
}

export function formatKm(meters: number): string {
  return `${(meters / 1000).toLocaleString('nl-NL', { maximumFractionDigits: 1 })} km`;
}

export function formatDuration(seconds: number): string {
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? `${hours} u` : `${hours} u ${String(rest).padStart(2, '0')}`;
}

/** Aantal stuks als tekst: "1 stuk", "4 stuks"; leeg als het onbekend is. */
export function formatPackages(packages: number | null): string {
  if (packages === null) return '';
  return `${packages.toLocaleString('nl-NL')} ${packages === 1 ? 'stuk' : 'stuks'}`;
}

/** Wat er meegaat: "4 stuks Koffiebonen"; alleen wat bekend is. */
export function formatContents(packages: number | null, goods: string | null): string {
  return [formatPackages(packages), goods ?? ''].filter(Boolean).join(' ');
}

/** Lading als tekst: "120 kg, 1,5 m³, 2,4 laadmeter" (alleen wat er is). */
export function formatQuantity(quantity: Record<string, number> | null): string {
  if (!quantity) return '';
  const parts: string[] = [];
  if (quantity.weightKg !== undefined)
    parts.push(`${quantity.weightKg.toLocaleString('nl-NL')} kg`);
  if (quantity.volumeLiters !== undefined) {
    parts.push(`${(quantity.volumeLiters / 1000).toLocaleString('nl-NL')} m³`);
  }
  if (quantity.loadMeterHundredths !== undefined) {
    parts.push(`${(quantity.loadMeterHundredths / 100).toLocaleString('nl-NL')} laadmeter`);
  }
  return parts.join(', ');
}
