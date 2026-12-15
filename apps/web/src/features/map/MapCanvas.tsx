import 'maplibre-gl/dist/maplibre-gl.css';

import { useEffect, useRef, useState } from 'react';

import { Warehouse } from 'lucide-react';
import { useDemo } from '@/features/demo/context';
import { MapStopDetails } from './MapStopDetails';
import type { MapFeatures } from '@/features/planning/model';
// MapLibre 6 zoekt zijn worker naast het eigen bestand; Vite verplaatst dat. Daarom bundelen
// we de worker apart en geven de URL expliciet door.
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';

/** OpenFreeMap Positron: rustige, lichte basiskaart zonder sleutel (DESIGN.md). */
const STYLE_URL = 'https://tiles.openfreemap.org/styles/positron';
/** Nederland, zodat de eerste weergave altijd het hele werkgebied toont. */
const NETHERLANDS_BOUNDS: [[number, number], [number, number]] = [
  [3.3, 50.72],
  [7.23, 53.56],
];

export interface LatLng {
  lat: number;
  lng: number;
}

interface MapCanvasProps {
  /** Ruimte (px) die zwevende panelen bedekken, zodat de kaart haar midden daarop afstemt. */
  padding?: { left?: number; bottom?: number };
  /** Optioneel: begin hier (ingezoomd) in plaats van heel Nederland. */
  center?: LatLng;
  /** Optioneel: een versleepbare speld op deze plek. */
  marker?: LatLng | null;
  /** Optioneel: aanwijzen. Een klik of het loslaten van de speld geeft de plek door. */
  onPick?: (coordinates: LatLng) => void;
  /**
   * Optioneel: routelijnen (gekozen route dik en bovenop, de rest half doorzichtig) en de
   * genummerde stops van de gekozen route. Wijzigingen verversen alleen de bronnen.
   */
  routes?: MapFeatures | null;
  /** Optioneel: een klik op een routelijn of stop kiest dat busje. */
  onSelectVehicle?: (vehicleId: string) => void;
  /** Optioneel: zoom naar dit gebied ([[west, zuid], [oost, noord]]) zodra `key` wijzigt. */
  fitTo?: { key: string; bounds: [[number, number], [number, number]] } | null;
}

const ROUTE_SOURCE = 'qw-routes';
const STOP_SOURCE = 'qw-stops';
const OTHER_LINES = 'qw-routes-other';
const SELECTED_CASING = 'qw-routes-selected-casing';
const SELECTED_LINE = 'qw-routes-selected';
const STOP_CIRCLES = 'qw-stops-circle';
const STOP_LABELS = 'qw-stops-label';
const STOP_CLUSTERS = 'qw-stops-clusters';
const CLICKABLE = [OTHER_LINES, SELECTED_LINE, STOP_CIRCLES, STOP_LABELS];
const EMPTY = { type: 'FeatureCollection', features: [] } as const;

/** Bronnen en lagen voor routes en stops; eenmalig per kaart, daarna alleen setData. */
function addRouteLayers(
  map: import('maplibre-gl').Map,
  onSelect: (vehicleId: string) => void,
  onStop: (key: string) => void,
) {
  if (map.getSource(ROUTE_SOURCE)) return;
  map.addSource(ROUTE_SOURCE, { type: 'geojson', data: EMPTY });
  map.addSource(STOP_SOURCE, {
    type: 'geojson',
    data: EMPTY,
    cluster: true,
    clusterRadius: 38,
    clusterMaxZoom: 18,
  });
  const round = { 'line-join': 'round', 'line-cap': 'round' } as const;
  map.addLayer({
    id: OTHER_LINES,
    type: 'line',
    source: ROUTE_SOURCE,
    filter: ['!', ['get', 'selected']],
    layout: round,
    paint: { 'line-color': ['get', 'color'], 'line-width': 4, 'line-opacity': 0.5 },
  });
  map.addLayer({
    id: SELECTED_CASING,
    type: 'line',
    source: ROUTE_SOURCE,
    filter: ['get', 'selected'],
    layout: round,
    paint: { 'line-color': '#fdfdfb', 'line-width': 10 },
  });
  map.addLayer({
    id: SELECTED_LINE,
    type: 'line',
    source: ROUTE_SOURCE,
    filter: ['get', 'selected'],
    layout: round,
    paint: { 'line-color': ['get', 'color'], 'line-width': 6 },
  });
  for (const [kind, color] of Object.entries({
    pickup: '#e9f6cb',
    delivery: '#ffead6',
    mixed: '#eae3f5',
    depot: '#233e2a',
  })) {
    const canvas = document.createElement('canvas');
    canvas.width = 56;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');
    if (!ctx) continue;
    ctx.fillStyle = color;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(8, 3, 40, 43, 10);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(19, 43);
    ctx.lineTo(28, 59);
    ctx.lineTo(37, 43);
    ctx.closePath();
    ctx.fill();
    if (kind === 'depot') {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(15, 20);
      ctx.lineTo(28, 12);
      ctx.lineTo(41, 20);
      ctx.lineTo(41, 36);
      ctx.lineTo(15, 36);
      ctx.closePath();
      ctx.stroke();
      ctx.strokeRect(21, 23, 14, 13);
      for (const y of [27, 31]) {
        ctx.beginPath();
        ctx.moveTo(21, y);
        ctx.lineTo(35, y);
        ctx.stroke();
      }
    }
    map.addImage(`qw-pin-${kind}`, ctx.getImageData(0, 0, 56, 64), { pixelRatio: 1.5 });
  }
  map.addLayer({
    id: STOP_CIRCLES,
    type: 'symbol',
    source: STOP_SOURCE,
    filter: ['!', ['has', 'point_count']],
    layout: {
      'icon-image': ['concat', 'qw-pin-', ['get', 'kind']],
      'icon-anchor': 'bottom',
      'icon-allow-overlap': true,
      'icon-ignore-placement': true,
    },
  });
  map.addLayer({
    id: STOP_LABELS,
    type: 'symbol',
    source: STOP_SOURCE,
    filter: ['!', ['has', 'point_count']],
    layout: {
      'text-field': ['case', ['==', ['get', 'kind'], 'depot'], '', ['get', 'label']],
      'text-offset': [0, -2.05],
      'text-font': ['Noto Sans Bold'],
      'text-size': 12,
      'text-allow-overlap': true,
      'text-ignore-placement': true,
    },
    paint: {
      'text-color': ['case', ['==', ['get', 'kind'], 'depot'], '#ffffff', '#233e2a'],
    },
  });
  map.addLayer({
    id: STOP_CLUSTERS,
    type: 'circle',
    source: STOP_SOURCE,
    filter: ['has', 'point_count'],
    paint: {
      'circle-radius': 25,
      'circle-color': '#ffffff',
      'circle-stroke-color': '#233e2a',
      'circle-stroke-width': 2,
    },
  });
  map.addLayer({
    id: `${STOP_CLUSTERS}-label`,
    type: 'symbol',
    source: STOP_SOURCE,
    filter: ['has', 'point_count'],
    layout: {
      'text-field': ['concat', ['to-string', ['get', 'point_count']], '\nstops'],
      'text-font': ['Noto Sans Bold'],
      'text-size': 11,
      'text-allow-overlap': true,
    },
    paint: { 'text-color': '#233e2a' },
  });
  map.on('click', STOP_CLUSTERS, async (event) => {
    const feature = event.features?.[0];
    if (!feature || feature.geometry.type !== 'Point') return;
    const source = map.getSource<import('maplibre-gl').GeoJSONSource>(STOP_SOURCE);
    if (!source) return;
    try {
      const zoom = await source.getClusterExpansionZoom(Number(feature.properties.cluster_id));
      map.easeTo({ center: feature.geometry.coordinates as [number, number], zoom: zoom + 0.5 });
    } catch {
      /* A changed route may have removed this cluster while it was being expanded. */
    }
  });
  map.on('mouseenter', STOP_CLUSTERS, () => {
    map.getCanvas().style.cursor = 'pointer';
  });
  map.on('mouseleave', STOP_CLUSTERS, () => {
    map.getCanvas().style.cursor = '';
  });
  for (const layer of CLICKABLE) {
    map.on('click', layer, (event) => {
      const vehicleId = event.features?.[0]?.properties?.vehicleId;
      if (typeof vehicleId === 'string') {
        onSelect(vehicleId);
        if (layer === STOP_CIRCLES || layer === STOP_LABELS)
          onStop(`${vehicleId}:${event.features?.[0]?.properties?.number}`);
      }
    });
    map.on('mouseenter', layer, () => {
      map.getCanvas().style.cursor = 'pointer';
    });
    map.on('mouseleave', layer, () => {
      map.getCanvas().style.cursor = '';
    });
  }
}

/**
 * Plaatsnamen in het Nederlands, met de lokale naam als terugval. Alleen lagen die een naam tonen:
 * wegnummerschilden tonen `ref` (A28, N237) en bleven anders als leeg wit vakje achter.
 */
function applyDutchLabels(map: import('maplibre-gl').Map) {
  const style = map.getStyle();
  for (const layer of style.layers ?? []) {
    if (layer.type !== 'symbol') continue;
    const field: unknown = map.getLayoutProperty(layer.id, 'text-field');
    if (field === undefined || !JSON.stringify(field).includes('name')) continue;
    map.setLayoutProperty(layer.id, 'text-field', [
      'coalesce',
      ['get', 'name:nl'],
      ['get', 'name_int'],
      ['get', 'name'],
    ]);
  }
}

/**
 * Kaart die het hele vlak vult. MapLibre laadt pas hier (apart bestand), zodat inloggen snel
 * blijft. Als de kaart niet kan laden blijft de rest van de pagina bruikbaar.
 */
export default function MapCanvas({
  padding,
  center,
  marker,
  onPick,
  routes,
  onSelectVehicle,
  fitTo,
}: MapCanvasProps) {
  const demo = useDemo();
  const [selectedStop, setSelectedStop] = useState<string | null>(null);
  const selectedPoint = routes?.stops.features.find(
    (point) => `${point.properties.vehicleId}:${point.properties.number}` === selectedStop,
  );
  const selectedDetails =
    selectedStop && selectedPoint ? routes?.details?.[selectedStop] : undefined;
  const container = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  const [loadedMap, setLoadedMap] = useState<import('maplibre-gl').Map>();
  // Pas na het laden van de stijl mogen eigen bronnen en lagen erbij.
  const [styledMap, setStyledMap] = useState<import('maplibre-gl').Map>();
  const onSelectRef = useRef(onSelectVehicle);
  const pinRef = useRef<import('maplibre-gl').Marker | undefined>(undefined);
  const onPickRef = useRef(onPick);
  // Het beginpunt telt alleen bij het opbouwen; latere wijzigingen verplaatsen de speld.
  const initialCenter = useRef(center);
  const left = padding?.left ?? 0;
  const bottom = padding?.bottom ?? 0;
  const picking = onPick !== undefined;

  useEffect(() => {
    onPickRef.current = onPick;
  }, [onPick]);

  useEffect(() => {
    onSelectRef.current = onSelectVehicle;
  }, [onSelectVehicle]);

  useEffect(() => {
    let cancelled = false;
    let map: import('maplibre-gl').Map | undefined;

    import('maplibre-gl')
      .then(({ Map, AttributionControl, NavigationControl, setWorkerUrl }) => {
        if (cancelled || !container.current) return;
        setWorkerUrl(workerUrl);
        const narrow = container.current.clientWidth < 768;
        const edge = 24;
        const framePadding = narrow
          ? { top: edge, right: edge, left: edge, bottom: bottom + edge }
          : { top: edge, right: edge, bottom: edge, left: left + edge };
        const start = initialCenter.current;
        map = new Map({
          container: container.current,
          style: STYLE_URL,
          ...(start
            ? { center: [start.lng, start.lat] as [number, number], zoom: 15 }
            : { bounds: NETHERLANDS_BOUNDS, fitBoundsOptions: { padding: framePadding } }),
          attributionControl: false,
          dragRotate: false,
          pitchWithRotate: false,
          scrollZoom: true,
          cooperativeGestures: false,
        });
        map.touchZoomRotate.disableRotation();
        map.addControl(new NavigationControl({ showCompass: false }), 'bottom-right');
        map.addControl(new AttributionControl({ compact: true }), 'bottom-right');
        map.once('style.load', () => {
          if (!map || cancelled) return;
          applyDutchLabels(map);
          setStyledMap(map);
        });
        map.on('error', (event) => {
          if (!map?.isStyleLoaded()) setFailed(true);
          if (!cancelled) console.warn('map_error', event.error?.message);
        });
        if (picking) {
          map.getCanvas().style.cursor = 'crosshair';
          map.on('click', (event) => {
            onPickRef.current?.({ lat: event.lngLat.lat, lng: event.lngLat.lng });
          });
        }
        setLoadedMap(map);
      })
      .catch(() => setFailed(true));

    return () => {
      cancelled = true;
      pinRef.current?.remove();
      pinRef.current = undefined;
      setLoadedMap(undefined);
      setStyledMap(undefined);
      map?.remove();
    };
  }, [left, bottom, picking]);

  const markerLat = marker?.lat;
  const markerLng = marker?.lng;
  useEffect(() => {
    if (!loadedMap) return;
    if (markerLat === undefined || markerLng === undefined) {
      pinRef.current?.remove();
      pinRef.current = undefined;
      return;
    }
    if (pinRef.current) {
      pinRef.current.setLngLat([markerLng, markerLat]);
      return;
    }
    let cancelled = false;
    void import('maplibre-gl').then(({ Marker }) => {
      if (cancelled || pinRef.current) return;
      const pin = new Marker({ color: '#e8813a', draggable: true })
        .setLngLat([markerLng, markerLat])
        .addTo(loadedMap);
      pin.on('dragend', () => {
        const { lat, lng } = pin.getLngLat();
        onPickRef.current?.({ lat, lng });
      });
      pinRef.current = pin;
    });
    return () => {
      cancelled = true;
    };
  }, [loadedMap, markerLat, markerLng]);

  const hasRoutes = routes !== undefined;
  useEffect(() => {
    if (!styledMap || !hasRoutes) return;
    addRouteLayers(styledMap, (vehicleId) => onSelectRef.current?.(vehicleId), setSelectedStop);
  }, [styledMap, hasRoutes]);

  useEffect(() => {
    if (!styledMap || routes === undefined) return;
    const lines = styledMap.getSource<import('maplibre-gl').GeoJSONSource>(ROUTE_SOURCE);
    const stops = styledMap.getSource<import('maplibre-gl').GeoJSONSource>(STOP_SOURCE);
    lines?.setData(routes?.lines ?? EMPTY);
    stops?.setData(routes?.stops ?? EMPTY);
  }, [styledMap, routes]);

  useEffect(() => {
    if (!styledMap || !demo || !hasRoutes) return;
    let cancelled = false;
    void styledMap
      .loadImage('/demo-avatars/belgie-depot.webp')
      .then(({ data }) => {
        if (cancelled || !styledMap.hasImage('qw-pin-depot')) return;
        const canvas = document.createElement('canvas');
        canvas.width = 56;
        canvas.height = 64;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.fillStyle = '#233e2a';
        ctx.beginPath();
        ctx.moveTo(17, 43);
        ctx.lineTo(28, 59);
        ctx.lineTo(39, 43);
        ctx.fill();
        ctx.save();
        ctx.beginPath();
        ctx.roundRect(5, 2, 46, 46, 12);
        ctx.clip();
        ctx.drawImage(data as ImageBitmap, 5, 2, 46, 46);
        ctx.restore();
        ctx.lineWidth = 3;
        ctx.strokeStyle = '#fff';
        ctx.beginPath();
        ctx.roundRect(5, 2, 46, 46, 12);
        ctx.stroke();
        styledMap.updateImage('qw-pin-depot', ctx.getImageData(0, 0, 56, 64));
      })
      .catch(() => {
        /* The warehouse icon remains available if the demo photo cannot load. */
      });
    return () => {
      cancelled = true;
    };
  }, [styledMap, demo, hasRoutes]);

  // Alleen opnieuw inzoomen als de sleutel wijzigt (ander voorstel of ander busje), niet na elke
  // verschuiving van een stop.
  const fitKey = fitTo?.key;
  const fitRef = useRef(fitTo);
  useEffect(() => {
    fitRef.current = fitTo;
  }, [fitTo]);
  useEffect(() => {
    const target = fitRef.current;
    if (!loadedMap || !fitKey || !target || !container.current) return;
    const { clientWidth, clientHeight } = container.current;
    const edge = 48;
    const narrow = clientWidth < 768;
    const framePadding = narrow
      ? { top: edge, right: edge, left: edge, bottom: Math.min(bottom, clientHeight * 0.6) + edge }
      : { top: edge, right: edge, bottom: edge, left: left + edge };
    const reduced =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    try {
      loadedMap.fitBounds(target.bounds, {
        padding: framePadding,
        maxZoom: 14,
        duration: reduced ? 0 : 600,
      });
    } catch {
      // Te kleine kaart voor de opvulling: de huidige weergave blijft staan.
    }
  }, [loadedMap, fitKey, left, bottom]);

  return (
    <div className="absolute inset-0 bg-qw-app" onWheel={(event) => event.stopPropagation()}>
      {/* MapLibre zet zelf `position: relative` op dit element; de maat komt daarom van de ouder. */}
      <div ref={container} className="size-full" />
      {routes && (
        <div
          aria-label="Legenda routekaart"
          className="absolute top-3 left-3 flex max-w-[calc(100%-1.5rem)] flex-wrap gap-x-3 gap-y-1 rounded-lg bg-white/95 px-3 py-2 text-xs text-gray-700 shadow-sm"
        >
          <span>
            <Warehouse aria-hidden="true" className="mr-1 inline size-3.5 text-qw-forest" /> Depot
          </span>
          <span>
            <span className="mr-1 inline-block size-2 rounded-full bg-[#84ad17]" />
            Laden / ophalen
          </span>
          <span>
            <span className="mr-1 inline-block size-2 rounded-full bg-[#ed8028]" />
            Afleveren / lossen
          </span>
          <span>
            <span className="mr-1 inline-block size-2 rounded-full bg-[#6a59a0]" />
            Beide
          </span>
        </div>
      )}
      {selectedDetails && selectedPoint && (
        <MapStopDetails
          stops={selectedDetails}
          label={selectedPoint.properties.label}
          depot={selectedPoint.properties.kind === 'depot'}
          photo={
            demo && selectedPoint.properties.kind === 'depot'
              ? '/demo-avatars/belgie-depot.webp'
              : undefined
          }
          onClose={() => setSelectedStop(null)}
        />
      )}
      {failed ? (
        <p
          role="status"
          className="absolute top-4 right-4 rounded-qw bg-qw-card px-3 py-2 text-qw-meta text-qw-secondary shadow-qw-pop"
        >
          De kaart kon niet laden. Plannen werkt gewoon door.
        </p>
      ) : null}
    </div>
  );
}
