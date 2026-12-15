// Inloggen voor chauffeurs, zoals het Google-inlogscherm: wit, merkteken, titel in het midden,
// omlijnde velden met blauwe focusrand, blauwe knop rechtsonder. HeroUI Native TextField/Button
// (Apache-2.0); groot en eenvoudig, want het wordt vaak met handschoenen of in de cabine gedaan. Eén foutmelding voor alle mislukte
// pogingen (de API zegt bewust niet of het e-mailadres bestaat).
import { Button, FieldError, Input, Label, TextField } from 'heroui-native';
import { useState } from 'react';
import { Image, KeyboardAvoidingView, Platform, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from '@/components/SafeAreaView';

import qweonMark from '../../assets/qweon-mark.png';
import { useApp } from '@/features/app/hooks';
import { ApiError, NetworkError } from '@/lib/api-client';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Zichtbare rand zoals de web-app (3,1:1, WCAG 1.4.11). HeroUI heeft standaard geen rand; de
// themavariabele wordt door Uniwind niet overgenomen, dus de rand staat hier op het veld zelf.
const FIELD =
  'h-14 rounded-md border border-g-field bg-white text-base focus:border-2 focus:border-g-blue';

function messageFor(error: unknown): string {
  if (error instanceof NetworkError)
    return 'Geen verbinding. Controleer je internet en probeer opnieuw.';
  if (error instanceof ApiError && error.status === 429) {
    return 'Te veel pogingen. Wacht een paar minuten en probeer het dan opnieuw.';
  }
  if (error instanceof ApiError && error.status === 401) {
    return 'E-mailadres of wachtwoord klopt niet, of je hebt geen toegang tot de app. Vraag de planner om hulp.';
  }
  return 'Inloggen lukt nu niet. Probeer het over een paar minuten opnieuw.';
}

export default function LoginScreen() {
  const { login } = useApp();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [touched, setTouched] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const emailInvalid = touched && !EMAIL.test(email.trim());
  const passwordInvalid = touched && password.length === 0;

  async function submit() {
    setTouched(true);
    setError(null);
    if (!EMAIL.test(email.trim()) || password.length === 0) return;
    setPending(true);
    try {
      await login(email, password);
    } catch (caught) {
      setError(messageFor(caught));
    } finally {
      setPending(false);
    }
  }

  return (
    <SafeAreaView className="flex-1 bg-white">
      <KeyboardAvoidingView
        className="flex-1"
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerClassName="flex-grow justify-center px-6 py-10"
          keyboardShouldPersistTaps="handled"
        >
          <View className="gap-8">
            <View className="items-center gap-4">
              <Image
                source={qweonMark}
                accessibilityIgnoresInvertColors
                className="size-12"
                resizeMode="contain"
                accessible={false}
              />
              <View className="items-center gap-2">
                <Text accessibilityRole="header" className="font-normal text-2xl text-g-text">
                  Inloggen
                </Text>
                <Text className="text-center font-normal text-base text-g-text">
                  Met het e-mailadres en wachtwoord die je van de planner hebt gekregen.
                </Text>
              </View>
            </View>

            <View className="gap-5">
              <TextField isRequired isInvalid={emailInvalid}>
                <Label>E-mailadres</Label>
                <Input
                  className={FIELD}
                  value={email}
                  onChangeText={setEmail}
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoComplete="email"
                  keyboardType="email-address"
                  textContentType="username"
                  returnKeyType="next"
                  placeholder="naam@bedrijf.nl"
                />
                <FieldError>Vul een geldig e-mailadres in.</FieldError>
              </TextField>

              <TextField isRequired isInvalid={passwordInvalid}>
                <Label>Wachtwoord</Label>
                <Input
                  className={FIELD}
                  value={password}
                  onChangeText={setPassword}
                  secureTextEntry
                  autoComplete="current-password"
                  textContentType="password"
                  returnKeyType="go"
                  onSubmitEditing={() => void submit()}
                />
                <FieldError>Vul je wachtwoord in.</FieldError>
              </TextField>

              {error ? (
                <View
                  accessibilityLiveRegion="assertive"
                  accessibilityRole="alert"
                  className="rounded-lg bg-[#fce8e6] px-4 py-3"
                >
                  <Text className="font-normal text-sm text-[#c5221f]">{error}</Text>
                </View>
              ) : null}

              <View className="flex-row justify-end pt-4">
                <Button
                  size="lg"
                  className="min-w-32"
                  onPress={() => void submit()}
                  isDisabled={pending}
                >
                  <Button.Label className="text-white">
                    {pending ? 'Bezig met inloggen' : 'Inloggen'}
                  </Button.Label>
                </Button>
              </View>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
