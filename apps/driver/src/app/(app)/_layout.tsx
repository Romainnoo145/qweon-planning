import { Stack } from 'expo-router';

export default function SignedInLayout() {
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="index" />
      <Stack.Screen
        name="stop/[id]"
        options={{ presentation: 'modal', animation: 'slide_from_bottom' }}
      />
      <Stack.Screen name="account" options={{ animation: 'slide_from_right' }} />
    </Stack>
  );
}
