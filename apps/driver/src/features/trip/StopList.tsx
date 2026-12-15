// Stoplijst zoals de routebeschrijving in Google Maps: genummerde tussenstops onder elkaar met een
// gestippelde lijn ertussen, adres als hoofdregel, soort en opdracht grijs eronder. De huidige stop
// heeft een lichtblauwe achtergrond.
import { Pressable, Text, View } from 'react-native';

import { formatContents } from '@/features/trip/progress';
import { kindLabel } from '@/features/trip/stop-colors';
import { StopMarker } from '@/features/trip/StopMarker';
import type { Stop, Trip } from '@/lib/api-schemas';

interface StopListProps {
  trip: Trip;
  currentId: string | null;
  onOpen: (stopId: string) => void;
}

export function StopList({ trip, currentId, onOpen }: StopListProps) {
  const ordered = [...trip.stops].sort((a, b) => a.sequence - b.sequence);
  return (
    <View accessibilityRole="list" accessibilityLabel="Stops van vandaag">
      {ordered.map((stop, index) => (
        <StopRow
          key={stop.id}
          stop={stop}
          number={index + 1}
          current={stop.id === currentId}
          last={index === ordered.length - 1}
          onPress={() => onOpen(stop.id)}
        />
      ))}
    </View>
  );
}

/** Gestippelde verbindingslijn zoals tussen Google-tussenstops. */
function Dots() {
  return (
    <View className="flex-1 items-center justify-evenly py-1">
      {[0, 1, 2, 3].map((dot) => (
        <View key={dot} className="size-1 rounded-full bg-g-outline" />
      ))}
    </View>
  );
}

function StopRow({
  stop,
  number,
  current,
  last,
  onPress,
}: {
  stop: Stop;
  number: number;
  current: boolean;
  last: boolean;
  onPress: () => void;
}) {
  const done = stop.status === 'completed';
  const packages = formatContents(stop.packages, stop.goods);
  const status = done ? 'afgemeld' : current ? 'nu aan de beurt' : 'nog te doen';
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`Stop ${number}, ${kindLabel(stop)}: ${stop.address}, ${stop.reference}. ${status}`}
      accessibilityHint="Opent de stop"
      className={`min-h-16 flex-row gap-4 px-4 active:bg-g-surface2 ${current ? 'bg-g-blue-tint' : ''}`}
    >
      <View className="w-8 items-center pt-3">
        <StopMarker stop={stop} number={number} current={current} size={28} />
        {last ? null : <Dots />}
      </View>
      <View className={`flex-1 gap-0.5 py-3 ${last ? '' : 'border-b border-g-divider'}`}>
        <Text
          numberOfLines={2}
          className={`font-normal text-base ${done ? 'text-g-text2' : 'text-g-text'}`}
        >
          {stop.address}
        </Text>
        <Text numberOfLines={1} className="font-normal text-sm text-g-text2">
          {kindLabel(stop)}, {stop.reference}
          {stop.name ? `, ${stop.name}` : ''}
          {packages ? `, ${packages}` : ''}
        </Text>
      </View>
    </Pressable>
  );
}
