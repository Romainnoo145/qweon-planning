// Rit van vandaag in Google Maps-stijl (eigen code): kaart over het hele scherm, bovenin een witte
// zoekbalk-achtige kaart met busje en voortgang, onderin een wit blad met de stop die nu aan de beurt
// is en daaronder alle stops als routebeschrijving.
import BottomSheet, { BottomSheetScrollView } from '@gorhom/bottom-sheet';
import { router } from 'expo-router';
import { Button, useToast } from 'heroui-native';
import { CalendarX2, CircleCheckBig, WifiOff } from 'lucide-react-native';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from '@/components/SafeAreaView';

import { useApp, useTodayTrip } from '@/features/app/hooks';
import { TripMap } from '@/features/map/TripMap';
import { CurrentStopCard } from '@/features/trip/CurrentStopCard';
import { formatDuration, formatKm, stopNumber, tripProgress } from '@/features/trip/progress';
import { StopList } from '@/features/trip/StopList';
import { TripStatusBar } from '@/features/trip/TripStatusBar';
import { G } from '@/lib/van-colors';

function CenterMessage({
  icon,
  title,
  body,
  action,
}: {
  icon: React.ReactNode;
  title: string;
  body: string;
  action?: React.ReactNode;
}) {
  return (
    <SafeAreaView className="flex-1 items-center justify-center gap-4 bg-background px-8">
      {icon}
      <Text accessibilityRole="header" className="text-center font-normal text-2xl text-g-text">
        {title}
      </Text>
      <Text className="text-center font-normal text-base text-g-text2">{body}</Text>
      {action}
    </SafeAreaView>
  );
}

export default function TripScreen() {
  const { pending, complete, rejection, clearRejection } = useApp();
  const { trip, isPending, isError, offline, refetch, isRefetching } = useTodayTrip();
  const { toast } = useToast();
  const { height } = useWindowDimensions();
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!rejection) return;
    toast.show({ variant: 'danger', label: 'Niet afgemeld', description: rejection });
    clearRejection();
  }, [clearRejection, rejection, toast]);

  const progress = useMemo(() => (trip ? tripProgress(trip) : null), [trip]);
  const snapPoints = useMemo(() => [Math.min(330, height * 0.42), height * 0.88], [height]);

  if (isPending) {
    return (
      <SafeAreaView className="flex-1 items-center justify-center bg-background">
        <ActivityIndicator size="large" color={G.blue} accessibilityLabel="Rit wordt geladen" />
      </SafeAreaView>
    );
  }

  if (isError && !trip) {
    return (
      <CenterMessage
        icon={<WifiOff size={40} color={G.text2} />}
        title={offline ? 'Geen verbinding' : 'Rit niet geladen'}
        body={
          offline
            ? 'Je rit wordt geladen zodra er weer internet is.'
            : 'Er ging iets mis bij het ophalen van je rit.'
        }
        action={
          <Button size="lg" onPress={() => void refetch()} isDisabled={isRefetching}>
            Opnieuw proberen
          </Button>
        }
      />
    );
  }

  if (!trip || !progress) {
    return (
      <CenterMessage
        icon={<CalendarX2 size={40} color={G.text2} />}
        title="Geen rit vandaag"
        body="Zodra de planner je rit vrijgeeft, verschijnt hij hier."
        action={
          <View className="w-full gap-3">
            <Button size="lg" onPress={() => void refetch()} isDisabled={isRefetching}>
              Vernieuwen
            </Button>
            <Button variant="ghost" size="lg" onPress={() => router.push('/account')}>
              Account
            </Button>
          </View>
        }
      />
    );
  }

  const current = progress.current;

  async function markDone() {
    if (!current || busy) return;
    setBusy(true);
    try {
      await complete(current.id);
    } finally {
      setBusy(false);
    }
  }

  return (
    <View className="flex-1 bg-background">
      <TripMap
        trip={trip}
        currentId={current?.id ?? null}
        bottomInset={snapPoints[0] ?? 300}
        onSelectStop={(id) => router.push(`/stop/${id}`)}
      />
      <TripStatusBar
        trip={trip}
        completed={progress.completed}
        total={progress.total}
        waiting={pending.length}
      />
      <BottomSheet
        snapPoints={snapPoints}
        enableDynamicSizing={false}
        backgroundStyle={{ backgroundColor: G.surface, borderRadius: 28 }}
        handleIndicatorStyle={{ backgroundColor: G.outline, width: 32, height: 4 }}
        accessibilityLabel="Stops"
      >
        <BottomSheetScrollView contentContainerStyle={{ paddingBottom: 32 }}>
          {current ? (
            <CurrentStopCard
              stop={current}
              number={stopNumber(trip, current.id)}
              total={progress.total}
              pending={busy}
              onComplete={() => void markDone()}
              onOpen={() => router.push(`/stop/${current.id}`)}
            />
          ) : (
            <View className="items-center gap-2 px-6 pt-2 pb-4">
              <CircleCheckBig size={36} color={G.green} />
              <Text accessibilityRole="header" className="font-normal text-[22px] text-g-text">
                Rit voltooid
              </Text>
              <Text className="text-center font-normal text-base text-g-text2">
                Alle {progress.total} stops zijn afgemeld.
                {pending.length > 0 ? ' Ze worden verstuurd zodra er verbinding is.' : ''}
              </Text>
            </View>
          )}
          <View className="mt-4 flex-row items-baseline justify-between border-t border-g-divider px-4 pt-4 pb-2">
            <Text accessibilityRole="header" className="font-medium text-base text-g-text">
              Alle stops
            </Text>
            <Text className="font-normal text-sm text-g-text2">
              {formatKm(trip.distanceMeters)}, {formatDuration(trip.durationSeconds)}
            </Text>
          </View>
          <StopList
            trip={trip}
            currentId={current?.id ?? null}
            onOpen={(id) => router.push(`/stop/${id}`)}
          />
        </BottomSheetScrollView>
      </BottomSheet>
    </View>
  );
}
