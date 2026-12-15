// Kaart met de rit in Google Maps-stijl: nog te rijden route blauw, gereden deel grijs. Stops zijn
// React-markers met hetzelfde StopMarker-component als de lijst (witte genummerde cirkel met een
// rand in de soort, de huidige stop Google-rood); een tekstlaag van MapLibre tekende de nummers niet
// op Android. Opbouw naar maplibre/maplibre-react-native examples/shared (MIT; zie NOTICE). Kaart van
// OpenFreeMap (OSM) met Google-kleuren en Nederlandse plaatsnamen.
import { Camera, GeoJSONSource, Layer, Map, Marker } from '@maplibre/maplibre-react-native';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';

import {
  googleStyle,
  MAP_STYLE_URL,
  markerOrder,
  tripBounds,
  tripFeatures,
} from '@/features/map/map-data';
import { StopMarker } from '@/features/trip/StopMarker';
import type { Trip } from '@/lib/api-schemas';

interface TripMapProps {
  trip: Trip;
  currentId: string | null;
  /** Ruimte onderin voor het blad, zodat de stops niet eronder verdwijnen. */
  bottomInset: number;
  onSelectStop: (stopId: string) => void;
}

/**
 * De stijl één keer ophalen en omzetten (Google-kleuren, Nederlandse namen). De kaart wacht daarop:
 * wisselen van stijl nadat de kaart er al staat, gooit de eigen lagen (route en stops) weg. Lukt het
 * niet binnen 4 seconden, dan de stijl-URL zelf.
 */
function useGoogleStyle(): string | object | null {
  const [style, setStyle] = useState<string | object | null>(null);
  useEffect(() => {
    let active = true;
    const fallback = setTimeout(() => {
      if (active) setStyle((current) => current ?? MAP_STYLE_URL);
    }, 4000);
    fetch(MAP_STYLE_URL)
      .then((response) => (response.ok ? response.json() : Promise.reject(new Error('stijl'))))
      .then((json: Record<string, unknown>) => {
        if (active) setStyle((current) => current ?? googleStyle(json));
      })
      .catch(() => {
        if (active) setStyle((current) => current ?? MAP_STYLE_URL);
      });
    return () => {
      active = false;
      clearTimeout(fallback);
    };
  }, []);
  return style;
}

export function TripMap({ trip, currentId, bottomInset, onSelectStop }: TripMapProps) {
  const style = useGoogleStyle();
  const { route } = useMemo(() => tripFeatures(trip), [trip]);
  const bounds = useMemo(() => tripBounds(trip), [trip]);
  const markers = useMemo(() => markerOrder(trip, currentId), [trip, currentId]);

  if (style === null) return <View className="absolute inset-0 bg-[#f8f9fa]" />;

  return (
    <View
      className="absolute inset-0"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Map
        style={{ flex: 1 }}
        mapStyle={style as string}
        logo={false}
        attribution
        attributionPosition={{ top: 8, right: 8 }}
        compass={false}
        touchPitch={false}
      >
        {bounds ? (
          <Camera
            initialViewState={{
              bounds,
              padding: { top: 96, right: 48, bottom: bottomInset + 32, left: 48 },
            }}
          />
        ) : null}

        <GeoJSONSource id="route" data={route}>
          <Layer
            type="line"
            id="route-casing"
            layout={{ 'line-join': 'round', 'line-cap': 'round' }}
            paint={{ 'line-color': ['get', 'casing'], 'line-width': 10 }}
          />
          <Layer
            type="line"
            id="route-line"
            afterId="route-casing"
            layout={{ 'line-join': 'round', 'line-cap': 'round' }}
            paint={{ 'line-color': ['get', 'color'], 'line-width': 7 }}
          />
        </GeoJSONSource>

        {markers.map(({ stop, number }) => {
          const current = stop.id === currentId;
          return (
            <Marker
              key={stop.id}
              id={`stop-${stop.id}`}
              lngLat={[stop.coordinates.lng, stop.coordinates.lat]}
              anchor="center"
            >
              <Pressable onPress={() => onSelectStop(stop.id)} hitSlop={8}>
                <StopMarker
                  stop={stop}
                  number={number}
                  current={current}
                  size={current ? 34 : 26}
                />
              </Pressable>
            </Marker>
          );
        })}
      </Map>
    </View>
  );
}
