// Detail van één stop, zoals een plaatskaart in Google Maps (eigen code): adres groot, rijen met een
// grijs icoon links, knoppen onderin. Afmelden als dit de volgende stop is, en binnen 10 minuten
// terugdraaien.
import { useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { Button } from 'heroui-native';
import {
  Check,
  FileText,
  MapPin,
  Navigation,
  Package,
  Undo2,
  Van,
  Weight,
  X,
} from 'lucide-react-native';
import { type ReactNode, useState } from 'react';
import { Linking, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from '@/components/SafeAreaView';

import { TRIP_KEY } from '@/features/app/app-context';
import { useApp, useTodayTrip } from '@/features/app/hooks';
import { navAppLabel, navigationUrl } from '@/features/navigation/nav-app';
import {
  canComplete,
  canUndo,
  formatContents,
  formatPackages,
  formatQuantity,
  packagesAfter,
  stopNumber,
} from '@/features/trip/progress';
import { kindLabel } from '@/features/trip/stop-colors';
import { StopMarker } from '@/features/trip/StopMarker';
import { StopNote } from '@/features/trip/StopNote';
import { ApiError, NetworkError } from '@/lib/api-client';
import { tripSchema } from '@/lib/api-schemas';
import { useNow } from '@/lib/use-now';
import { G } from '@/lib/van-colors';

function Row({ icon, label, children }: { icon: ReactNode; label: string; children: ReactNode }) {
  return (
    <View className="flex-row gap-6 border-b border-g-divider py-4">
      <View className="pt-0.5">{icon}</View>
      <View className="flex-1 gap-0.5">
        <Text className="font-normal text-base text-g-text">{children}</Text>
        <Text className="font-normal text-sm text-g-text2">{label}</Text>
      </View>
    </View>
  );
}

export default function StopScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { api, complete, pending, navApp } = useApp();
  const { trip } = useTodayTrip();
  const client = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const now = useNow();

  const stop = trip?.stops.find((item) => item.id === id);
  if (!trip || !stop) {
    return (
      <SafeAreaView className="flex-1 items-center justify-center gap-4 bg-background px-8">
        <Text className="font-semibold text-lg text-foreground">
          Deze stop hoort niet bij je rit.
        </Text>
        <Button onPress={() => router.back()}>Terug</Button>
      </SafeAreaView>
    );
  }

  const number = stopNumber(trip, stop.id);
  const done = stop.status === 'completed';
  const queued = pending.some((item) => item.stopId === stop.id);
  const next = canComplete(trip, stop.id);
  const undoable = canUndo(trip, stop, queued, now);

  async function markDone() {
    setBusy(true);
    try {
      await complete(stop!.id);
      router.back();
    } finally {
      setBusy(false);
    }
  }

  async function undo() {
    setBusy(true);
    setMessage(null);
    try {
      const updated = await api.request(`/api/driver/stops/${stop!.id}/undo`, {
        method: 'POST',
        body: { revision: trip!.revision },
        schema: tripSchema,
      });
      client.setQueryData(TRIP_KEY, { trip: updated });
    } catch (error) {
      setMessage(
        error instanceof NetworkError
          ? 'Geen verbinding. Terugdraaien kan alleen met internet.'
          : error instanceof ApiError
            ? error.message
            : 'Terugdraaien lukt nu niet.',
      );
      await client.invalidateQueries({ queryKey: TRIP_KEY });
    } finally {
      setBusy(false);
    }
  }

  // Elke regel zijn eigen icoon: wat het is (doosje), wat het weegt (gewicht), apart.
  const contents = formatContents(stop.packages, stop.goods);
  const weight = formatQuantity(stop.demand);
  const onlyWeight = Object.keys(stop.demand ?? {}).every((key) => key === 'weightKg');
  // In stuks als die van alle stops tot hier bekend zijn; anders het gewicht van de planner.
  const load = formatPackages(packagesAfter(trip, stop.id)) || formatQuantity(stop.load);

  return (
    <SafeAreaView edges={['top', 'bottom']} className="flex-1 bg-surface">
      <View className="flex-row items-center justify-between border-b border-g-divider px-4 py-2">
        <Text accessibilityRole="header" className="font-medium text-base text-g-text">
          Stop {number}
        </Text>
        <Pressable
          onPress={() => router.back()}
          accessibilityRole="button"
          accessibilityLabel="Sluiten"
          className="size-12 items-center justify-center rounded-full bg-g-surface2 active:bg-g-outline"
        >
          <X size={24} color={G.text2} />
        </Pressable>
      </View>

      <ScrollView contentContainerClassName="px-4 pb-6">
        <View className="flex-row items-start gap-3 pt-4 pb-2">
          <StopMarker stop={stop} number={number} current={next && !done} size={40} />
          <View className="flex-1">
            <Text className="font-normal text-sm text-g-text2">
              {kindLabel(stop)}
              {done ? ', afgemeld' : queued ? ', wacht op verbinding' : ''}
            </Text>
            <Text className="font-normal text-[22px] leading-7 text-g-text">{stop.address}</Text>
            {stop.note ? <StopNote note={stop.note} /> : null}
          </View>
        </View>

        {contents ? (
          <Row
            icon={<Package size={20} color={G.text2} />}
            label={stop.kind === 'pickup' ? 'Op te halen' : 'Af te leveren'}
          >
            {contents}
          </Row>
        ) : null}
        {weight ? (
          <Row
            icon={<Weight size={20} color={G.text2} />}
            label={onlyWeight ? 'Gewicht' : 'Gewicht en afmetingen'}
          >
            {weight}
          </Row>
        ) : null}
        {load ? (
          <Row icon={<Van size={20} color={G.text2} />} label="In het busje na deze stop">
            {load}
          </Row>
        ) : null}
        <Row icon={<FileText size={20} color={G.text2} />} label="Opdracht">
          {stop.reference}
          {stop.name ? `, ${stop.name}` : ''}
        </Row>
        <Row icon={<MapPin size={20} color={G.text2} />} label="Adres">
          {stop.address}
        </Row>

        {message ? (
          <View accessibilityRole="alert" className="mt-4 rounded-xl bg-[#fce8e6] px-4 py-3">
            <Text className="font-normal text-sm text-[#c5221f]">{message}</Text>
          </View>
        ) : null}
      </ScrollView>

      <View className="gap-3 border-t border-g-divider px-4 pt-3 pb-2">
        {!done ? (
          <Button
            size="lg"
            onPress={() =>
              void Linking.openURL(
                navigationUrl(navApp, stop.coordinates.lat, stop.coordinates.lng),
              )
            }
            accessibilityHint={`Opent de route in ${navAppLabel(navApp)}`}
          >
            <Navigation size={20} color={G.surface} />
            <Button.Label className="text-white">Navigeer</Button.Label>
          </Button>
        ) : null}
        {!done && next ? (
          <Button variant="secondary" size="lg" isDisabled={busy} onPress={() => void markDone()}>
            <Check size={20} color={G.blueDark} />
            <Button.Label className="text-g-blue-dark">
              {stop.kind === 'pickup' ? 'Opgehaald' : 'Afgeleverd'}
            </Button.Label>
          </Button>
        ) : null}
        {!done && !next ? (
          <Text className="text-center font-normal text-sm text-g-text2">
            Meld eerst de stops ervoor af. De volgorde komt van de planner.
          </Text>
        ) : null}
        {undoable ? (
          <Button variant="ghost" size="lg" isDisabled={busy} onPress={() => void undo()}>
            <Undo2 size={20} color={G.blue} />
            <Button.Label className="text-g-blue">Afmelding terugdraaien</Button.Label>
          </Button>
        ) : null}
      </View>
    </SafeAreaView>
  );
}
