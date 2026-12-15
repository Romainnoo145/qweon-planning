// Desktop only; migrations, seed and reset remain explicit operator commands.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseEnv } from 'node:util';
import { fileURLToPath } from 'node:url';
import { assertPortsFree, createServices, waitFor } from '../lib/processes.mjs';

if (process.argv.includes('--help')) {
  console.log('QWEON_DEMO_ENV_FILE=/private/local-demo.env npm run demo:belgie');
  console.log(
    'Requires an initialized local qweon_demo_ database and OSRM/VROOM on 5002/3302. Never seeds, resets or starts mobile.',
  );
  process.exit(0);
}
const root = fileURLToPath(new URL('../../', import.meta.url));
const envFile = process.env.QWEON_DEMO_ENV_FILE;
if (!envFile)
  throw new Error('QWEON_DEMO_ENV_FILE ontbreekt. Zie docs/operations/belgie-hosting.md.');
const values = parseEnv(readFileSync(envFile, 'utf8'));
const database = new URL(
  (values.QWEON_DATABASE_URL ?? values.DATABASE_URL ?? '').replace(
    'postgresql+asyncpg:',
    'postgresql:',
  ),
);
if (
  !['localhost', '127.0.0.1', '[::1]'].includes(database.hostname) ||
  !database.pathname.startsWith('/qweon_demo_') ||
  database.pathname.slice(1) !== values.DEMO_DATABASE_NAME ||
  !values.DEMO_ORGANISATION_ID
)
  throw new Error(
    'Launcher vereist een lokale, exact overeenkomende qweon_demo_ database en demo-organisatie.',
  );
await assertPortsFree({ web: 5382, api: 8382, planner: 3102 });
await waitFor('OSRM', 'http://127.0.0.1:5002/nearest/v1/driving/3.253098,50.921337?number=1', 5000);
await waitFor('VROOM', 'http://127.0.0.1:3302/health', 5000);
const services = createServices();
const env = {
  ...process.env,
  ...values,
  QWEON_ENV_FILE: resolve(envFile),
  APP_ENV: 'development',
  DEMO_ENABLED: 'true',
  MAIL_MODE: 'capture',
  WEB_BASE_URL: 'http://127.0.0.1:5382',
  PLANNER_URL: 'http://127.0.0.1:3102',
  QWEON_PLANNER_URL: 'http://127.0.0.1:3102',
};
const start = (name, command, args, options) => {
  const child = services.start(name, command, args, options);
  child.once('error', () => {
    console.error(`${name} kon niet starten.`);
    services.stopAll();
    process.exitCode = 1;
  });
  child.once('exit', () => services.stopAll());
};
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => services.stopAll());
try {
  start('planner', process.execPath, ['src/server.ts'], {
    cwd: resolve(root, 'services/qweon-planner'),
    env: {
      ...env,
      HOST: '127.0.0.1',
      PORT: '3102',
      OSRM_URL: 'http://127.0.0.1:5002',
      VROOM_URL: 'http://127.0.0.1:3302',
      GEOCODE_CACHE_PATH: ':memory:',
    },
  });
  await waitFor('planner', 'http://127.0.0.1:3102/health');
  start(
    'api',
    process.env.QWEON_PYTHON ?? resolve(root, 'apps/api/.venv/bin/python'),
    [
      '-m',
      'uvicorn',
      'qweon.main:create_app',
      '--factory',
      '--host',
      '127.0.0.1',
      '--port',
      '8382',
    ],
    { cwd: resolve(root, 'apps/api'), env },
  );
  await waitFor('api', 'http://127.0.0.1:8382/health');
  start(
    'web',
    process.execPath,
    [
      resolve(root, 'node_modules/vite/bin/vite.js'),
      '--config',
      'apps/web/vite.config.ts',
      'apps/web',
      '--host',
      '127.0.0.1',
      '--port',
      '5382',
    ],
    { cwd: root, env: { ...env, QWEON_API_URL: 'http://127.0.0.1:8382' } },
  );
  await waitFor('web', 'http://127.0.0.1:5382');
  console.log('België-desktopdemo: http://127.0.0.1:5382 — bestaande gegevens behouden.');
} catch (error) {
  services.stopAll();
  throw error;
}
