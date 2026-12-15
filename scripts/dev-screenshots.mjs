#!/usr/bin/env node
// Maakt schermafdrukken van inloggen en de werkplek (lokale ontwikkelomgeving).
// Vereist: npm run dev:api, npm run dev:web en data/dev/demo-login.json (niet in Git).
//   PLAYWRIGHT_CORE=/pad/naar/playwright-core node scripts/dev-screenshots.mjs
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_CORE ?? 'playwright-core');
const base = process.env.WEB_URL ?? 'http://localhost:5180';
const out = path.join(root, '.gg', 'screenshots');
const credentials = JSON.parse(
  readFileSync(path.join(root, 'data', 'dev', 'demo-login.json'), 'utf8'),
);

async function shot(page, name) {
  await page.screenshot({ path: path.join(out, `${name}.png`) });
}

const browser = await chromium.launch({
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
try {
  for (const [label, viewport] of [
    ['desktop', { width: 1440, height: 900 }],
    ['mobiel', { width: 390, height: 844 }],
  ]) {
    const page = await browser.newPage({ viewport });
    await page.goto(`${base}/inloggen`);
    await page.getByRole('heading', { level: 1, name: 'Inloggen' }).waitFor();
    await shot(page, `10-inloggen-${label}`);

    await page.getByLabel('E-mailadres').fill(credentials.email);
    await page.getByLabel('Wachtwoord').fill(credentials.password);
    await page.getByRole('button', { name: 'Inloggen' }).click();
    await page.getByRole('heading', { level: 1, name: 'Dagplanning' }).waitFor();
    await page.waitForTimeout(2500); // kaarttegels laden
    await shot(page, `11-dagplanning-${label}`);

    await page
      .getByRole('navigation', { name: 'Hoofdmenu' })
      .getByRole('link', { name: 'Opdrachten' })
      .click();
    await page.getByRole('heading', { level: 1, name: 'Opdrachten' }).waitFor();
    await shot(page, `12-opdrachten-${label}`);

    if (label === 'desktop') {
      await page.getByRole('button', { name: /^Account van/ }).click();
      await page.getByRole('dialog', { name: 'Account' }).waitFor();
      await shot(page, '13-accountmenu-desktop');
    } else {
      await page
        .getByRole('navigation', { name: 'Hoofdmenu' })
        .getByRole('link', { name: 'Account' })
        .click();
      await page.getByRole('heading', { level: 1, name: 'Account' }).waitFor();
      await shot(page, '13-account-mobiel');
    }
    await page.close();
  }
  console.log('Schermafdrukken opgeslagen in .gg/screenshots/');
} finally {
  await browser.close();
}
