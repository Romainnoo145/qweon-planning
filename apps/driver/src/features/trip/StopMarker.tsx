// Genummerde stop, gelijk aan de kaart (Google-tussenstop): witte cirkel met een rand in de soort
// (ophalen groen, afleveren oranje), de stop die nu aan de beurt is gevuld rood, afgemeld een wit
// vinkje op donkergroen, gelijk aan de webapp.
import { Check } from 'lucide-react-native';
import { Text, View } from 'react-native';

import { stopColors } from '@/features/trip/stop-colors';
import type { Stop } from '@/lib/api-schemas';

export function StopMarker({
  stop,
  number,
  current = false,
  size = 32,
}: {
  stop: Stop;
  number: number;
  current?: boolean;
  size?: number;
}) {
  const done = stop.status === 'completed';
  const { fill, ring, ink } = stopColors(stop, current);
  return (
    <View
      accessible={false}
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: fill,
        borderColor: ring,
        borderWidth: 2.5,
      }}
      className="items-center justify-center"
    >
      {done ? (
        <Check size={size * 0.5} color={ink} strokeWidth={3} />
      ) : (
        <Text style={{ color: ink, fontSize: size * 0.42 }} className="font-medium">
          {number}
        </Text>
      )}
    </View>
  );
}
