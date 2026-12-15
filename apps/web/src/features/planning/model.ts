import type { PlannedRoute, PlannedStop, Proposal } from '@/features/planning/api';
import { groupAdjacentVisits, sameLocation } from './visits';
import { vanHex } from '@/lib/vanColors';

const KM = new Intl.NumberFormat('nl-NL', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const TIME = new Intl.DateTimeFormat('nl-NL', { hour: '2-digit', minute: '2-digit' });

/** Meters als kilometers met één decimaal, bijvoorbeeld "142,6 km". */
export function formatKm(meters: number): string {
  return `${KM.format(meters / 1000)} km`;
}

/** Seconden als rijtijd in dienstregelingstijl: "4 u 08", of "35 min" onder het uur. */
export function formatDuration(seconds: number): string {
  const minutes = Math.max(0, Math.round(seconds / 60));
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest} min`;
  return `${hours} u ${String(rest).padStart(2, '0')}`;
}

/** Tijdstip als "HH:MM" in lokale tijd. */
export function formatClock(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '' : TIME.format(date);
}

/** Zet het element op `from` naar `to` (verschuiven, niet wisselen). Geeft een nieuwe lijst terug. */
export function moveItem<T>(items: readonly T[], from: number, to: number): T[] {
  const next = [...items];
  if (from < 0 || from >= next.length || to < 0 || to >= next.length || from === to) return next;
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item as T);
  return next;
}

export function stopCount(proposal: Proposal): number {
  return proposal.routes.reduce((sum, route) => sum + route.stops.length, 0);
}

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

/** "3 busjes, 38 stops" voor alleen de routes met stops. */
export function summarize(proposal: Proposal): string {
  const used = proposal.routes.filter((route) => route.stops.length > 0).length;
  const orders = new Set(
    proposal.routes.flatMap((route) => route.stops.map((stop) => stop.orderId)),
  ).size;
  return `${plural(used, 'busje', 'busjes')} · ${plural(orders, 'opdracht', 'opdrachten')}`;
}

export function stopsLabel(count: number): string {
  return plural(count, 'stop', 'stops');
}

/** Een route met stops maar zonder chauffeur blokkeert de vrijgave. */
export function routesWithoutDriver(proposal: Proposal): PlannedRoute[] {
  return proposal.routes.filter((route) => route.stops.length > 0 && !route.driverId);
}

export interface RouteLineProperties {
  vehicleId: string;
  color: string;
  selected: boolean;
}

export interface StopPointProperties {
  vehicleId: string;
  number: number;
  kind: 'pickup' | 'delivery' | 'mixed' | 'depot';
  label: string;
}

/** Kleine GeoJSON-vormen; genoeg voor een MapLibre-bron zonder extra typepakket. */
export interface Feature<G, P> {
  type: 'Feature';
  properties: P;
  geometry: G;
}
export interface FeatureCollection<G, P> {
  type: 'FeatureCollection';
  features: Array<Feature<G, P>>;
}
export interface LineGeometry {
  type: 'LineString';
  coordinates: Array<[number, number]>;
}
export interface PointGeometry {
  type: 'Point';
  coordinates: [number, number];
}

export interface MapFeatures {
  lines: FeatureCollection<LineGeometry, RouteLineProperties>;
  stops: FeatureCollection<PointGeometry, StopPointProperties>;
  details?: Record<string, PlannedStop[]>;
}

/**
 * Kaartlagen uit het voorstel: één lijn per route met geometrie (de gekozen route als laatste,
 * zodat hij bovenop ligt) en genummerde punten voor de stops van de gekozen route.
 */
export function buildMapFeatures(
  routes: readonly PlannedRoute[],
  selectedVehicleId: string | null,
  grouped = false,
  depots?: ReadonlyMap<string, { lat: number; lng: number }>,
): MapFeatures {
  const lines: MapFeatures['lines']['features'] = [];
  routes.forEach((route) => {
    if (selectedVehicleId && route.vehicleId !== selectedVehicleId) return;
    if (!route.geometry || route.geometry.coordinates.length < 2) return;
    lines.push({
      type: 'Feature',
      properties: {
        vehicleId: route.vehicleId,
        // Vaste kleur van het busje: dezelfde als zijn avatar in iedere lijst.
        color: vanHex(route.vehicleColor),
        selected: route.vehicleId === selectedVehicleId,
      },
      geometry: {
        type: 'LineString',
        coordinates: route.geometry.coordinates.map(([lng, lat]) => [lng ?? 0, lat ?? 0]),
      },
    });
  });
  lines.sort((a, b) => Number(a.properties.selected) - Number(b.properties.selected));

  const selected = routes.find((route) => route.vehicleId === selectedVehicleId);
  const stops: MapFeatures['stops']['features'] = [];
  const details: Record<string, PlannedStop[]> = {};
  const groups = selected
    ? grouped
      ? groupAdjacentVisits(selected.stops)
      : selected.stops.map((stop) => ({ stops: [stop], coordinates: stop.coordinates }))
    : [];
  groups.forEach((visit, index) => {
    if (!visit.coordinates || !selected) return;
    const depot = depots?.get(selected.vehicleId);
    const kind: StopPointProperties['kind'] = sameLocation(visit.coordinates, depot ?? null)
      ? 'depot'
      : new Set(visit.stops.map((s) => s.kind)).size > 1
        ? 'mixed'
        : visit.stops[0]!.kind;
    const same = stops.find(
      (point) =>
        point.geometry.coordinates[0] === visit.coordinates!.lng &&
        point.geometry.coordinates[1] === visit.coordinates!.lat,
    );
    if (same) {
      details[`${selected.vehicleId}:${same.properties.number}`]!.push(...visit.stops);
      if (kind !== 'depot') same.properties.label += ` · ${index + 1}`;
      if (same.properties.kind !== kind && kind !== 'depot') same.properties.kind = 'mixed';
      return;
    }
    details[`${selected.vehicleId}:${index + 1}`] = [...visit.stops];
    stops.push({
      type: 'Feature',
      properties: {
        vehicleId: selected.vehicleId,
        number: index + 1,
        kind,
        label: kind === 'depot' ? 'D' : String(index + 1),
      },
      geometry: { type: 'Point', coordinates: [visit.coordinates.lng, visit.coordinates.lat] },
    });
  });

  return {
    lines: { type: 'FeatureCollection', features: lines },
    stops: { type: 'FeatureCollection', features: stops },
    details,
  };
}

/** [[west, zuid], [oost, noord]] van de lijn en stops van één route, of null zonder plek. */
export function routeBounds(
  route: PlannedRoute | undefined,
): [[number, number], [number, number]] | null {
  if (!route) return null;
  const points: Array<[number, number]> = [];
  for (const [lng, lat] of route.geometry?.coordinates ?? []) {
    if (lng !== undefined && lat !== undefined) points.push([lng, lat]);
  }
  for (const stop of route.stops) {
    if (stop.coordinates) points.push([stop.coordinates.lng, stop.coordinates.lat]);
  }
  if (points.length === 0) return null;
  let west = Infinity;
  let south = Infinity;
  let east = -Infinity;
  let north = -Infinity;
  for (const [lng, lat] of points) {
    west = Math.min(west, lng);
    east = Math.max(east, lng);
    south = Math.min(south, lat);
    north = Math.max(north, lat);
  }
  return [
    [west, south],
    [east, north],
  ];
}
