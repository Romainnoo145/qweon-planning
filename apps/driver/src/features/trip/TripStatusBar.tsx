// Zwevende kaart bovenin, zoals de zoekbalk van Google Maps: wit, volledig rond, schaduw. Links de
// getekende bestelbus in zijn vaste kleur (dezelfde als in de webapp), dan naam en voortgang, rechts een wolkje als afmeldingen wachten op
// verbinding en de accountknop: de foto (demo) of initialen van de chauffeur in een rondje, zoals
// het profielrondje in Google Maps. Het kenteken staat als Nederlandse plaat naast de busnaam.
import { router } from 'expo-router';
import { CloudOff } from 'lucide-react-native';
import { Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { LicensePlate } from '@/components/LicensePlate';
import { PersonAvatar } from '@/components/PersonAvatar';
import { VanAvatar } from '@/components/VanAvatar';
import { useMe } from '@/features/app/hooks';
import type { Trip } from '@/lib/api-schemas';

const SHADOW = {
  shadowColor: '#3c4043',
  shadowOpacity: 0.3,
  shadowRadius: 3,
  shadowOffset: { width: 0, height: 1 },
  elevation: 3,
} as const;

export function TripStatusBar({
  trip,
  completed,
  total,
  waiting,
}: {
  trip: Trip;
  completed: number;
  total: number;
  waiting: number;
}) {
  const insets = useSafeAreaInsets();
  const me = useMe();
  return (
    <View
      style={[{ top: insets.top + 8 }, SHADOW]}
      className="absolute inset-x-3 min-h-14 flex-row items-center gap-3 rounded-full bg-white py-1.5 ps-1.5 pe-1.5"
    >
      <View className="ms-2 h-11 justify-center">
        <VanAvatar color={trip.vehicle.color} width={44} />
      </View>
      <View className="flex-1">
        <View className="flex-row items-center gap-2">
          <Text numberOfLines={1} className="shrink font-medium text-base text-g-text">
            {trip.vehicle.name}
          </Text>
          {trip.vehicle.plate ? <LicensePlate plate={trip.vehicle.plate} /> : null}
        </View>
        <Text className="font-normal text-sm text-g-text2">
          {completed} van {total} stops gedaan
        </Text>
      </View>
      {waiting > 0 ? (
        <View
          accessibilityLabel={`${waiting} afmelding${waiting === 1 ? '' : 'en'} wacht op verbinding`}
          className="flex-row items-center gap-1.5 rounded-full bg-g-yellow-tint px-3 py-1.5"
        >
          <CloudOff size={16} color="#b06000" />
          <Text className="font-medium text-sm text-g-text">{waiting}</Text>
        </View>
      ) : null}
      <Pressable
        onPress={() => router.push('/account')}
        accessibilityRole="button"
        accessibilityLabel="Account"
        className="size-11 items-center justify-center rounded-full active:opacity-80"
      >
        <PersonAvatar name={me.data?.driver.name} size={40} />
      </Pressable>
    </View>
  );
}
