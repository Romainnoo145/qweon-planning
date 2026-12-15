// Account: wie is ingelogd, bij welk bedrijf, met welke app je navigeert, en uitloggen.
// Openstaande afmeldingen gaan bij uitloggen niet verloren: ze blijven op het toestel en worden
// verstuurd na opnieuw inloggen.
import { router } from 'expo-router';
import { Radio, RadioGroup } from 'heroui-native';
import { ArrowLeft, CloudOff, LogOut } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { SafeAreaView } from '@/components/SafeAreaView';

import { useApp, useMe } from '@/features/app/hooks';
import { NAV_APPS, parseNavApp } from '@/features/navigation/nav-app';
import { PersonAvatar } from '@/components/PersonAvatar';
import { config } from '@/lib/config';
import { G } from '@/lib/van-colors';

export default function AccountScreen() {
  const { logout, pending, navApp, setNavApp } = useApp();
  const me = useMe();
  const [busy, setBusy] = useState(false);

  const name = me.data?.driver.name ?? 'Chauffeur';
  return (
    <SafeAreaView className="flex-1 bg-white">
      <View className="flex-row items-center gap-2 px-2 py-2">
        <Pressable
          onPress={() => router.back()}
          accessibilityRole="button"
          accessibilityLabel="Terug"
          className="size-12 items-center justify-center rounded-full active:bg-g-surface2"
        >
          <ArrowLeft size={24} color={G.text2} />
        </Pressable>
        <Text accessibilityRole="header" className="font-normal text-[22px] text-g-text">
          Account
        </Text>
      </View>

      {/* Zoals het accountblad van Google: grote foto of initialen, naam, e-mail, bedrijf. */}
      <View className="items-center gap-1 px-4 pt-6 pb-6">
        <View className="mb-3">
          <PersonAvatar name={me.data?.driver.name} size={80} />
        </View>
        <Text className="font-normal text-[22px] text-g-text">{name}</Text>
        {me.data?.driver.email ? (
          <Text className="font-normal text-base text-g-text2">{me.data.driver.email}</Text>
        ) : null}
        {me.data ? (
          <Text className="font-normal text-sm text-g-text2">{me.data.organisation.name}</Text>
        ) : null}
      </View>

      <View className="gap-4 border-t border-g-divider px-4 pt-4">
        {pending.length > 0 ? (
          <View className="flex-row gap-3 rounded-xl bg-g-yellow-tint px-4 py-3">
            <CloudOff size={20} color="#b06000" />
            <Text className="flex-1 font-normal text-sm text-g-text">
              {pending.length === 1
                ? '1 afmelding wacht nog op verbinding.'
                : `${pending.length} afmeldingen wachten nog op verbinding.`}{' '}
              Die blijven bewaard, ook als je uitlogt.
            </Text>
          </View>
        ) : null}

        <View className="gap-1">
          <Text
            nativeID="navigatie-app"
            accessibilityRole="header"
            className="px-2 font-medium text-sm text-g-text2"
          >
            Navigeren met
          </Text>
          <RadioGroup
            value={navApp}
            onValueChange={(value) => setNavApp(parseNavApp(value))}
            accessibilityLabelledBy="navigatie-app"
          >
            {NAV_APPS.map((app) => (
              <RadioGroup.Item
                key={app.value}
                value={app.value}
                accessibilityLabel={app.label}
                className="min-h-14 flex-row items-center gap-6 rounded-xl px-2 active:bg-g-surface2"
              >
                {({ isSelected }) => (
                  <>
                    {/* HeroUI tekent de rand standaard 0 px breed; zonder rand is "niet gekozen"
                        onzichtbaar. Grijs #80868b op wit haalt 3:1 (WCAG 1.4.11). */}
                    <Radio>
                      <Radio.Indicator
                        className={`border-2 ${isSelected ? 'border-g-blue' : 'border-g-field'}`}
                      />
                    </Radio>
                    <Text className="flex-1 font-normal text-base text-g-text">{app.label}</Text>
                  </>
                )}
              </RadioGroup.Item>
            ))}
          </RadioGroup>
        </View>

        <Pressable
          accessibilityRole="button"
          disabled={busy}
          onPress={() => {
            setBusy(true);
            void logout().finally(() => setBusy(false));
          }}
          className="min-h-14 flex-row items-center gap-6 rounded-xl px-2 active:bg-g-surface2"
        >
          <LogOut size={22} color={G.text2} />
          <Text className="font-normal text-base text-g-text">Uitloggen</Text>
        </Pressable>

        <Text className="pt-2 text-center font-normal text-xs text-g-text2">
          Qweon Chauffeur {config.appEnv === 'production' ? '' : `(${config.appEnv})`}
        </Text>
      </View>
    </SafeAreaView>
  );
}
