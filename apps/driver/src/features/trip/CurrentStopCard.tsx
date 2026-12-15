// De stop die nu aan de beurt is, zoals de routekaart onderin Google Maps: adres groot, soort en
// opdracht grijs, en twee pilknoppen: "Navigeer" blauw (zoals "Start") en afmelden tonaal. Knoppen
// 56 dp hoog voor gebruik met handschoenen.
import { Button } from 'heroui-native';
import { Check, Navigation, Package } from 'lucide-react-native';
import { Linking, Text, View } from 'react-native';

import { useApp } from '@/features/app/hooks';
import { navAppLabel, navigationUrl } from '@/features/navigation/nav-app';
import { formatContents } from '@/features/trip/progress';
import { kindLabel } from '@/features/trip/stop-colors';
import { StopMarker } from '@/features/trip/StopMarker';
import { StopNote } from '@/features/trip/StopNote';
import type { Stop } from '@/lib/api-schemas';
import { G } from '@/lib/van-colors';

interface CurrentStopCardProps {
  stop: Stop;
  number: number;
  total: number;
  pending: boolean;
  onComplete: () => void;
  onOpen: () => void;
}

export function CurrentStopCard({
  stop,
  number,
  total,
  pending,
  onComplete,
  onOpen,
}: CurrentStopCardProps) {
  const { navApp } = useApp();
  // Wat je hier inlaadt of uitlaadt, op een eigen regel: dat wil de chauffeur als eerste weten.
  const contents = formatContents(stop.packages, stop.goods);
  // Direct onder het adres: bij wie en welke opdracht. Stopnummer en ophalen/afleveren staan al in
  // de cirkel, de balk bovenin en de knop; alleen de schermlezer krijgt ze in de kop mee.
  const who = [stop.reference, stop.name].filter(Boolean).join(', ');
  return (
    <View className="gap-4 px-4 pb-2">
      <View className="flex-row items-start gap-4">
        <StopMarker stop={stop} number={number} current size={40} />
        <View className="flex-1 gap-1">
          <Text
            accessibilityRole="header"
            accessibilityLabel={`Stop ${number} van ${total}, ${kindLabel(stop).toLowerCase()}: ${stop.address}`}
            onPress={onOpen}
            className="font-normal text-[22px] leading-7 text-g-text"
          >
            {stop.address}
          </Text>
          {who ? <Text className="font-normal text-sm text-g-text2">{who}</Text> : null}
          {contents ? (
            <View className="flex-row items-center gap-2 pt-1">
              <Package size={18} color={G.text} />
              <Text className="flex-1 font-medium text-base text-g-text">{contents}</Text>
            </View>
          ) : null}
          {/* Instructie onder de tekst, zo breed als nodig: hoort bij deze stop, niet bij de
              knoppen eronder. */}
          {stop.note ? <StopNote note={stop.note} /> : null}
        </View>
      </View>

      <View className="flex-row gap-3">
        <Button
          size="lg"
          className="flex-1"
          onPress={() =>
            void Linking.openURL(navigationUrl(navApp, stop.coordinates.lat, stop.coordinates.lng))
          }
          accessibilityHint={`Opent de route in ${navAppLabel(navApp)}`}
        >
          <Navigation size={20} color={G.surface} />
          <Button.Label className="text-white">Navigeer</Button.Label>
        </Button>
        <Button
          variant="secondary"
          size="lg"
          className="flex-1"
          isDisabled={pending}
          onPress={onComplete}
        >
          <Check size={20} color={G.blueDark} />
          <Button.Label className="text-g-blue-dark">
            {stop.kind === 'pickup' ? 'Opgehaald' : 'Afgeleverd'}
          </Button.Label>
        </Button>
      </View>
    </View>
  );
}
