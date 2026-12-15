// Start een complete, verse Qweon-demo en laat hem draaien tot Ctrl+C.
//
//   npm run demo
//
// Maakt de database `qweon_demo` opnieuw aan (naast de dev-database, die blijft ongemoeid), start
// api, plandienst, web en een mailvanger op eigen poorten, en vult een verzonnen koeriersbedrijf
// met 8 busjes: vandaag een vrijgegeven planning met voortgang, morgen 32 opdrachten om live in te
// plannen. Opnieuw starten zet alles terug naar dit beginpunt.
//
// Is er een Android-toestel of emulator aangesloten (start die met scripts/demo/phone.sh), dan
// wijst de chauffeursapp (dev-build, die http://localhost:8100 gebruikt) via `adb reverse` naar de
// demo-API, en start en logt de demo de app zelf in als Henk.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { randomInt } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { assertPortsFree, createServices, run, waitFor } from '../lib/processes.mjs';
import { PHOTOS } from './data.mjs';
import { seed } from './seed.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const PORTS = { api: 8300, planner: 3400, web: 5300, smtp: 2535, mailHttp: 2536 };
const PY = path.join(root, 'apps/api/.venv/bin/python');
const OUT = path.join(root, 'data/demo');
const ADB = process.env.ADB ?? path.join(process.env.HOME ?? '', 'Android/Sdk/platform-tools/adb');
const WEB_URL = `http://localhost:${PORTS.web}`;

const { start, stopAll } = createServices();
const log = (message) => process.stdout.write(`[demo] ${message}\n`);

function demoDatabaseUrl() {
  const file = path.join(root, 'data/dev/api.env');
  if (!existsSync(file)) throw new Error('data/dev/api.env ontbreekt; draai npm run dev:prepare');
  const line = readFileSync(file, 'utf8')
    .split('\n')
    .find((entry) => entry.startsWith('DATABASE_URL='));
  if (!line) throw new Error('DATABASE_URL ontbreekt in data/dev/api.env');
  const url = new URL(
    line.slice('DATABASE_URL='.length).replace('postgresql+asyncpg', 'postgresql'),
  );
  url.pathname = '/qweon_demo';
  return url.toString().replace('postgresql', 'postgresql+asyncpg');
}

/** Zelfde wachtwoord als de vorige keer, zodat de browser het onthoudt; anders een nieuw. */
function demoPassword() {
  if (process.env.DEMO_PASSWORD) return process.env.DEMO_PASSWORD;
  try {
    const saved = JSON.parse(readFileSync(path.join(OUT, 'logins.json'), 'utf8')).password;
    if (typeof saved === 'string' && saved.length >= 12) return saved;
  } catch {
    // Eerste keer.
  }
  const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789';
  const group = () =>
    Array.from({ length: 4 }, () => alphabet[randomInt(alphabet.length)]).join('');
  return ['demo', group(), group()].join('-');
}

function adb(args) {
  return spawnSync(ADB, args, { encoding: 'utf8' });
}

function androidDevice() {
  if (!existsSync(ADB)) return false;
  return adb(['devices'])
    .stdout.split('\n')
    .slice(1)
    .some((line) => /\tdevice$/.test(line));
}

const APP = 'nl.qweon.chauffeur.dev';
// Debug-build van de chauffeursapp (dev-client; de code komt van Metro). Maken: zie apps/driver.
const APK = path.join(root, 'apps/driver/android/app/build/outputs/apk/debug/app-debug.apk');
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Tekst en labels op het scherm, alleen van de chauffeursapp zelf. Staat er een andere app vooraan
 * (op de emulator kunnen ook andere apps staan), dan is het resultaat leeg: nooit in een andere app tikken.
 */
function screenText() {
  adb(['shell', 'uiautomator', 'dump', '--compressed', '/sdcard/ui.xml']);
  const xml = adb(['shell', 'cat', '/sdcard/ui.xml']).stdout ?? '';
  return (xml.match(/<node[^>]*>/g) ?? [])
    .filter((node) => node.includes(`package="${APP}"`))
    .join('\n');
}

/**
 * Zorgt dat de chauffeursapp op het toestel staat. Een emulator die uit een oude opstartstand komt
 * kan hem kwijt zijn; dan installeren we de debug-build opnieuw.
 */
function ensureApp() {
  const installed = adb(['shell', 'pm', 'list', 'packages', APP]).stdout ?? '';
  if (installed.includes(`package:${APP}`)) return null;
  if (!existsSync(APK))
    return `chauffeursapp staat niet op de telefoon en ${path.relative(root, APK)} ontbreekt`;
  log('chauffeursapp installeren op de telefoon (ongeveer 20 seconden)');
  const result = adb(['install', '-r', APK]);
  return result.status === 0
    ? null
    : `installeren mislukt: ${(result.stderr || result.stdout).trim()}`;
}

/** Wacht tot de emulator klaar is met opstarten (na phone.sh kan dat een minuut duren). */
async function waitForBoot(timeoutMs = 180_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (adb(['shell', 'getprop', 'sys.boot_completed']).stdout?.trim() === '1') return true;
    await sleep(2000);
  }
  return false;
}

/** Tikt het midden van het eerste knooppunt van de chauffeursapp met deze tekst of dit label. */
function tapText(label) {
  const node = screenText()
    .split('\n')
    .find((line) => line.includes(`text="${label}"`) || line.includes(`content-desc="${label}"`));
  const bounds = node?.match(/bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/);
  if (!bounds) return false;
  const [x1, y1, x2, y2] = bounds.slice(1).map(Number);
  adb(['shell', 'input', 'tap', String((x1 + x2) / 2), String((y1 + y2) / 2)]);
  return true;
}

/**
 * Instellingen van het Expo-ontwikkelmenu, alleen van de ontwikkelversie: onboarding overslaan,
 * het menu niet bij elke start tonen en het zwevende "Tools"-knopje uit (dat ziet een echte
 * chauffeur nooit). `run-as` werkt omdat dit een debug-build is.
 */
function quietDevMenu() {
  const file = 'shared_prefs/expo.modules.devmenu.sharedpreferences.xml';
  const xml = [
    "<?xml version='1.0' encoding='utf-8' standalone='yes' ?>",
    '<map>',
    '  <boolean name="isOnboardingFinished" value="true" />',
    '  <boolean name="showsAtLaunch" value="false" />',
    '  <boolean name="showFab" value="false" />',
    '</map>',
  ].join('\n');
  spawnSync(ADB, ['shell', `run-as ${APP} sh -c 'mkdir -p shared_prefs && cat > ${file}'`], {
    input: xml,
  });
}

/**
 * Start de app opnieuw, direct op Metro (een net geïnstalleerde ontwikkelversie weet anders niet
 * waar de code staat), en logt in als de eerste chauffeur. Na een verse demo is de oude sessie op
 * de telefoon ongeldig; de app valt dan vanzelf terug op het inlogscherm.
 */
async function loginOnPhone(loginFile) {
  adb(['shell', 'am', 'force-stop', APP]);
  quietDevMenu();
  const metro = encodeURIComponent('http://localhost:8081');
  adb([
    'shell',
    'am',
    'start',
    '-a',
    'android.intent.action.VIEW',
    '-d',
    `'exp+qweon-chauffeur://expo-development-client/?url=${metro}'`,
    APP,
  ]);
  const deadline = Date.now() + 120_000;
  while (Date.now() < deadline) {
    await sleep(3000);
    const text = screenText();
    if (/content-desc="Account"/.test(text)) return 'al ingelogd';
    // Ontwikkelmenu toch open (bijvoorbeeld de eerste keer): wegtikken.
    if (tapText('Continue') || tapText('Close')) continue;
    if (/text="Inloggen"/.test(text) && /E-mailadres/.test(text)) {
      const result = spawnSync('bash', [path.join(root, 'scripts/demo/app-login.sh'), loginFile], {
        cwd: root,
        encoding: 'utf8',
      });
      if (result.status !== 0) return `inloggen mislukt: ${result.stderr.trim()}`;
      for (let i = 0; i < 20; i += 1) {
        await sleep(1500);
        if (/content-desc="Account"/.test(screenText())) return 'ingelogd';
      }
      return 'inloggen verstuurd, rit niet gezien';
    }
  }
  return 'app niet op tijd opgestart';
}

async function metroRunning() {
  try {
    // localhost: Metro luistert soms alleen op IPv6 (::1).
    return (await fetch('http://localhost:8081/status')).ok;
  } catch {
    return false;
  }
}

async function main() {
  await assertPortsFree(PORTS);
  log('Postgres, OSRM en VROOM starten (docker compose)');
  await run(
    'docker',
    ['compose', '-f', 'deployment/dev/compose.yaml', '--profile', 'routing', 'up', '-d', '--wait'],
    { cwd: root },
  );

  const databaseUrl = demoDatabaseUrl();
  const apiEnv = {
    ...process.env,
    QWEON_ENV_FILE: '',
    APP_ENV: 'development',
    DATABASE_URL: databaseUrl,
    WEB_BASE_URL: WEB_URL,
    QWEON_PLANNER_URL: `http://127.0.0.1:${PORTS.planner}`,
    MAIL_MODE: 'smtp',
    SMTP_HOST: '127.0.0.1',
    SMTP_PORT: String(PORTS.smtp),
    SMTP_STARTTLS: 'false',
    MAIL_FROM: 'Qweon demo <noreply@demo.example.com>',
    LOG_LEVEL: 'WARNING',
  };

  log('database qweon_demo opnieuw aanmaken en migreren');
  await run(PY, [path.join(root, 'scripts/demo/reset_db.py')], { cwd: root, env: apiEnv });
  await run(PY, ['-m', 'alembic', 'upgrade', 'head'], {
    cwd: path.join(root, 'apps/api'),
    env: apiEnv,
  });

  mkdirSync(OUT, { recursive: true, mode: 0o700 });
  start('mail', process.execPath, [path.join(root, 'e2e/support/mail-catcher.mjs')], {
    quiet: true,
    env: {
      ...process.env,
      MAIL_CATCHER_SMTP_PORT: String(PORTS.smtp),
      MAIL_CATCHER_HTTP_PORT: String(PORTS.mailHttp),
    },
  });
  start('plandienst', process.execPath, ['src/server.ts'], {
    quiet: true,
    cwd: path.join(root, 'services/qweon-planner'),
    env: {
      ...process.env,
      OSRM_URL: 'http://127.0.0.1:5001',
      VROOM_URL: 'http://127.0.0.1:3301',
      PORT: String(PORTS.planner),
      GEOCODE_CACHE_PATH: path.join(OUT, 'geocode.sqlite'),
    },
  });
  start(
    'api',
    PY,
    [
      '-m',
      'uvicorn',
      'qweon.main:create_app',
      '--factory',
      '--host',
      '127.0.0.1',
      '--port',
      String(PORTS.api),
      '--log-level',
      'warning',
    ],
    { cwd: path.join(root, 'apps/api'), env: apiEnv },
  );
  start(
    'web',
    process.execPath,
    [
      path.join(root, 'node_modules/vite/bin/vite.js'),
      '--port',
      String(PORTS.web),
      '--strictPort',
      '--host',
      'localhost',
    ],
    {
      quiet: true,
      cwd: path.join(root, 'apps/web'),
      env: {
        ...process.env,
        QWEON_API_URL: `http://127.0.0.1:${PORTS.api}`,
        VITE_QWEON_DEMO_PHOTOS: JSON.stringify(PHOTOS),
      },
    },
  );
  await Promise.all([
    waitFor('mail', `http://127.0.0.1:${PORTS.mailHttp}/health`),
    waitFor('plandienst', `http://127.0.0.1:${PORTS.planner}/health`),
    waitFor('api', `http://127.0.0.1:${PORTS.api}/health`),
    waitFor('web', `${WEB_URL}/`),
  ]);

  const password = demoPassword();
  const result = await seed({
    apiUrl: `http://127.0.0.1:${PORTS.api}`,
    mailUrl: `http://127.0.0.1:${PORTS.mailHttp}`,
    python: PY,
    apiDir: path.join(root, 'apps/api'),
    apiEnv,
    password,
    log,
  });

  // Chauffeurs krijgen hetzelfde demowachtwoord: dan blijft ook de app-login gelijk na herstarten.
  const drivers = result.appLogins.map((login) => login.email);
  await run(PY, [path.join(root, 'scripts/demo/set_driver_passwords.py'), ...drivers], {
    cwd: path.join(root, 'apps/api'),
    // Het script staat buiten apps/api; zonder PYTHONPATH vindt het de qweon-code niet.
    env: { ...apiEnv, DEMO_PASSWORD: password, PYTHONPATH: path.join(root, 'apps/api') },
  });
  const [henk] = result.appLogins;
  writeFileSync(path.join(OUT, 'logins.json'), JSON.stringify({ password }, null, 2), {
    mode: 0o600,
  });
  writeFileSync(
    path.join(OUT, 'driver-login.json'),
    JSON.stringify({ email: henk.email, password }),
    { mode: 0o600 },
  );
  const accounts = [
    ['Beheerder (alles, ook Beheer en Team)', 'sanne@demo.example.com'],
    ['Planner', 'mark@demo.example.com'],
    ['Platformbeheer (organisaties)', 'platform@demo.example.com'],
    ...result.appLogins.map((login) => [`Chauffeursapp: ${login.name}`, login.email]),
  ];
  writeFileSync(
    path.join(OUT, 'INLOGGEN.md'),
    [
      '# Inloggen in de Qweon-demo',
      '',
      `Web: ${WEB_URL}`,
      `Wachtwoord voor alle accounts: ${password}`,
      '',
      ...accounts.map(([role, email]) => `- ${role}: ${email}`),
      '',
      'Blijft gelijk na opnieuw starten van de demo.',
      '',
    ].join('\n'),
    { mode: 0o600 },
  );
  const importFile = path.join(OUT, 'extra-opdrachten.json');
  writeFileSync(importFile, `${JSON.stringify(result.extraImport, null, 2)}\n`);

  let phone = 'geen Android-toestel gevonden (start: bash scripts/demo/phone.sh)';
  if (androidDevice() && !(await waitForBoot())) {
    phone = 'emulator niet klaar met opstarten';
  } else if (androidDevice()) {
    adb(['reverse', 'tcp:8100', `tcp:${PORTS.api}`]);
    adb(['reverse', 'tcp:8081', 'tcp:8081']);
    // Demofoto's staan op de webserver van de demo; zo bereikt de telefoon die ook via localhost.
    adb(['reverse', `tcp:${PORTS.web}`, `tcp:${PORTS.web}`]);
    // Altijd een eigen Metro: alleen die bundelt de demofoto's mee (EXPO_PUBLIC_-waarden).
    if (await metroRunning()) {
      throw new Error(
        'Metro draait al op poort 8081 (buiten de demo). Stop die eerst; de demo start een eigen Metro.',
      );
    }
    start(
      'metro',
      'npx',
      ['expo', 'start', '--dev-client', '--port', '8081', '--host', 'localhost', '--clear'],
      {
        quiet: true,
        cwd: path.join(root, 'apps/driver'),
        env: {
          ...process.env,
          CI: '1',
          EXPO_PUBLIC_QWEON_DEMO_PHOTOS: JSON.stringify(PHOTOS),
          EXPO_PUBLIC_QWEON_DEMO_WEB: `http://localhost:${PORTS.web}`,
        },
      },
    );
    await waitFor('metro', 'http://localhost:8081/status', 120_000);
    const missing = ensureApp();
    if (missing) {
      phone = missing;
    } else {
      log('chauffeursapp starten en inloggen als Henk');
      phone = `${await loginOnPhone(path.join(OUT, 'driver-login.json'))} als ${henk.email}`;
    }
  }

  const line = (label, value) => process.stdout.write(`  ${label.padEnd(16)}${value}\n`);
  process.stdout.write(
    '\n  Qweon-demo draait. Stoppen met Ctrl+C; opnieuw starten zet alles terug.\n\n',
  );
  line('Web', WEB_URL);
  line('Wachtwoord', `${password}  (alle accounts, ook de chauffeurs)`);
  line('Beheerder', 'sanne@demo.example.com  (alles, ook Beheer en Team)');
  line('Planner', 'mark@demo.example.com');
  line('Platform', 'platform@demo.example.com  (organisaties)');
  line('Chauffeur', `${henk.email}  (app)`);
  line('Alles op papier', path.relative(root, path.join(OUT, 'INLOGGEN.md')));
  line('Chauffeursapp', phone);
  line('Live import', path.relative(root, importFile));
  line('Vandaag', `${result.today}: vrijgegeven, 3 busjes onderweg`);
  line('Morgen', `${result.tomorrow}: 32 opdrachten, 2 met adrescontrole`);
  process.stdout.write('\n');
}

function shutdown(code) {
  stopAll();
  if (androidDevice()) {
    adb(['reverse', 'tcp:8100', 'tcp:8100']);
    adb(['reverse', '--remove', `tcp:${PORTS.web}`]);
  }
  process.exit(code);
}

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));

main().catch((error) => {
  process.stderr.write(`[demo] ${error.message}\n`);
  shutdown(1);
});
