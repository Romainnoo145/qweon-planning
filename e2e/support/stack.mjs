// Start een volledige, geïsoleerde Qweon-stack voor de e2e-test en ruimt hem daarna op.
//
//   node e2e/support/stack.mjs -- <commando> [argumenten]
//
// Maakt een verse database `qweon_e2e` (naast de dev-database, die blijft ongemoeid), zet de
// migraties erop en start api, plandienst, web (Vite) en een SMTP-vanger op eigen poorten. Daarna
// draait het commando (bijvoorbeeld de Playwright-test) met E2E_* in de omgeving, en stopt alles
// weer, ook bij een fout. OSRM en VROOM moeten al draaien (npm run dev:routing).
//
// Omgeving:
//   E2E_DATABASE_URL  basis-URL van Postgres (standaard uit data/dev/api.env, database vervangen)
//   OSRM_URL, VROOM_URL  standaard http://127.0.0.1:5001 en http://127.0.0.1:3301
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { createServices, run, waitFor } from '../../scripts/lib/processes.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const PORTS = { api: 8200, planner: 3200, web: 5280, smtp: 2525, mailHttp: 2526 };
const PY = path.join(root, 'apps/api/.venv/bin/python');

function devDatabaseUrl() {
  if (process.env.E2E_DATABASE_URL) return process.env.E2E_DATABASE_URL;
  const file = path.join(root, 'data/dev/api.env');
  if (!existsSync(file)) throw new Error('data/dev/api.env ontbreekt; draai npm run dev:prepare');
  const line = readFileSync(file, 'utf8')
    .split('\n')
    .find((entry) => entry.startsWith('DATABASE_URL='));
  if (!line) throw new Error('DATABASE_URL ontbreekt in data/dev/api.env');
  const url = new URL(
    line.slice('DATABASE_URL='.length).replace('postgresql+asyncpg', 'postgresql'),
  );
  url.pathname = '/qweon_e2e';
  return url.toString().replace('postgresql', 'postgresql+asyncpg');
}

const { start, stopAll } = createServices();

async function main() {
  const separator = process.argv.indexOf('--');
  const [command, ...args] = separator === -1 ? [] : process.argv.slice(separator + 1);
  if (!command) throw new Error('Gebruik: node e2e/support/stack.mjs -- <commando> [argumenten]');

  const osrm = process.env.OSRM_URL ?? 'http://127.0.0.1:5001';
  const vroom = process.env.VROOM_URL ?? 'http://127.0.0.1:3301';
  await waitFor('OSRM', `${osrm}/nearest/v1/driving/5.12,52.09`, 5_000).catch(() => {
    throw new Error(`OSRM niet bereikbaar op ${osrm}; start npm run dev:routing`);
  });

  const databaseUrl = devDatabaseUrl();
  const apiEnv = {
    ...process.env,
    QWEON_ENV_FILE: '',
    APP_ENV: 'development',
    DATABASE_URL: databaseUrl,
    WEB_BASE_URL: `http://localhost:${PORTS.web}`,
    QWEON_PLANNER_URL: `http://127.0.0.1:${PORTS.planner}`,
    MAIL_MODE: 'smtp',
    SMTP_HOST: '127.0.0.1',
    SMTP_PORT: String(PORTS.smtp),
    SMTP_STARTTLS: 'false',
    MAIL_FROM: 'Qweon e2e <noreply@qweon.invalid>',
    BCRYPT_ROUNDS: '4',
    LOG_LEVEL: 'WARNING',
  };

  process.stdout.write('[stack] database qweon_e2e opnieuw aanmaken en migreren\n');
  await run(PY, ['-m', 'e2e_db'], {
    cwd: path.join(root, 'e2e/support'),
    env: { ...apiEnv, PYTHONPATH: path.join(root, 'apps/api') },
  });
  await run(PY, ['-m', 'alembic', 'upgrade', 'head'], {
    cwd: path.join(root, 'apps/api'),
    env: apiEnv,
  });

  start('mail', process.execPath, [path.join(root, 'e2e/support/mail-catcher.mjs')], {
    env: {
      ...process.env,
      MAIL_CATCHER_SMTP_PORT: String(PORTS.smtp),
      MAIL_CATCHER_HTTP_PORT: String(PORTS.mailHttp),
    },
  });
  start('planner', process.execPath, ['src/server.ts'], {
    cwd: path.join(root, 'services/qweon-planner'),
    env: {
      ...process.env,
      OSRM_URL: osrm,
      VROOM_URL: vroom,
      PORT: String(PORTS.planner),
      GEOCODE_CACHE_PATH: ':memory:',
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
      cwd: path.join(root, 'apps/web'),
      env: { ...process.env, QWEON_API_URL: `http://127.0.0.1:${PORTS.api}` },
    },
  );

  await Promise.all([
    waitFor('mail', `http://127.0.0.1:${PORTS.mailHttp}/health`),
    waitFor('plandienst', `http://127.0.0.1:${PORTS.planner}/health`),
    waitFor('api', `http://127.0.0.1:${PORTS.api}/health`),
    waitFor('web', `http://localhost:${PORTS.web}/`),
  ]);
  process.stdout.write('[stack] alles draait\n');

  await run(command, args, {
    cwd: root,
    env: {
      ...process.env,
      E2E_BASE_URL: `http://localhost:${PORTS.web}`,
      E2E_API_URL: `http://127.0.0.1:${PORTS.api}`,
      E2E_MAIL_URL: `http://127.0.0.1:${PORTS.mailHttp}`,
      E2E_DATABASE_URL: databaseUrl,
      E2E_PYTHON: PY,
      E2E_SMTP_PORT: String(PORTS.smtp),
    },
  });
}

process.on('SIGINT', () => {
  stopAll();
  process.exit(130);
});

main()
  .then(() => {
    stopAll();
    process.exit(0);
  })
  .catch((error) => {
    process.stderr.write(`[stack] ${error.message}\n`);
    stopAll();
    process.exit(1);
  });
