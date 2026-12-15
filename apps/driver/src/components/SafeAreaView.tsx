// SafeAreaView met `className`. Uniwind geeft `className` alleen aan de eigen React Native-
// componenten; zonder deze omhulling negeert react-native-safe-area-context `flex-1` en krijgt het
// scherm hoogte 0 (de typen accepteren `className` wel, omdat ze ViewProps uitbreiden).
import { SafeAreaView as NativeSafeAreaView } from 'react-native-safe-area-context';
import { withUniwind } from 'uniwind';

export const SafeAreaView = withUniwind(NativeSafeAreaView);
