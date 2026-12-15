import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { Toaster } from '@/components/ui/Toaster';
import { fleetQueryKey } from '@/features/fleet/hooks';
import { mockApi, PLANNER, renderApp } from '@/test/render';

const DEPOT = {
  id: 'p-1',
  name: 'Depot Utrecht',
  address: 'Industrieweg 1, 3542 AD Utrecht',
  latitude: 52.090737,
  longitude: 5.12142,
  active: true,
  isDefault: true,
  revision: 1,
};
const JAN = {
  id: 'd-1',
  name: 'Jan de Vries',
  email: 'jan@vandijk.nl',
  phone: '0612345678',
  active: true,
  appAccess: true,
  revision: 3,
  initialPassword: null,
};
const BUS = {
  id: 'v-1',
  name: 'Bus 1',
  plate: 'VX-123-B',
  capacityKg: 1200,
  volumeM3: 12.5,
  loadMeters: null,
  depotId: 'p-1',
  returnToDepot: true,
  defaultDriverId: 'd-1',
  active: true,
  revision: 2,
};

function setViewport(desktop: boolean) {
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({
      matches: desktop,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  );
}

function fleetBody(extra: { vehicles?: unknown[]; drivers?: unknown[] } = {}) {
  return {
    places: [DEPOT],
    vehicles: [BUS, ...(extra.vehicles ?? [])],
    drivers: [JAN, ...(extra.drivers ?? [])],
  };
}

function renderBeheer(path = '/beheer') {
  render(<Toaster />);
  return renderApp(path);
}

// Nep-wachtwoorden voor de test, opgebouwd zodat er geen letterlijk wachtwoord in de code staat
// (gitleaks ziet een letterlijke waarde achter `initialPassword` als mogelijk geheim).
const NEW_PASSWORD = ['test', 'eenmalig', '42'].join('-');
const RENEWED_PASSWORD = ['test', 'vernieuwd', '7'].join('-');

describe('BeheerPage', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('toont busjes als tabel op desktop, met capaciteit, vertrekadres en chauffeur', async () => {
    // Arrange
    setViewport(true);
    mockApi({
      'GET /api/auth/me': () => ({ status: 200, body: PLANNER }),
      'GET /api/fleet': () => ({ status: 200, body: fleetBody() }),
    });

    // Act
    renderBeheer();

    // Assert
    const table = await screen.findByRole('region', { name: 'Busjes' });
    const row = within(table).getByRole('row', { name: /Bus 1/ });
    expect(row).toHaveTextContent('VX-123-B');
    expect(row).toHaveTextContent('1.200 kg');
    expect(row).toHaveTextContent('12,5 m³');
    expect(row).not.toHaveTextContent('laadmeter');
    expect(row).toHaveTextContent('Depot Utrecht');
    expect(row).toHaveTextContent('Jan de Vries');
    expect(within(row).getByRole('button', { name: 'Acties voor Bus 1' })).toBeInTheDocument();
  });

  it('voegt een busje toe, stuurt de juiste body en ververst de lijst', async () => {
    // Arrange
    const user = userEvent.setup();
    let saved = false;
    const { calls } = mockApi({
      'GET /api/auth/me': () => ({ status: 200, body: PLANNER }),
      'GET /api/fleet': () => ({
        status: 200,
        body: fleetBody(saved ? { vehicles: [{ ...BUS, id: 'v-2', name: 'Bus 2' }] } : {}),
      }),
      'POST /api/fleet/vehicles': () => {
        saved = true;
        return { status: 201, body: { ...BUS, id: 'v-2', name: 'Bus 2', revision: 1 } };
      },
    });
    renderBeheer();
    await screen.findByRole('list', { name: 'Busjes' });

    // Act
    await user.click(screen.getByRole('button', { name: 'Busje toevoegen' }));
    const panel = await screen.findByRole('dialog', { name: 'Busje toevoegen' });
    await user.type(within(panel).getByLabelText('Naam'), 'Bus 2');
    await user.type(within(panel).getByLabelText('Maximaal gewicht (kg)'), '950');
    await user.click(within(panel).getByRole('button', { name: 'Extra beperkingen' }));
    await user.type(within(panel).getByLabelText('Laadmeters'), '4,25');
    await user.click(within(panel).getByRole('button', { name: 'Opslaan' }));

    // Assert
    expect(await screen.findByText('Bus 2 toegevoegd.')).toBeInTheDocument();
    const post = calls.find((call) => call.key === 'POST /api/fleet/vehicles');
    expect(JSON.parse(String(post?.init?.body))).toEqual({
      name: 'Bus 2',
      plate: null,
      capacityKg: 950,
      volumeM3: null,
      loadMeters: 4.25,
      depotId: 'p-1',
      returnToDepot: true,
      defaultDriverId: null,
      active: true,
    });
    const list = screen.getByRole('list', { name: 'Busjes' });
    expect(await within(list).findByText('Bus 2')).toBeInTheDocument();
    expect(calls.filter((call) => call.key === 'GET /api/fleet')).toHaveLength(2);
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Busje toevoegen' })).not.toBeInTheDocument(),
    );
    expect(screen.getByRole('button', { name: 'Busje toevoegen' })).toHaveFocus();
  });

  it('controleert eerst zelf en stuurt niets bij een ontbrekend gewicht', async () => {
    // Arrange
    const user = userEvent.setup();
    const { calls } = mockApi({
      'GET /api/auth/me': () => ({ status: 200, body: PLANNER }),
      'GET /api/fleet': () => ({ status: 200, body: fleetBody() }),
    });
    renderBeheer();
    await screen.findByRole('list', { name: 'Busjes' });

    // Act
    await user.click(screen.getByRole('button', { name: 'Busje toevoegen' }));
    const panel = await screen.findByRole('dialog', { name: 'Busje toevoegen' });
    await user.type(within(panel).getByLabelText('Naam'), 'Bus 3');
    await user.click(within(panel).getByRole('button', { name: 'Opslaan' }));

    // Assert
    const weight = within(panel).getByLabelText('Maximaal gewicht (kg)');
    expect(weight).toHaveAccessibleDescription('Vul het maximale gewicht in.');
    expect(weight).toHaveFocus();
    expect(calls.some((call) => call.key.startsWith('POST'))).toBe(false);
  });

  it('toont bij een 409 de melding met Vernieuwen en houdt het formulier open', async () => {
    // Arrange
    const user = userEvent.setup();
    const { calls } = mockApi({
      'GET /api/auth/me': () => ({ status: 200, body: PLANNER }),
      'GET /api/fleet': () => ({ status: 200, body: fleetBody() }),
      'PUT /api/fleet/vehicles/v-1': () => ({
        status: 409,
        body: {
          detail: {
            code: 'stale_revision',
            message:
              'Deze gegevens zijn intussen gewijzigd. Sluit het formulier en open het opnieuw.',
          },
        },
      }),
    });
    renderBeheer();
    await screen.findByRole('list', { name: 'Busjes' });

    // Act
    screen.getByRole('button', { name: 'Acties voor Bus 1' }).focus();
    await user.keyboard('{Enter}');
    await user.click(await screen.findByRole('menuitem', { name: 'Bewerken' }));
    const panel = await screen.findByRole('dialog', { name: 'Busje bewerken' });
    expect(within(panel).getByLabelText('Volume (m³)')).toHaveValue('12,5');
    await user.click(within(panel).getByRole('button', { name: 'Opslaan' }));

    // Assert: de melding staat alleen in het open formulier. Een toast zou achter de dialoog
    // zichtbaar maar niet bereikbaar zijn (Radix maakt de rest van de pagina inert).
    const message =
      'Deze gegevens zijn intussen gewijzigd. Sluit het formulier en open het opnieuw.';
    expect(await within(panel).findByText(message)).toBeInTheDocument();
    expect(screen.getAllByText(message)).toHaveLength(1);
    const put = calls.find((call) => call.key === 'PUT /api/fleet/vehicles/v-1');
    expect(JSON.parse(String(put?.init?.body))).toMatchObject({ revision: 2, volumeM3: 12.5 });
    expect(screen.getByRole('dialog', { name: 'Busje bewerken' })).toBeInTheDocument();

    // Act: vernieuwen vanuit het formulier.
    await user.click(within(panel).getByRole('button', { name: 'Vernieuwen' }));

    // Assert: nieuwste gegevens opgehaald, formulier blijft open en zegt dat zelf.
    await waitFor(() =>
      expect(calls.filter((call) => call.key === 'GET /api/fleet')).toHaveLength(2),
    );
    const reopened = await screen.findByRole('dialog', { name: 'Busje bewerken' });
    expect(
      await within(reopened).findByText('Nieuwste gegevens geladen. Voer je wijziging opnieuw in.'),
    ).toBeInTheDocument();
    expect(within(reopened).queryByText(message)).not.toBeInTheDocument();
  });

  it('toont een nieuw wachtwoord één keer en bewaart het niet in de cache', async () => {
    // Arrange
    const user = userEvent.setup();
    const created = { ...JAN, id: 'd-2', name: 'Piet Bos', email: 'piet@vandijk.nl', revision: 1 };
    const { calls } = mockApi({
      'GET /api/auth/me': () => ({ status: 200, body: PLANNER }),
      'GET /api/fleet': () => ({ status: 200, body: fleetBody({ drivers: [created] }) }),
      'POST /api/fleet/drivers': () => ({
        status: 201,
        body: { ...created, initialPassword: NEW_PASSWORD },
      }),
    });
    const { queryClient } = renderBeheer('/beheer?tab=chauffeurs');
    await screen.findByRole('list', { name: 'Chauffeurs' });

    // Act
    await user.click(screen.getByRole('button', { name: 'Chauffeur toevoegen' }));
    const panel = await screen.findByRole('dialog', { name: 'Chauffeur toevoegen' });
    await user.type(within(panel).getByLabelText('Naam'), 'Piet Bos');
    await user.click(within(panel).getByRole('switch', { name: 'App-toegang' }));
    await user.click(within(panel).getByRole('button', { name: 'Opslaan' }));
    expect(await within(panel).findByText(/Vul een e-mailadres in/)).toBeInTheDocument();
    await user.type(within(panel).getByLabelText('E-mailadres'), 'piet@vandijk.nl');
    await user.click(within(panel).getByRole('button', { name: 'Opslaan' }));

    // Assert
    const dialog = await screen.findByRole('dialog', { name: 'Wachtwoord voor Piet Bos' });
    expect(within(dialog).getByRole('textbox')).toHaveValue(NEW_PASSWORD);
    expect(dialog).toHaveTextContent(
      'Dit wachtwoord zie je maar één keer. Geef het door aan de chauffeur.',
    );
    const post = calls.find((call) => call.key === 'POST /api/fleet/drivers');
    expect(JSON.parse(String(post?.init?.body))).toEqual({
      name: 'Piet Bos',
      email: 'piet@vandijk.nl',
      phone: null,
      active: true,
      appAccess: true,
    });
    await waitFor(() =>
      expect(calls.filter((call) => call.key === 'GET /api/fleet')).toHaveLength(2),
    );
    expect(JSON.stringify(queryClient.getQueryData(fleetQueryKey))).not.toContain(NEW_PASSWORD);
    expect(JSON.stringify(queryClient.getQueryData(fleetQueryKey))).not.toContain(
      'initialPassword',
    );

    await user.click(within(dialog).getByRole('button', { name: 'Klaar' }));
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: /Wachtwoord voor/ })).not.toBeInTheDocument(),
    );
    expect(screen.queryByDisplayValue(NEW_PASSWORD)).not.toBeInTheDocument();
  });

  it('vraagt bevestiging voor een nieuw wachtwoord en toont het daarna', async () => {
    // Arrange
    const user = userEvent.setup();
    const { calls } = mockApi({
      'GET /api/auth/me': () => ({ status: 200, body: PLANNER }),
      'GET /api/fleet': () => ({ status: 200, body: fleetBody() }),
      'POST /api/fleet/drivers/d-1/password': () => ({
        status: 200,
        body: { ...JAN, revision: 4, initialPassword: RENEWED_PASSWORD },
      }),
    });
    renderBeheer('/beheer?tab=chauffeurs');
    await screen.findByRole('list', { name: 'Chauffeurs' });

    // Act
    screen.getByRole('button', { name: 'Acties voor Jan de Vries' }).focus();
    await user.keyboard('{Enter}');
    await user.click(await screen.findByRole('menuitem', { name: 'Nieuw wachtwoord' }));
    const confirm = await screen.findByRole('dialog', {
      name: 'Nieuw wachtwoord voor Jan de Vries?',
    });
    await user.click(within(confirm).getByRole('button', { name: 'Nieuw wachtwoord maken' }));

    // Assert
    const dialog = await screen.findByRole('dialog', { name: 'Wachtwoord voor Jan de Vries' });
    expect(within(dialog).getByRole('textbox')).toHaveValue(RENEWED_PASSWORD);
    const post = calls.find((call) => call.key === 'POST /api/fleet/drivers/d-1/password');
    expect(JSON.parse(String(post?.init?.body))).toEqual({ revision: 3 });
  });

  it('bewaart de tab in de URL en zoekt een locatie op in het adresboek', async () => {
    // Arrange
    const user = userEvent.setup();
    mockApi({
      'GET /api/auth/me': () => ({ status: 200, body: PLANNER }),
      'GET /api/fleet': () => ({ status: 200, body: fleetBody() }),
      'POST /api/fleet/places/lookup': (init) =>
        JSON.parse(String(init?.body)).address === 'Onbekend 1'
          ? { status: 200, body: { coordinates: null, reason: 'Adres niet gevonden.' } }
          : { status: 200, body: { coordinates: { lat: 52.370216, lng: 4.895168 }, reason: null } },
    });
    const { router } = renderBeheer();
    await screen.findByRole('list', { name: 'Busjes' });

    // Act
    // De tab toont het aantal adressen achter de naam.
    await user.click(screen.getByRole('tab', { name: /^Adresboek \d+$/ }));
    expect(await screen.findByRole('list', { name: 'Adresboek' })).toHaveTextContent('Standaard');
    await user.click(screen.getByRole('button', { name: 'Adres toevoegen' }));
    const panel = await screen.findByRole('dialog', { name: 'Adres toevoegen' });
    await user.type(within(panel).getByLabelText('Adres'), 'Onbekend 1');
    await user.click(within(panel).getByRole('button', { name: 'Locatie zoeken' }));
    expect(await within(panel).findByText('Adres niet gevonden.')).toBeInTheDocument();
    await user.clear(within(panel).getByLabelText('Adres'));
    await user.type(within(panel).getByLabelText('Adres'), 'Dam 1, Amsterdam');
    await user.click(within(panel).getByRole('button', { name: 'Locatie zoeken' }));

    // Assert
    expect(router.state.location.search).toBe('?tab=adresboek');
    await waitFor(() =>
      expect(within(panel).getByLabelText('Breedtegraad')).toHaveValue('52,370216'),
    );
    expect(within(panel).getByLabelText('Lengtegraad')).toHaveValue('4,895168');
  });

  it('toont een foutmelding met opnieuw proberen als laden mislukt', async () => {
    // Arrange
    const user = userEvent.setup();
    let fail = true;
    mockApi({
      'GET /api/auth/me': () => ({ status: 200, body: PLANNER }),
      'GET /api/fleet': () =>
        fail ? { status: 503, body: { detail: 'down' } } : { status: 200, body: fleetBody() },
    });
    renderBeheer();

    // Act
    const alert = await screen.findByRole('alert');
    fail = false;
    await user.click(within(alert).getByRole('button', { name: 'Opnieuw proberen' }));

    // Assert
    expect(alert).toHaveTextContent('Busjes konden niet worden geladen.');
    expect(await screen.findByRole('list', { name: 'Busjes' })).toHaveTextContent('Bus 1');
  });

  it('toont een lege staat zonder busjes', async () => {
    // Arrange
    mockApi({
      'GET /api/auth/me': () => ({ status: 200, body: PLANNER }),
      'GET /api/fleet': () => ({ status: 200, body: { places: [], vehicles: [], drivers: [] } }),
    });

    // Act
    renderBeheer();

    // Assert
    expect(await screen.findByText('Nog geen busjes')).toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: 'Team' })).not.toBeInTheDocument();
  });

  it('toont de Team-link in Instellingen alleen aan een beheerder, ook via de oude URL', async () => {
    // Arrange
    setViewport(true);
    mockApi({
      'GET /api/auth/me': () => ({ status: 200, body: { ...PLANNER, role: 'org_admin' } }),
      'GET /api/fleet': () => ({ status: 200, body: { places: [], vehicles: [], drivers: [] } }),
      'GET /api/organisation/members': () => ({
        status: 200,
        body: [
          {
            userId: PLANNER.id,
            name: PLANNER.name,
            email: PLANNER.email,
            role: 'org_admin',
            active: true,
            invitationPending: false,
          },
        ],
      }),
    });

    // Act
    renderBeheer('/beheer?tab=team');

    // Assert
    const team = await screen.findByRole('link', { name: 'Team' });
    expect(team).toHaveAttribute('aria-current', 'page');
    const panel = await screen.findByRole('region', { name: 'Team' });
    expect(await within(panel).findByText('(jij)', { exact: false })).toBeInTheDocument();
    expect(panel).toHaveTextContent(PLANNER.email);
  });

  it('stuurt de oude Team-link naar Instellingen en schermt teambeheer af voor planners', async () => {
    // Arrange
    setViewport(true);
    mockApi({
      'GET /api/auth/me': () => ({ status: 200, body: PLANNER }),
      'GET /api/fleet': () => ({ status: 200, body: { places: [], vehicles: [], drivers: [] } }),
    });

    // Act
    renderBeheer('/beheer?tab=team');

    // Assert
    expect(await screen.findByRole('link', { name: 'Mijn profiel' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(screen.queryByRole('link', { name: 'Team' })).not.toBeInTheDocument();
  });
});
