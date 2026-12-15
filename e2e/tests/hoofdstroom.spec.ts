// Hoofdstroom van Qweon van begin tot eind (taak 13), tegen een echte stack:
//   platformbeheer maakt een organisatie en nodigt een beheerder uit; de beheerder activeert het
//   account en maakt adresboek, busjes en een chauffeur met app-toegang; de planner importeert
//   JSON en corrigeert een adres; berekent een voorstel, verschuift een stop, kiest de chauffeur
//   en geeft vrij; de chauffeur meldt via de chauffeurs-API stops af; de planner ziet de voortgang.
// Alles via de echte web-app, behalve de chauffeur (native app, niet in een browser te draaien).
// Geen internet nodig: coördinaten staan in de import en het te corrigeren adres is buitenlands,
// dat de plandienst zelf weigert zonder PDOK te vragen.
import { expect, type Page, test } from '@playwright/test';

import { createPlatformAdmin, latestLink, tomorrow, uniqueTag } from './support';

const API = process.env.E2E_API_URL ?? 'http://127.0.0.1:8200';
const PASSWORD = 'e2e-Wachtwoord-2026!';

const tag = uniqueTag();
const platformEmail = `platform-${tag}@e2e.example.com`;
const adminEmail = `beheer-${tag}@e2e.example.com`;
const driverEmail = `chauffeur-${tag}@e2e.example.com`;
const organisation = `E2E Transport ${tag}`;
const day = tomorrow();
let driverPassword = '';

async function activate(page: Page, email: string, name: string) {
  const link = await latestLink(email, '/uitnodiging#token=');
  await page.goto(link);
  await page.getByLabel('Naam').fill(name);
  await page.getByLabel('Nieuw wachtwoord').fill(PASSWORD);
  await page.getByLabel('Herhaal wachtwoord').fill(PASSWORD);
  await page.getByRole('button', { name: 'Account activeren' }).click();
  await expect(page.getByRole('status')).toContainText('Je account is klaar');
  await signIn(page, email);
}

async function signIn(page: Page, email: string) {
  await page.goto('/inloggen');
  await page.getByLabel('E-mailadres').fill(email);
  await page.getByLabel('Wachtwoord').fill(PASSWORD);
  await page.getByRole('button', { name: 'Inloggen' }).click();
  await expect(page).not.toHaveURL(/\/inloggen/);
}

async function openDialog(page: Page, name: string | RegExp) {
  const panel = page.getByRole('dialog', { name });
  await expect(panel).toBeVisible();
  return panel;
}

test.describe.configure({ mode: 'serial' });

test('platformbeheer maakt een organisatie en de beheerder activeert zijn account', async ({
  page,
}) => {
  await createPlatformAdmin(platformEmail);
  await activate(page, platformEmail, 'E2E Platform');
  await expect(page.getByRole('heading', { level: 1, name: 'Organisaties' })).toBeVisible();

  await page.getByRole('button', { name: 'Organisatie toevoegen' }).first().click();
  const form = await openDialog(page, 'Organisatie toevoegen');
  await form.getByRole('textbox', { name: 'Organisatienaam', exact: true }).fill(organisation);
  await form.getByRole('textbox', { name: 'Naam beheerder', exact: true }).fill('Els Beheer');
  await form.getByRole('textbox', { name: 'E-mail beheerder', exact: true }).fill(adminEmail);
  await form.getByRole('button', { name: 'Toevoegen' }).click();
  await expect(form).toBeHidden();
  await expect(page.getByText(organisation).first()).toBeVisible();

  await page.context().clearCookies();
  await activate(page, adminEmail, 'Els Beheer');
  await expect(page.getByRole('heading', { level: 1, name: 'Dagplanning' })).toBeVisible();
});

test('de beheerder richt adresboek, busjes en een chauffeur met app-toegang in', async ({
  page,
}) => {
  await signIn(page, adminEmail);

  await page.goto('/beheer?tab=adresboek');
  await page.getByRole('button', { name: 'Adres toevoegen' }).click();
  let form = await openDialog(page, 'Adres toevoegen');
  await form.getByRole('textbox', { name: 'Naam', exact: true }).fill('Depot Utrecht');
  await form
    .getByRole('textbox', { name: 'Adres', exact: true })
    .fill('Stationsplein 2, 3511 ED Utrecht');
  await form.getByRole('textbox', { name: 'Breedtegraad', exact: true }).fill('52.090181');
  await form.getByRole('textbox', { name: 'Lengtegraad', exact: true }).fill('5.110419');
  await form.getByRole('button', { name: 'Opslaan' }).click();
  await expect(form).toBeHidden();
  await expect(page.getByText('Depot Utrecht').first()).toBeVisible();

  await page.goto('/beheer?tab=chauffeurs');
  await page.getByRole('button', { name: 'Chauffeur toevoegen' }).click();
  form = await openDialog(page, 'Chauffeur toevoegen');
  await form.getByRole('textbox', { name: 'Naam', exact: true }).fill('Piet Rijder');
  await form.getByRole('textbox', { name: 'E-mailadres', exact: true }).fill(driverEmail);
  await form.getByRole('switch', { name: /App-toegang/ }).click();
  await form.getByRole('button', { name: 'Opslaan' }).click();
  // Het beginwachtwoord verschijnt één keer; de test gebruikt het voor de chauffeurs-API.
  const secret = await openDialog(page, 'Wachtwoord voor Piet Rijder');
  driverPassword = await secret.getByLabel(`Wachtwoord bij ${driverEmail}`).inputValue();
  expect(driverPassword.length).toBeGreaterThanOrEqual(12);
  await secret.getByRole('button', { name: 'Klaar' }).click();
  await expect(secret).toBeHidden();

  for (const name of ['Bus 1', 'Bus 2']) {
    await page.goto('/beheer?tab=busjes');
    await page.getByRole('button', { name: 'Busje toevoegen' }).click();
    form = await openDialog(page, 'Busje toevoegen');
    await form.getByRole('textbox', { name: 'Naam', exact: true }).fill(name);
    await form.getByRole('textbox', { name: 'Maximaal gewicht (kg)', exact: true }).fill('900');
    await form.getByRole('button', { name: 'Opslaan' }).click();
    await expect(form).toBeHidden();
  }
  await expect(page.getByText('Bus 2').first()).toBeVisible();
});

test('de planner importeert opdrachten en corrigeert een afgekeurd adres', async ({ page }) => {
  await signIn(page, adminEmail);
  await page.goto(`/opdrachten?datum=${day}`);
  await page.getByRole('button', { name: 'Importeren' }).first().click();
  const panel = await openDialog(page, 'Opdrachten importeren');
  const stops: Array<[string, number, number]> = [
    ['Oudegracht 40, Utrecht', 52.0907, 5.1214],
    ['Neude 11, Utrecht', 52.0927, 5.1189],
    ['Biltstraat 100, Utrecht', 52.096, 5.134],
    ['Kanaalweg 72, Utrecht', 52.077, 5.103],
    ['Vredenburg 40, Utrecht', 52.0925, 5.1147],
    ['Janskerkhof 3, Utrecht', 52.0936, 5.1225],
    ['Croeselaan 1, Utrecht', 52.086, 5.11],
  ];
  const orders = [0, 1, 2, 3].map((index) => {
    const [pickup, plat, plng] = stops[index]!;
    const [delivery, dlat, dlng] = stops[index + 3] ?? stops[0]!;
    return {
      id: `E2E-${tag}-${index + 1}`,
      reference: `Order ${index + 1}`,
      weightKg: 50 + index * 25,
      pickup: { address: pickup, coordinates: { lat: plat, lng: plng } },
      // Opdracht 4 heeft een buitenlands afleveradres zonder locatie: dat corrigeert de planner.
      delivery:
        index === 3
          ? { address: 'Hauptstraße 5, 10115 Berlin' }
          : { address: delivery, coordinates: { lat: dlat, lng: dlng } },
    };
  });
  await panel
    .getByRole('textbox', { name: 'Of plak de JSON', exact: true })
    .fill(JSON.stringify({ date: day, orders }));
  await panel.getByRole('button', { name: 'Voorvertonen' }).click();
  const check = await openDialog(page, 'Import controleren');
  await expect(check).toContainText('4 opdrachten: 3 klaar, 1 concept');
  await check.getByRole('button', { name: 'Importeren' }).click();
  await expect(check).toBeHidden();

  // Opdracht 4: adres laten controleren (afgekeurd), dan de locatie met de hand invullen.
  await page.getByRole('button', { name: 'Order 4' }).first().click();
  await page.getByRole('button', { name: 'Adres controleren (afleveradres)' }).click();
  await page.getByRole('button', { name: 'Corrigeren (afleveradres)' }).click();
  const fix = await openDialog(page, 'Locatie corrigeren');
  await fix.getByRole('textbox', { name: 'Breedtegraad', exact: true }).fill('52.088');
  await fix.getByRole('textbox', { name: 'Lengtegraad', exact: true }).fill('5.137');
  await fix.getByRole('button', { name: 'Deze locatie gebruiken' }).click();
  await expect(fix).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Planbaar 4' })).toBeVisible();

  // Een losse opdracht met de hand toevoegen, met stuks; zonder bekende locatie is het een
  // concept, dus hij telt niet mee in het voorstel verderop.
  await page.getByRole('button', { name: 'Toevoegen', exact: true }).click();
  const add = await openDialog(page, 'Opdracht toevoegen');
  await add.getByRole('textbox', { name: 'Opdrachtnummer' }).fill(`E2E-${tag}-hand`);
  await add.getByRole('textbox', { name: 'Referentie' }).fill('Met de hand');
  await add.getByRole('textbox', { name: 'Aantal stuks' }).fill('4');
  await add.getByRole('textbox', { name: 'Adres' }).first().fill('Hauptstraße 5, 10115 Berlin');
  await add.getByRole('textbox', { name: 'Adres' }).last().fill('Hauptstraße 7, 10115 Berlin');
  await add.getByRole('button', { name: 'Toevoegen' }).click();
  await expect(add).toBeHidden();
  await expect(page.getByRole('row', { name: /Met de hand/ })).toContainText('4 stuks');
});

test('voorstel berekenen, een stop verschuiven, chauffeur kiezen en vrijgeven', async ({
  page,
}) => {
  await signIn(page, adminEmail);
  await page.goto(`/dagplanning?datum=${day}`);

  // Alleen Bus 1 rijdt mee: zo krijgt precies één route stops en één chauffeur.
  await page.getByRole('checkbox', { name: /Bus 2/ }).click();
  await page.getByRole('button', { name: 'Voorstel berekenen voor 1 busje' }).click();
  // Het concept staat eerst alleen-lezen op de pagina; aanpassen en vrijgeven gaan via Bewerken.
  await expect(
    page.getByRole('list', { name: 'Stops van Bus 1' }).getByRole('listitem'),
  ).toHaveCount(8, { timeout: 60_000 });
  await page.getByRole('button', { name: 'Bewerken' }).click();
  const review = page.getByRole('dialog', { name: 'Routevoorstel controleren' });
  const stops = review.getByRole('list', { name: 'Stops van Bus 1' }).getByRole('listitem');
  await expect(stops).toHaveCount(8);

  // Een ophaalstop naar voren halen is altijd geldig (ophalen blijft vóór afleveren; 350 kg past).
  const texts = await stops.allInnerTexts();
  const pickup = texts.findIndex((text, index) => index > 0 && text.includes('Ophalen'));
  expect(pickup).toBeGreaterThan(0);
  await review.getByRole('button', { name: `Acties voor stop ${pickup + 1}` }).click();
  await page.getByRole('menuitem', { name: 'Omhoog' }).click();
  await expect(review.getByText('Volgorde met de hand aangepast')).toBeVisible();

  await review.getByRole('combobox', { name: 'Chauffeur voor Bus 1' }).click();
  await page.getByRole('option', { name: 'Piet Rijder' }).click();
  await expect(review.getByRole('combobox', { name: 'Chauffeur voor Bus 1' })).toContainText(
    'Piet Rijder',
  );
  await review.getByRole('button', { name: 'Vrijgeven aan chauffeurs' }).click();
  await expect(review).toBeHidden();
  // Zichtbare tekst en de melding voor schermlezers zeggen allebei "Vrijgegeven om".
  await expect(page.getByText(/^Vrijgegeven om \d{2}:\d{2}$/)).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: 'Vrijgegeven om' })).toHaveCount(1);
  await expect(page.getByText('Nog niet begonnen').first()).toBeVisible();
});

test('de chauffeur meldt stops af en de planner ziet de voortgang', async ({ page, request }) => {
  const login = await request.post(`${API}/api/driver/login`, {
    data: { email: driverEmail, password: driverPassword },
  });
  expect(login.status()).toBe(200);
  const { token } = (await login.json()) as { token: string };
  const headers = { Authorization: `Bearer ${token}` };

  const today = await request.get(`${API}/api/driver/trips/today?date=${day}`, { headers });
  expect(today.status()).toBe(200);
  const { trip } = (await today.json()) as {
    trip: { stops: Array<{ id: string; sequence: number }> } | null;
  };
  expect(trip?.stops).toHaveLength(8);
  const ordered = [...trip!.stops].sort((a, b) => a.sequence - b.sequence);
  for (const stop of ordered.slice(0, 2)) {
    const done = await request.post(`${API}/api/driver/stops/${stop.id}/complete`, {
      headers,
      data: { idempotencyKey: crypto.randomUUID() },
    });
    expect(done.status()).toBe(200);
  }
  // Dezelfde stop nog een keer afmelden telt niet dubbel.
  const again = await request.post(`${API}/api/driver/stops/${ordered[0]!.id}/complete`, {
    headers,
    data: { idempotencyKey: crypto.randomUUID() },
  });
  expect(again.status()).toBe(200);

  await signIn(page, adminEmail);
  await page.goto(`/dagplanning?datum=${day}`);
  await expect(page.getByText('2 van 8 taken afgerond').first()).toBeVisible();
});
