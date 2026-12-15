// Bron: obytes/react-native-template-obytes, env.ts (MIT; zie NOTICE). Aangepast: gewone JavaScript
// (Expo laadt app.config.ts zonder andere TypeScript-bestanden te kunnen importeren), alleen de
// waarden die Qweon nodig heeft, en de API-URL moet https zijn behalve lokaal op de emulator.
const { z } = require('zod');

const packageJSON = require('./package.json');

const APP_ENVS = ['development', 'preview', 'production'];

// Lokale ontwikkeling via adb reverse (http is daar toegestaan).
const LOCAL_HOSTS = new Set(['10.0.2.2', 'localhost', '127.0.0.1']);

const apiUrl = z
  .string()
  .url()
  .refine((value) => {
    // `.url()` heeft een ongeldige URL al gemeld; hier alleen nog het schema controleren.
    if (!URL.canParse(value)) return true;
    const url = new URL(value);
    return url.protocol === 'https:' || LOCAL_HOSTS.has(url.hostname);
  }, 'QWEON_API_URL moet https zijn (alleen lokaal mag http).')
  .transform((value) => value.replace(/\/+$/, ''));

const envSchema = z.object({
  APP_ENV: z.enum(APP_ENVS),
  NAME: z.string().min(1),
  PACKAGE: z.string().regex(/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/),
  SCHEME: z.string().min(1),
  VERSION: z.string().min(1),
  API_URL: apiUrl,
});

// App-ID en naam (D5, 25-09-2026): voorlopig een testbuild. De echte ID wordt vóór de Play Store
// gekozen en kan daarna nooit meer veranderen.
const PACKAGE = 'nl.qweon.chauffeur.dev';
const NAME = 'Qweon Chauffeur (test)';

/**
 * Leest en controleert de configuratie; faalt hard zodat een build nooit zonder geldig API-adres
 * gemaakt wordt.
 * @param {Record<string, string | undefined>} [source] standaard process.env
 */
function loadEnv(source) {
  const env = source ?? process.env;
  const appEnv = env.EXPO_PUBLIC_APP_ENV ?? 'development';
  const parsed = envSchema.safeParse({
    APP_ENV: appEnv,
    NAME,
    PACKAGE,
    SCHEME: 'qweon-chauffeur',
    VERSION: packageJSON.version,
    // Lokaal: `adb reverse tcp:8100 tcp:8100` stuurt localhost op de emulator naar de laptop, zodat
    // de API alleen op 127.0.0.1 hoeft te luisteren (niet zichtbaar op het wifi-netwerk).
    API_URL: env.QWEON_API_URL ?? (appEnv === 'development' ? 'http://localhost:8100' : ''),
  });
  if (!parsed.success) {
    const fields = parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`);
    throw new Error(`Ongeldige configuratie voor ${appEnv}:\n${fields.join('\n')}`);
  }
  return parsed.data;
}

module.exports = { loadEnv };
