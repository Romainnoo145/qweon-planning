// Wortel van de app. Opbouw naar heroui-inc/heroui-native example/src/app/_layout.tsx (Apache-2.0;
// zie NOTICE): gebaren, veilige randen, HeroUI-provider, dan de navigatie. Wie niet is ingelogd,
// ziet alleen het inlogscherm.
import '../../global.css';

import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { HeroUINativeProvider } from 'heroui-native';
import { useEffect } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { AppProvider } from '@/features/app/AppProvider';
import { useApp } from '@/features/app/hooks';

void SplashScreen.preventAutoHideAsync();

function Navigation() {
  const { auth } = useApp();
  // Letter is Roboto, de systeemletter van Android (Google-stijl): er hoeft niets te laden.
  const ready = auth !== 'loading';

  useEffect(() => {
    if (ready) void SplashScreen.hideAsync();
  }, [ready]);

  if (!ready) return null;

  return (
    <Stack screenOptions={{ headerShown: false, animation: 'fade' }}>
      <Stack.Protected guard={auth === 'signed-in'}>
        <Stack.Screen name="(app)" />
      </Stack.Protected>
      <Stack.Protected guard={auth === 'signed-out'}>
        <Stack.Screen name="inloggen" />
      </Stack.Protected>
    </Stack>
  );
}

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <HeroUINativeProvider config={{ textProps: { maxFontSizeMultiplier: 1.6 } }}>
          <AppProvider>
            <StatusBar style="dark" />
            <Navigation />
          </AppProvider>
        </HeroUINativeProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
