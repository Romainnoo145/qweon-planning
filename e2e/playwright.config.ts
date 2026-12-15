// Playwright-configuratie voor de e2e van de hoofdstroom (taak 13). De stack start via
// e2e/support/stack.mjs (lokaal en in CI); tegen staging: E2E_BASE_URL en E2E_API_URL zetten en
// alleen `npx playwright test -c e2e/playwright.config.ts` draaien.
import { defineConfig, devices } from '@playwright/test';

const baseURL = process.env.E2E_BASE_URL ?? 'http://localhost:5280';

export default defineConfig({
  testDir: './tests',
  // De hoofdstroom bouwt op zichzelf voort (organisatie, busjes, opdrachten, rit): één worker.
  fullyParallel: false,
  workers: 1,
  timeout: 180_000,
  expect: { timeout: 15_000 },
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  outputDir: '../test-results/e2e',
  use: {
    baseURL,
    locale: 'nl-NL',
    timezoneId: 'Europe/Amsterdam',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    // WebGL voor de kaart in headless Chromium.
    launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] },
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } },
    },
  ],
});
