// Bron: obytes/react-native-template-obytes, app.config.ts (MIT; zie NOTICE). Aangepast: Qweon-naam,
// alleen Android, API-adres via `extra`, Google-stijl (systeemletter Roboto, wit), licht thema.
import type { ConfigContext, ExpoConfig } from 'expo/config';

// eslint-disable-next-line @typescript-eslint/no-require-imports -- Expo laadt dit bestand als CommonJS.
const { loadEnv } = require('./env.js') as typeof import('./env.js');

const env = loadEnv();

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: env.NAME,
  slug: 'qweon-chauffeur',
  scheme: env.SCHEME,
  version: env.VERSION,
  orientation: 'portrait',
  icon: './assets/icon.png',
  userInterfaceStyle: 'light',
  assetBundlePatterns: ['**/*'],
  android: {
    package: env.PACKAGE,
    adaptiveIcon: {
      foregroundImage: './assets/adaptive-icon.png',
      backgroundColor: '#ffffff',
    },
    // Geen internet-wachtwoorden of reservekopieën van de sessie naar Google Drive.
    allowBackup: false,
    permissions: [],
    blockedPermissions: [
      'android.permission.RECORD_AUDIO',
      'android.permission.READ_EXTERNAL_STORAGE',
      'android.permission.WRITE_EXTERNAL_STORAGE',
      'android.permission.SYSTEM_ALERT_WINDOW',
    ],
  },
  plugins: [
    'expo-router',
    'expo-secure-store',
    [
      'expo-splash-screen',
      {
        backgroundColor: '#ffffff',
        image: './assets/splash-icon.png',
        imageWidth: 120,
      },
    ],
    [
      'expo-build-properties',
      {
        android: {
          // http alleen naar de laptop vanaf de emulator; zie network_security_config.
          usesCleartextTraffic: env.APP_ENV === 'development',
        },
      },
    ],
    '@maplibre/maplibre-react-native',
    './plugins/withReleaseSigning',
  ],
  experiments: {
    typedRoutes: false,
  },
  extra: {
    apiUrl: env.API_URL,
    appEnv: env.APP_ENV,
  },
});
