// Kleuren van een stop, zonder React: zoals Google Maps tussenstops tekent. Nog te doen wit met een
// rand in de soort (ophalen groen, afleveren oranje), de huidige stop gevuld rood, afgemeld
// donkergroen met wit vinkje (zoals in de webapp).
import type { Stop } from '@/lib/api-schemas';
import { STOP_COLORS } from '@/lib/van-colors';

export function stopColors(stop: Stop, current: boolean) {
  if (current) {
    return { fill: STOP_COLORS.current, ring: STOP_COLORS.current, ink: STOP_COLORS.currentInk };
  }
  if (stop.status === 'completed') {
    return { fill: STOP_COLORS.done, ring: STOP_COLORS.done, ink: STOP_COLORS.doneInk };
  }
  return {
    fill: STOP_COLORS.pendingFill,
    ring: stop.kind === 'pickup' ? STOP_COLORS.pickup : STOP_COLORS.delivery,
    ink: STOP_COLORS.pendingInk,
  };
}

export function kindLabel(stop: Pick<Stop, 'kind'>): string {
  return stop.kind === 'pickup' ? 'Ophalen' : 'Afleveren';
}
