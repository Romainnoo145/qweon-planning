#!/usr/bin/env node
// Maakt lokale ontwikkelconfiguratie in data/dev/ (buiten Git), met willekeurige wachtwoorden.
// Bestaande waarden blijven behouden; het script print geen geheimen.
import { randomBytes } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dir = path.join(root, 'data', 'dev');
mkdirSync(dir, { recursive: true, mode: 0o700 });

function readEnv(file) {
  if (!existsSync(file)) return {};
  return Object.fromEntries(
    readFileSync(file, 'utf8')
      .split('\n')
      .filter((line) => line.includes('=') && !line.startsWith('#'))
      .map((line) => [line.slice(0, line.indexOf('=')), line.slice(line.indexOf('=') + 1)]),
  );
}

function writeEnv(file, values) {
  const body = Object.entries(values)
    .map(([key, value]) => `${key}=${value}`)
    .join('\n');
  writeFileSync(file, `${body}\n`, { mode: 0o600 });
  chmodSync(file, 0o600);
}

const postgresFile = path.join(dir, 'postgres.env');
const apiFile = path.join(dir, 'api.env');
const postgres = readEnv(postgresFile);
const password = postgres.POSTGRES_PASSWORD || randomBytes(24).toString('hex');

writeEnv(postgresFile, {
  POSTGRES_USER: 'qweon',
  POSTGRES_PASSWORD: password,
  POSTGRES_DB: 'qweon',
});

const base = `postgresql+asyncpg://qweon:${password}@127.0.0.1:5436`;
const api = readEnv(apiFile);
writeEnv(apiFile, {
  APP_ENV: 'development',
  DATABASE_URL: `${base}/qweon`,
  TEST_DATABASE_URL: `${base}/qweon_test`,
  WEB_BASE_URL: 'http://localhost:5180',
  MAIL_MODE: 'log',
  MAIL_FROM: 'Qweon <noreply@qweon.invalid>',
  ...Object.fromEntries(
    Object.entries(api).filter(
      ([key]) => !['DATABASE_URL', 'TEST_DATABASE_URL', 'APP_ENV'].includes(key),
    ),
  ),
});

console.log(`Ontwikkelconfiguratie klaar in ${path.relative(root, dir)}/ (postgres.env, api.env).`);
