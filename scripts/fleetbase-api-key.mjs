import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const data = fileURLToPath(new URL('../data/fleetbase/', import.meta.url));
const keyFile = `${data}api-key.txt`;
if (existsSync(keyFile)) {
  console.log('Existing local API-key retained.');
  process.exit(0);
}
const { token } = JSON.parse(readFileSync(`${data}local-session.json`, 'utf8'));
if (!token) throw new Error('Onboard the local installation first.');
const headers = { Authorization: `Bearer ${token}`, Accept: 'application/json', 'Content-Type': 'application/json' };
const base = 'http://localhost:8000/int/v1/api-credentials';
const listing = await fetch(base, { headers, signal: AbortSignal.timeout(20_000) });
if (!listing.ok) throw new Error(`API-key listing failed (${listing.status}).`);
const list = await listing.json();
let credential = (list.api_credentials || []).find((item) => item.name === 'Qweon lokale import' && !item.test_mode);
if (!credential) {
  const response = await fetch(base, { method: 'POST', headers, signal: AbortSignal.timeout(30_000), body: JSON.stringify({ apiCredential: { name: 'Qweon lokale import', test_mode: false, expires_at: null } }) });
  if (!response.ok) throw new Error(`API-key creation failed (${response.status}).`);
  const result = await response.json();
  credential = result.api_credential;
}
if (!credential?.key?.startsWith('flb_live_')) throw new Error('Expected a live local organization credential.');
writeFileSync(keyFile, credential.key + '\n', { mode: 0o600 });
console.log('Local organization API-key saved privately; credential not printed.');
