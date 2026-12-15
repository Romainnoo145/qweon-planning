import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';

const passwordFile = process.env.E2E_DEMO_PASSWORD_FILE;
test.skip(
  !passwordFile,
  'Set E2E_DEMO_PASSWORD_FILE to a private file; credentials never go into reports.',
);

// Optional local frontend against the isolated hosted demo test dates, before deployment.
test.beforeEach(async ({ page, baseURL }) => {
  const dist = process.env.E2E_LOCAL_WEB_DIST;
  if (!dist || !baseURL) return;
  await page.route(`${baseURL}/**`, async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.startsWith('/api/')) return route.continue();
    if (route.request().isNavigationRequest())
      return route.fulfill({
        contentType: 'text/html',
        body: readFileSync(join(dist, 'index.html')),
      });
    if (path.startsWith('/assets/')) {
      const contentType = path.endsWith('.js')
        ? 'text/javascript'
        : path.endsWith('.css')
          ? 'text/css'
          : 'application/octet-stream';
      return route.fulfill({ contentType, body: readFileSync(join(dist, path)) });
    }
    return route.continue();
  });
});

test('desktop demo: scenarios, 60/6 planning, route reorder, release, simulation and persistence', async ({
  page,
}, testInfo) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/inloggen');
  await page.getByLabel('E-mailadres').fill('demo.belgie@example.com');
  await page
    .getByLabel('Wachtwoord', { exact: true })
    .fill(readFileSync(passwordFile!, 'utf8').trim());
  await page.getByRole('button', { name: 'Inloggen', exact: true }).click();
  await page.waitForURL('**/dagplanning**');
  await expect(page.getByLabel('Demoomgeving')).toBeVisible();
  const me = await (await page.request.get('/api/auth/me')).json();
  expect(me.demo.days.practice).toBeTruthy();
  const days = { ...me.demo.days, practice: process.env.E2E_PLAN_DATE ?? me.demo.days.practice };
  if (await page.getByRole('button', { name: 'Later verder', exact: true }).isVisible()) {
    await page.getByRole('button', { name: 'Later verder', exact: true }).click();
  }
  await page.getByRole('link', { name: /Voorbeeld onderweg/ }).click();
  await expect(page.getByRole('combobox', { name: 'Bus kiezen' })).toContainText('Bus 01');
  const trips = await (await page.request.get(`/api/planning/${days.example}/trips`)).json();
  expect(trips).toHaveLength(6);
  expect(trips.filter((t: { status: string }) => t.status === 'completed')).toHaveLength(1);
  await page.screenshot({ path: testInfo.outputPath('example.png') });
  await page
    .getByRole('navigation', { name: 'Hoofdmenu', exact: true })
    .getByRole('link', { name: 'Opdrachten', exact: true })
    .click();
  await expect(page).toHaveURL(new RegExp(`datum=${days.example}`));
  await expect(page.getByText('Afgerond', { exact: true }).first()).toBeVisible();
  await page.getByRole('link', { name: /Uitzonderingen/ }).click();
  await expect(
    page.getByText('Gewicht ontbreekt · voorbeeld', { exact: true }).first(),
  ).toBeVisible();
  await page.getByRole('link', { name: /Lege dag/ }).click();
  await expect(page.getByRole('button', { name: /opdracht/i }).first()).toBeVisible();
  await page
    .getByRole('navigation', { name: 'Hoofdmenu', exact: true })
    .getByRole('link', { name: 'Beheer', exact: true })
    .click();
  await expect(page.getByRole('heading', { name: 'Beheer' })).toBeVisible();
  expect((await page.request.get('/api/platform/organisations')).status()).toBe(403);
  await page.getByRole('link', { name: /Zelf plannen/ }).click();
  if (process.env.E2E_PLAN_DATE) await page.goto(`/dagplanning?datum=${days.practice}`);
  if (await page.getByRole('button', { name: 'Later verder', exact: true }).isVisible()) {
    await page.getByRole('button', { name: 'Later verder', exact: true }).click();
  }
  const settings = page.getByText('Berekeningsinstellingen', { exact: true });
  if (await settings.isVisible()) await settings.click();
  const volume = page.getByRole('checkbox', { name: 'Volume', exact: true });
  if (await volume.isVisible()) await expect(volume).toBeChecked();
  await expect(page.getByRole('combobox', { name: 'Ronde', exact: true })).toHaveCount(0);

  if (testInfo.project.name === 'chromium-1440' && process.env.E2E_DEMO_ALLOW_MUTATIONS === '1') {
    const calculate = page.getByRole('button', {
      name: 'Voorstel berekenen voor 6 busjes',
      exact: true,
    });
    await expect(
      calculate
        .or(page.getByRole('button', { name: 'Bewerken', exact: true }))
        .or(page.getByRole('button', { name: 'Opnieuw berekenen', exact: true })),
    ).toBeVisible();
    if (await calculate.isVisible()) {
      await calculate.click();
      await expect(page.getByRole('list', { name: 'Stops van Bus 01', exact: true })).toBeVisible();
      await expect(page.getByRole('dialog', { name: 'Routevoorstel controleren' })).toHaveCount(0);
      await page.getByRole('button', { name: 'Bewerken', exact: true }).click();
    } else {
      const open = page.getByRole('button', {
        name: 'Bewerken',
        exact: true,
      });
      if (await open.isVisible()) await open.click();
      await page.getByRole('button', { name: 'Opnieuw berekenen', exact: true }).click();
    }
    await expect(page.getByRole('dialog', { name: 'Routevoorstel controleren' })).toBeVisible();
    await expect(page.getByRole('combobox', { name: 'Bus kiezen' })).toContainText('Bus 01');
    let proposal = await (await page.request.get(`/api/planning/${days.practice}/proposal`)).json();
    expect(proposal.unassigned).toHaveLength(0);
    expect(proposal.dimensions).toEqual(['weightKg', 'volumeLiters']);
    expect(proposal.routes.flatMap((r: { stops: unknown[] }) => r.stops)).toHaveLength(120);
    const selected = page.getByRole('combobox', { name: 'Bus kiezen' });
    const selectedName = (await selected.innerText()).match(/Bus \d+/)![0];
    expect(selectedName).toBe('Bus 01');
    const depot = (await (await page.request.get('/api/fleet')).json()).places.find(
      (p: { isDefault: boolean }) => p.isDefault,
    );
    for (const route of proposal.routes) {
      expect(route.stops[0].coordinates).toEqual({ lat: depot.latitude, lng: depot.longitude });
      expect(route.stops.at(-1).coordinates).toEqual({ lat: depot.latitude, lng: depot.longitude });
    }
    await page.getByRole('button', { name: 'Later verder', exact: true }).click();
    expect((await page.request.get(`/api/planning/${days.practice}/trips`)).status()).toBe(200);
    expect(
      await (await page.request.get(`/api/planning/${days.practice}/trips`)).json(),
    ).toHaveLength(0);
    await page.getByRole('button', { name: 'Bewerken', exact: true }).click();
    const selectedRoute = proposal.routes.find(
      (r: { vehicleName: string }) => r.vehicleName === selectedName,
    );
    const dragSource = page.getByRole('button', { name: 'Versleep stop 4', exact: true });
    const dragTarget = page.getByRole('button', { name: 'Versleep stop 5', exact: true });
    await dragTarget.scrollIntoViewIfNeeded();
    const from = await dragSource.boundingBox();
    const to = await dragTarget.boundingBox();
    expect(from).toBeTruthy();
    expect(to).toBeTruthy();
    const dragged = page.waitForResponse(
      (r) => r.url().endsWith('/reorder') && r.request().method() === 'POST',
    );
    await page.mouse.move(from!.x + from!.width / 2, from!.y + from!.height / 2);
    await page.mouse.down();
    await page.mouse.move(to!.x + to!.width / 2, to!.y + to!.height / 2, { steps: 20 });
    await page.mouse.up();
    expect((await dragged).status()).toBe(200);
    await expect(
      page.getByRole('button', { name: 'Acties voor stop 4', exact: true }),
    ).toBeEnabled();
    await expect(
      page.getByRole('button', { name: 'Details stop 4: Garage Akkerzicht', exact: true }),
    ).toBeEnabled();
    await page.getByRole('button', { name: 'Acties voor stop 2', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Verplaatsen…' }).click();
    await page.getByLabel('Nieuwe positie').selectOption('2');
    const saved = page.waitForResponse(
      (r) => r.url().endsWith('/reorder') && r.request().method() === 'POST',
    );
    await page
      .getByRole('dialog', { name: 'Stop verplaatsen' })
      .getByRole('button', { name: 'Verplaatsen', exact: true })
      .click();
    expect((await saved).status()).toBe(200);
    await expect(page.getByText('Volgorde met de hand aangepast')).toBeVisible();
    const reordered = await (
      await page.request.get(`/api/planning/${days.practice}/proposal`)
    ).json();
    expect(
      reordered.routes.find((r: { vehicleName: string }) => r.vehicleName === selectedName)
        .geometry,
    ).not.toEqual(selectedRoute.geometry);
    // Transfer a whole customer visit: both sides of each order stay on one van.
    const beforeTransfer = reordered.routes.find(
      (r: { vehicleName: string }) => r.vehicleName === selectedName,
    );
    const depotCoordinates = beforeTransfer.stops[0].coordinates;
    const customer = beforeTransfer.stops.find(
      (s: { coordinates: unknown }) =>
        JSON.stringify(s.coordinates) !== JSON.stringify(depotCoordinates),
    );
    const movedIds = [
      ...new Set(
        beforeTransfer.stops
          .filter(
            (s: { coordinates: unknown }) =>
              JSON.stringify(s.coordinates) === JSON.stringify(customer.coordinates),
          )
          .map((s: { orderId: string }) => s.orderId),
      ),
    ];
    await page.getByRole('button', { name: 'Acties voor stop 2', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Naar ander busje…', exact: true }).click();
    const transferDialog = page.getByRole('dialog', { name: 'Stop naar ander busje', exact: true });
    const targetBefore = reordered.routes.find(
      (r: { vehicleName: string }) => r.vehicleName === 'Bus 03',
    );
    const tooSmall = reordered.routes.find(
      (r: { vehicleName: string }) => r.vehicleName === 'Bus 02',
    );
    await transferDialog.getByLabel('Naar busje').selectOption(tooSmall.vehicleId);
    const rejectedResponse = page.waitForResponse(
      (r) => r.url().endsWith('/transfer') && r.request().method() === 'POST',
    );
    await transferDialog
      .getByRole('button', { name: 'Verplaatsen en herberekenen', exact: true })
      .click();
    expect((await rejectedResponse).status()).toBe(422);
    await expect(transferDialog.getByRole('alert')).toContainText('capaciteit');
    const unchanged = await (
      await page.request.get(`/api/planning/${days.practice}/proposal`)
    ).json();
    expect(unchanged.revision).toBe(reordered.revision);
    expect(unchanged.routes).toEqual(reordered.routes);
    await transferDialog.getByLabel('Naar busje').selectOption(targetBefore.vehicleId);
    const transferredResponse = page.waitForResponse(
      (r) => r.url().endsWith('/transfer') && r.request().method() === 'POST',
    );
    await transferDialog
      .getByRole('button', { name: 'Verplaatsen en herberekenen', exact: true })
      .click();
    const transferResponse = await transferredResponse;
    expect(transferResponse.status(), await transferResponse.text()).toBe(200);
    await expect(transferDialog).toBeHidden();
    await expect(page.getByRole('combobox', { name: 'Bus kiezen' })).toContainText('Bus 03');
    const transferred = await transferResponse.json();
    const targetAfter = transferred.routes.find(
      (r: { vehicleName: string }) => r.vehicleName === 'Bus 03',
    );
    const sourceAfter = transferred.routes.find(
      (r: { vehicleName: string }) => r.vehicleName === selectedName,
    );
    for (const id of movedIds) {
      expect(sourceAfter.stops.filter((s: { orderId: string }) => s.orderId === id)).toHaveLength(
        0,
      );
      expect(
        targetAfter.stops
          .filter((s: { orderId: string }) => s.orderId === id)
          .map((s: { kind: string }) => s.kind)
          .sort(),
      ).toEqual(['delivery', 'pickup']);
    }
    expect(sourceAfter.geometry).not.toEqual(beforeTransfer.geometry);
    expect(targetAfter.geometry).not.toEqual(targetBefore.geometry);
    expect(
      new Set(
        transferred.routes.flatMap((r: { stops: { orderId: string }[] }) =>
          r.stops.map((s) => s.orderId),
        ),
      ).size,
    ).toBe(60);
    await page.getByRole('combobox', { name: 'Bus kiezen', exact: true }).click();
    await page.getByRole('option', { name: /Bus 01/ }).click();
    const driver = page.getByRole('combobox', { name: `Chauffeur voor ${selectedName}` });
    const other = proposal.routes.find((r: { vehicleName: string }) => r.vehicleName === 'Bus 02');
    await driver.click();
    await page.getByRole('option', { name: other.driverName, exact: true }).click();
    await expect(driver).toContainText(other.driverName);
    await expect
      .poll(
        async () =>
          (
            await (await page.request.get(`/api/planning/${days.practice}/proposal`)).json()
          ).routes.find((r: { vehicleName: string }) => r.vehicleName === 'Bus 02').driverId,
      )
      .toBe(selectedRoute.driverId);
    await driver.click();
    await page.getByRole('option', { name: selectedRoute.driverName, exact: true }).click();
    await expect(driver).toContainText(selectedRoute.driverName);
    await driver.click();
    await page.getByRole('option', { name: 'Geen chauffeur', exact: true }).click();
    await expect(
      page.getByRole('button', { name: 'Vrijgeven aan chauffeurs', exact: true }),
    ).toBeDisabled();
    await driver.click();
    await page.getByRole('option', { name: selectedRoute.driverName, exact: true }).click();
    await expect(
      page.getByRole('button', { name: 'Vrijgeven aan chauffeurs', exact: true }),
    ).toBeEnabled();
    await page.getByRole('button', { name: 'Vrijgeven aan chauffeurs', exact: true }).click();
    await expect(
      page.getByRole('button', { name: 'Simuleer volgende taak', exact: true }),
    ).toBeEnabled();
    await page.getByRole('button', { name: 'Vrijgave intrekken', exact: true }).click();
    await page
      .getByRole('dialog', { name: 'Vrijgave intrekken?' })
      .getByRole('button', { name: 'Intrekken', exact: true })
      .click();
    await page.getByRole('button', { name: 'Bewerken', exact: true }).click();
    await expect(
      page.getByRole('button', { name: 'Vrijgeven aan chauffeurs', exact: true }),
    ).toBeEnabled();
    await page.getByRole('button', { name: 'Vrijgeven aan chauffeurs', exact: true }).click();
    await expect(
      page.getByRole('button', { name: 'Simuleer volgende taak', exact: true }),
    ).toBeEnabled();
    const before = await (await page.request.get(`/api/planning/${days.practice}/trips`)).json();
    const total = (items: { completedCount: number }[]) =>
      items.reduce((sum, t) => sum + t.completedCount, 0);
    const simulated = page.waitForResponse(
      (r) => r.url().endsWith('/advance') && r.request().method() === 'POST',
    );
    await page.getByRole('button', { name: 'Simuleer volgende taak', exact: true }).click();
    expect((await simulated).status()).toBe(200);
    await expect
      .poll(async () =>
        total(await (await page.request.get(`/api/planning/${days.practice}/trips`)).json()),
      )
      .toBe(total(before) + 1);
    await page.reload();
    await expect(
      page.getByRole('button', { name: 'Simuleer volgende taak', exact: true }),
    ).toBeEnabled();
    proposal = await (await page.request.get(`/api/planning/${days.practice}/proposal`)).json();
    expect(proposal.status).toBe('released');
  }
  await page.screenshot({ path: testInfo.outputPath('practice.png') });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(errors).toEqual([]);
});

test('desktop forms: create, correct address, edit, pin, cancel and sign in again', async ({
  page,
}, testInfo) => {
  test.skip(
    process.env.E2E_DEMO_ALLOW_MUTATIONS !== '1',
    'Mutations require an explicitly prepared demo.',
  );
  await page.goto('/inloggen');
  await page.getByLabel('E-mailadres').fill('demo.belgie@example.com');
  await page
    .getByLabel('Wachtwoord', { exact: true })
    .fill(readFileSync(passwordFile!, 'utf8').trim());
  await page.getByRole('button', { name: 'Inloggen', exact: true }).click();
  await expect(page.getByLabel('Demoomgeving')).toBeVisible();
  if (await page.getByRole('button', { name: 'Later verder', exact: true }).isVisible()) {
    await page.getByRole('button', { name: 'Later verder', exact: true }).click();
  }
  await page.getByRole('link', { name: /Lege dag/ }).click();
  await page.getByRole('link', { name: 'Opdrachten', exact: true }).click();
  if (process.env.E2E_FORM_DATE) await page.goto(`/opdrachten?datum=${process.env.E2E_FORM_DATE}`);
  await page.getByRole('button', { name: 'Toevoegen', exact: true }).click();
  const create = page.getByRole('dialog', { name: 'Opdracht toevoegen' });
  const reference = `Browsertest ${testInfo.project.name} ${Date.now()}`;
  const externalId = `E2E-${testInfo.project.name}-${Date.now()}`;
  await create.getByLabel('Opdrachtnummer', { exact: true }).fill(externalId);
  await create.getByLabel('Referentie', { exact: true }).fill(reference);
  await create.getByLabel('Inhoud', { exact: true }).fill('Fictieve banden — browsertest');
  await create.getByLabel('Aantal stuks', { exact: true }).fill('4');
  await create.getByLabel('Gewicht (kg)', { exact: true }).fill('40');
  await create.getByLabel('Volume (m³)', { exact: true }).fill('0,4');
  await create
    .getByRole('group', { name: 'Ophalen', exact: true })
    .getByRole('combobox', { name: 'Uit adresboek' })
    .selectOption({
      label: 'Depot Ingelmunster — Kortrijkstraat 44, 8770 Ingelmunster',
    });
  await create
    .getByRole('group', { name: 'Afleveren', exact: true })
    .getByRole('textbox', { name: 'Adres', exact: true })
    .fill('Stationsstraat, België');
  await create.getByRole('button', { name: 'Toevoegen', exact: true }).click();
  await expect(create).toBeHidden();
  await page.getByRole('button', { name: reference, exact: true }).click();
  const detail = page.getByRole('dialog', { name: reference, exact: true });
  await detail.getByRole('button', { name: 'Adres controleren (afleveradres)' }).click();
  await detail.getByRole('button', { name: 'Corrigeren (afleveradres)' }).click();
  const correction = page.getByRole('dialog', { name: 'Locatie corrigeren' });
  const fleet = await (await page.request.get('/api/fleet')).json();
  const location = fleet.places.find((p: { name: string }) => p.name === 'Garage Kastanje');
  await correction.getByLabel('Adres', { exact: true }).fill(location.address);
  await correction.getByLabel('Breedtegraad', { exact: true }).fill(String(location.latitude));
  await correction.getByLabel('Lengtegraad', { exact: true }).fill(String(location.longitude));
  await correction.getByRole('button', { name: 'Deze locatie gebruiken' }).click();
  await expect(correction).toBeHidden();
  await expect(detail.getByText(location.address, { exact: true })).toBeVisible();
  await detail.getByRole('button', { name: 'Bewerken', exact: true }).click();
  const edit = page.getByRole('dialog', { name: 'Opdracht bewerken' });
  await edit.getByLabel('Gewicht (kg)', { exact: true }).fill('44');
  await edit.getByLabel('Notitie', { exact: true }).fill('Gewijzigd en bewaard in volledige E2E.');
  await edit.getByRole('combobox', { name: 'Vast busje', exact: true }).click();
  await page.getByRole('option', { name: 'Bus 02', exact: true }).click();
  await edit.getByRole('button', { name: 'Opslaan', exact: true }).click();
  await expect(edit).toBeHidden();
  await expect(detail.getByText('44 kg', { exact: true })).toBeVisible();
  await expect(detail.getByText('Bus 02', { exact: true })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('corrected-order.png') });
  await detail.getByRole('button', { name: 'Annuleren', exact: true }).click();
  await page
    .getByRole('dialog', { name: 'Opdracht annuleren?' })
    .getByRole('button', { name: 'Opdracht annuleren', exact: true })
    .click();
  await expect(detail.getByText('Geannuleerd', { exact: true })).toBeVisible();
  await detail.getByRole('button', { name: 'Sluiten', exact: true }).click();
  await page.reload();
  await page.getByRole('button', { name: reference, exact: true }).click();
  await expect(detail.getByText('Geannuleerd', { exact: true })).toBeVisible();
  await detail.getByRole('button', { name: 'Sluiten', exact: true }).click();
  await page.getByRole('link', { name: /Instellingen van/ }).click();
  await page.getByRole('button', { name: 'Uitloggen', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Inloggen', exact: true })).toBeVisible();
  await page.getByLabel('E-mailadres').fill('demo.belgie@example.com');
  await page
    .getByLabel('Wachtwoord', { exact: true })
    .fill(readFileSync(passwordFile!, 'utf8').trim());
  await page.getByRole('button', { name: 'Inloggen', exact: true }).click();
  await expect(page.getByLabel('Demoomgeving')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
