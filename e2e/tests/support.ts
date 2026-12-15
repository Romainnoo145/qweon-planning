// Hulpjes voor de e2e: platformbeheerder aanmaken via de CLI, uitnodigingslinks uit de
// SMTP-vanger halen, en een plandatum in Nederlandse tijd.
import { execFile } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const run = promisify(execFile);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

export function uniqueTag(): string {
  return Date.now().toString(36);
}

/** Morgen in Europe/Amsterdam als JJJJ-MM-DD (de chauffeurs-API accepteert vandaag ± 1 dag). */
export function tomorrow(): string {
  const next = new Date(Date.now() + 24 * 60 * 60 * 1000);
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Amsterdam' }).format(next);
}

/** Draait de beheer-CLI tegen de e2e-database; uitnodigingen gaan naar de SMTP-vanger. */
async function cli(args: string[]): Promise<void> {
  const python = process.env.E2E_PYTHON;
  const database = process.env.E2E_DATABASE_URL;
  if (!python || !database) {
    throw new Error('E2E_PYTHON en E2E_DATABASE_URL ontbreken: start via e2e/support/stack.mjs');
  }
  await run(python, ['-m', 'qweon.cli', ...args], {
    cwd: path.join(root, 'apps/api'),
    env: {
      ...process.env,
      QWEON_ENV_FILE: '',
      APP_ENV: 'development',
      DATABASE_URL: database,
      WEB_BASE_URL: process.env.E2E_BASE_URL ?? 'http://localhost:5280',
      MAIL_MODE: 'smtp',
      SMTP_HOST: '127.0.0.1',
      SMTP_PORT: process.env.E2E_SMTP_PORT ?? '2525',
      SMTP_STARTTLS: 'false',
      BCRYPT_ROUNDS: '4',
    },
  });
}

/** Maakt de eerste platformbeheerder aan met de CLI. */
export async function createPlatformAdmin(email: string): Promise<void> {
  await cli(['create-platform-admin', '--email', email, '--name', 'E2E Platform']);
}

/** Maakt een organisatie met beheerder aan met de CLI (voor tests die de UI niet nodig hebben). */
export async function createOrganisation(name: string, adminEmail: string): Promise<void> {
  await cli([
    'create-organisation',
    '--name',
    name,
    '--admin-email',
    adminEmail,
    '--admin-name',
    'Beheerder',
  ]);
}

/** Tekst van een e-mail uit de SMTP-vanger, met quoted-printable of base64 gedecodeerd. */
export function decodeMail(raw: string): string {
  const split = raw.search(/\r?\n\r?\n/);
  const headers = split === -1 ? '' : raw.slice(0, split);
  const body = split === -1 ? raw : raw.slice(split).trimStart();
  const encoding = /content-transfer-encoding:\s*([\w-]+)/i.exec(headers)?.[1]?.toLowerCase();
  if (encoding === 'base64')
    return Buffer.from(body.replace(/\s+/g, ''), 'base64').toString('utf8');
  if (encoding === 'quoted-printable') {
    const bytes = body
      .replace(/=\r?\n/g, '')
      .replace(/=([0-9A-F]{2})/gi, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)));
    return Buffer.from(bytes, 'latin1').toString('utf8');
  }
  return body;
}

/** Wacht op de nieuwste mail aan `email` met een link die `marker` bevat en geeft die link terug. */
export async function latestLink(
  email: string,
  marker: string,
  timeoutMs = 20_000,
): Promise<string> {
  const mailUrl = process.env.E2E_MAIL_URL ?? 'http://127.0.0.1:2526';
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const response = await fetch(`${mailUrl}/messages?to=${encodeURIComponent(email)}`);
    const messages = (await response.json()) as Array<{ raw: string }>;
    for (const message of messages.reverse()) {
      const link = decodeMail(message.raw)
        .match(/https?:\/\/\S+/g)
        ?.find((candidate) => candidate.includes(marker));
      if (link) return link;
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`Geen mail met ${marker} voor ${email} binnen ${timeoutMs / 1000} s`);
}
