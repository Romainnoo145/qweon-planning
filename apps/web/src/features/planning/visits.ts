import type { PlannedStop, TripProgress } from './api';
export interface VisitGroup {
  key: string;
  stops: PlannedStop[];
  coordinates: PlannedStop['coordinates'];
}
export function sameLocation(
  a: PlannedStop['coordinates'],
  b: PlannedStop['coordinates'],
): boolean {
  return (
    !!a && !!b && a.lat.toFixed(6) === b.lat.toFixed(6) && a.lng.toFixed(6) === b.lng.toFixed(6)
  );
}
export function groupAdjacentVisits(stops: PlannedStop[]): VisitGroup[] {
  const groups: VisitGroup[] = [];
  for (const stop of stops) {
    const last = groups.at(-1);
    if (last && sameLocation(last.coordinates, stop.coordinates)) last.stops.push(stop);
    else groups.push({ key: stop.orderStopId, stops: [stop], coordinates: stop.coordinates });
  }
  return groups;
}
export function moveVisit(stops: PlannedStop[], from: number, to: number): string[] {
  const groups = groupAdjacentVisits(stops);
  if (from >= 0 && from < groups.length && to >= 0 && to < groups.length && from !== to) {
    const [group] = groups.splice(from, 1);
    groups.splice(to, 0, group!);
  }
  return groups.flatMap((group) => group.stops.map((s) => s.orderStopId));
}
export function progressForRoute(
  route: { tripId?: string | null; vehicleId: string },
  trips: TripProgress[],
) {
  return route.tripId ? trips.find((trip) => trip.id === route.tripId) : undefined;
}
