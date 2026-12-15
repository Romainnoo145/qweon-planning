// Instructie van de opdrachtgever (poortcode, achterom) onder het adres van een stop. Opgebouwd als
// de stuksregel erboven: icoon op de tekstlijn, tekst op dezelfde inspringing (18 px icoon plus
// 8 px ruimte), geen vlak eromheen. Het oranje info-icoon en de donkere tekst laten zien dat het
// een aanwijzing is.
import { Info } from 'lucide-react-native';
import { Text, View } from 'react-native';

import { G } from '@/lib/van-colors';

export function StopNote({ note }: { note: string }) {
  return (
    <View accessibilityLabel={`Instructie: ${note}`} className="flex-row items-start gap-2 pt-1">
      <View className="pt-0.5">
        <Info size={18} color={G.noteInk} />
      </View>
      <Text className="flex-1 font-medium text-base text-g-text">{note}</Text>
    </View>
  );
}
