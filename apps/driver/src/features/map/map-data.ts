// Kaartgegevens voor de rit, zonder React: de kaartstijl met Nederlandse plaatsnamen en de rit als
// GeoJSON (genummerde stops in de stopkleuren, zelfde regels als de web-app). De routelijn is
// Google Maps-blauw met het gereden deel grijs: de chauffeur ziet alleen zijn eigen rit en kent die
// kleuren al; de busjeskleur blijft op het busje bovenin (besluit gebruiker, 28-09-2026).
import type { Stop, Trip } from '@/lib/api-schemas';

/** Routekleuren zoals Google Maps: nog te rijden blauw, gereden grijs, elk met een donkerdere rand. */
export const ROUTE_COLORS = {
  todo: '#1a73e8',
  todoCasing: '#1557b0',
  done: '#9aa0a6',
  doneCasing: '#80868b',
} as const;

export const MAP_STYLE_URL = 'https://tiles.openfreemap.org/styles/positron';

type StyleLayer = {
  id?: string;
  type?: string;
  layout?: Record<string, unknown>;
  paint?: Record<string, unknown>;
};
type Style = { layers?: StyleLayer[] } & Record<string, unknown>;

/**
 * Google Maps-kleuren op de OpenFreeMap-kaart (Positron is grijs): blauw water, groene parken,
 * gele snelwegen met oranje rand, witte wegen. Per laag-id; onbekende lagen blijven zoals ze zijn.
 */
const GOOGLE_PAINT: Record<string, Record<string, unknown>> = {
  background: { 'background-color': '#f8f9fa' },
  landuse_residential: { 'fill-color': '#f1f3f4' },
  park: { 'fill-color': '#ceead6' },
  landcover_wood: { 'fill-color': '#ceead6' },
  water: { 'fill-color': '#aadaff' },
  waterway: { 'line-color': '#aadaff' },
  building: { 'fill-color': '#e8eaed' },
  highway_minor: { 'line-color': '#ffffff' },
  highway_major_casing: { 'line-color': '#dadce0' },
  highway_major_inner: { 'line-color': '#ffffff' },
  highway_motorway_casing: { 'line-color': '#f9ab00' },
  highway_motorway_inner: { 'line-color': '#fde293' },
  highway_motorway_bridge_casing: { 'line-color': '#f9ab00' },
  highway_motorway_bridge_inner: { 'line-color': '#fde293' },
  water_name_point_label: { 'text-color': '#1967d2' },
  water_name_line_label: { 'text-color': '#1967d2' },
  'highway-name-minor': { 'text-color': '#5f6368' },
  'highway-name-major': { 'text-color': '#5f6368' },
  label_other: { 'text-color': '#5f6368' },
  label_village: { 'text-color': '#3c4043' },
  label_town: { 'text-color': '#3c4043' },
  label_city: { 'text-color': '#202124' },
};

function dutchLabel(layer: StyleLayer): StyleLayer {
  const field = layer.layout?.['text-field'];
  if (layer.type !== 'symbol' || field === undefined || !JSON.stringify(field).includes('name')) {
    return layer;
  }
  return {
    ...layer,
    layout: {
      ...layer.layout,
      'text-field': ['coalesce', ['get', 'name:nl'], ['get', 'name:latin'], ['get', 'name']],
    },
  };
}

/**
 * Plaatsnamen in het Nederlands met de lokale naam als terugval. Alleen lagen die een naam tonen:
 * wegnummerschilden tonen `ref` (A28) en moeten hun nummer houden.
 */
export function withDutchLabels<T extends Style>(style: T): T {
  return { ...style, layers: (style.layers ?? []).map(dutchLabel) };
}

/** Kaartstijl van de app: Google Maps-kleuren en Nederlandse plaatsnamen. */
export function googleStyle<T extends Style>(style: T): T {
  return {
    ...style,
    layers: (style.layers ?? []).map((layer) => {
      const paint = layer.id ? GOOGLE_PAINT[layer.id] : undefined;
      const labelled = dutchLabel(layer);
      return paint ? { ...labelled, paint: { ...labelled.paint, ...paint } } : labelled;
    }),
  };
}

/** Rit op de kaart: de routelijn (gereden deel grijs, rest Google-blauw). */
export function tripFeatures(trip: Trip) {
  const ordered = [...trip.stops].sort((a, b) => a.sequence - b.sequence);
  return { route: routeFeatures(trip, ordered) };
}

/**
 * Stops in tekenvolgorde met hun nummer (1 t/m n in rijvolgorde): afgemeld onderop, de huidige stop
 * bovenop, zodat die nooit achter een andere stop verdwijnt.
 */
export function markerOrder(trip: Trip, currentId: string | null) {
  const rank = (stop: Stop) => (stop.id === currentId ? 2 : stop.status === 'completed' ? 0 : 1);
  return [...trip.stops]
    .sort((a, b) => a.sequence - b.sequence)
    .map((stop, index) => ({ stop, number: index + 1 }))
    .sort((a, b) => rank(a.stop) - rank(b.stop));
}

type RouteProps = { part: 'done' | 'todo'; color: string; casing: string };

/**
 * Punt op de route waar de chauffeur nu ongeveer is: per afgemelde stop (in rijvolgorde) het
 * dichtstbijzijnde routepunt, telkens verder zoekend dan de vorige, zodat een weg die twee keer
 * langs dezelfde plek komt niet terugspringt.
 */
export function drivenIndex(coordinates: Array<[number, number]>, done: Stop[]): number {
  let index = 0;
  for (const stop of done) {
    const scale = Math.cos((stop.coordinates.lat * Math.PI) / 180);
    let best = index;
    let bestDistance = Number.POSITIVE_INFINITY;
    for (let i = index; i < coordinates.length; i += 1) {
      const [lng, lat] = coordinates[i] ?? [0, 0];
      const dx = (lng - stop.coordinates.lng) * scale;
      const dy = lat - stop.coordinates.lat;
      const distance = dx * dx + dy * dy;
      if (distance < bestDistance) {
        best = i;
        bestDistance = distance;
      }
    }
    index = best;
  }
  return index;
}

function routeFeatures(
  trip: Trip,
  ordered: Stop[],
): GeoJSON.FeatureCollection<GeoJSON.LineString, RouteProps> {
  const coordinates = trip.geometry?.coordinates ?? [];
  if (coordinates.length < 2) return { type: 'FeatureCollection', features: [] };
  const done = ordered.filter((stop) => stop.status === 'completed');
  const split = done.length > 0 ? drivenIndex(coordinates, done) : 0;
  const line = (part: RouteProps['part'], points: Array<[number, number]>) => ({
    type: 'Feature' as const,
    geometry: { type: 'LineString' as const, coordinates: points },
    properties: {
      part,
      color: part === 'done' ? ROUTE_COLORS.done : ROUTE_COLORS.todo,
      casing: part === 'done' ? ROUTE_COLORS.doneCasing : ROUTE_COLORS.todoCasing,
    },
  });
  const features = [];
  if (split > 0) features.push(line('done', coordinates.slice(0, split + 1)));
  if (split < coordinates.length - 1) features.push(line('todo', coordinates.slice(split)));
  return { type: 'FeatureCollection', features };
}

/** Kader om alle stops (en de route), als [west, zuid, oost, noord]. */
export function tripBounds(trip: Trip): [number, number, number, number] | null {
  const points: Array<[number, number]> = [
    ...trip.stops.map((stop) => [stop.coordinates.lng, stop.coordinates.lat] as [number, number]),
    ...(trip.geometry?.coordinates ?? []),
  ];
  if (points.length === 0) return null;
  let [west, south] = points[0] ?? [0, 0];
  let [east, north] = [west, south];
  for (const [lng, lat] of points) {
    west = Math.min(west, lng);
    east = Math.max(east, lng);
    south = Math.min(south, lat);
    north = Math.max(north, lat);
  }
  return [west, south, east, north];
}
