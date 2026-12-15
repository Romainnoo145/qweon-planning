import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const data = fileURLToPath(new URL('../data/fleetbase/', import.meta.url));
mkdirSync(data, { recursive: true, mode: 0o700 });
const credentialsPath = path.join(data, 'local-account.json');
const sessionPath = path.join(data, 'local-session.json');
if (existsSync(sessionPath)) {
  console.log('Local onboarding already completed; existing access preserved.');
  process.exit(0);
}
const account = existsSync(credentialsPath) ? JSON.parse(readFileSync(credentialsPath, 'utf8')) : {
  name: 'Qweon Beheerder', email: 'beheerder@qweon.invalid', phone: '+999000000001',
  organization_name: 'Qweon Transport', timezone: 'Europe/Amsterdam',
  password: `Qw!7${randomBytes(24).toString('base64url')}`,
};
if (!existsSync(credentialsPath)) writeFileSync(credentialsPath, JSON.stringify(account, null, 2) + '\n', { mode: 0o600 });
const preflight = await fetch('http://localhost:8000/int/v1/onboard/should-onboard', { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(15_000) });
if (!preflight.ok) throw new Error(`Installation preflight failed (${preflight.status}).`);
const { should_onboard } = await preflight.json();
if (typeof should_onboard !== 'boolean') throw new Error('Unexpected installation preflight response.');
const endpoint = should_onboard ? 'onboard/create-account' : 'auth/login';
const body = should_onboard ? { ...account, password_confirmation: account.password } : { identity: account.email, password: account.password, remember: false };
const response = await fetch(`http://localhost:8000/int/v1/${endpoint}`, {
  method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
  body: JSON.stringify(body),
  signal: AbortSignal.timeout(120_000),
});
const result = await response.json();
if (!response.ok || !result.token) throw new Error(`Local account setup failed (${response.status}): ${JSON.stringify(result.errors || result.error || result.message || 'No authentication token returned')}`);
writeFileSync(sessionPath, JSON.stringify(result, null, 2) + '\n', { mode: 0o600 });
console.log(`Local organization created. Access saved to ${credentialsPath}; credentials not printed.`);
