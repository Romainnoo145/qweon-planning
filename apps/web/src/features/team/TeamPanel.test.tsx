import { MemoryRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { Toaster } from '@/components/ui/Toaster';
import { TeamPanel } from '@/features/team/TeamPanel';
import { mockApi } from '@/test/render';

const ORGANISATION = { id: '0f6b1e0a-5c2d-4e7a-8b9c-1d2e3f4a5b6c', name: 'Van Dijk Transport' };
const ANNA = {
  userId: '1a1a1a1a-1111-4111-8111-111111111111',
  name: 'Anna Beheer',
  email: 'anna@vandijk.nl',
  role: 'org_admin',
  active: true,
  invitationPending: false,
};
const BAS = {
  userId: '2b2b2b2b-2222-4222-8222-222222222222',
  name: 'Bas Bakker',
  email: 'bas@vandijk.nl',
  role: 'org_admin',
  active: true,
  invitationPending: false,
};
const SANNE = {
  userId: '3c3c3c3c-3333-4333-8333-333333333333',
  name: 'Sanne Planner',
  email: 'sanne@vandijk.nl',
  role: 'planner',
  active: true,
  invitationPending: true,
};
const PIET = {
  userId: '4d4d4d4d-4444-4444-8444-444444444444',
  name: 'Piet Oud',
  email: 'piet@vandijk.nl',
  role: 'planner',
  active: false,
  invitationPending: false,
};
const ME = {
  id: ANNA.userId,
  email: ANNA.email,
  name: ANNA.name,
  role: 'org_admin',
  organisation: ORGANISATION,
};

function setViewport(desktop: boolean) {
  vi.stubGlobal('innerWidth', desktop ? 1440 : 320);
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

function renderPanel() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <TeamPanel />
      </MemoryRouter>
      <Toaster />
    </QueryClientProvider>,
  );
}

function baseApi(extra: Parameters<typeof mockApi>[0] = {}) {
  return mockApi({
    'GET /api/auth/me': () => ({ status: 200, body: ME }),
    'GET /api/organisation/members': () => ({ status: 200, body: [ANNA, BAS, SANNE, PIET] }),
    ...extra,
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('TeamPanel', () => {
  it('toont op een smal scherm gestapelde rijen met rol en status, zonder tabel', async () => {
    // Arrange
    setViewport(false);
    baseApi();

    // Act
    renderPanel();

    // Assert
    const list = await screen.findByRole('list', { name: 'Teamleden' });
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    const rows = within(list).getAllByRole('listitem');
    expect(rows).toHaveLength(4);
    expect(within(rows[0]!).getByText('(jij)')).toBeInTheDocument();
    expect(within(rows[1]!).getByText('Actief')).toBeInTheDocument();
    expect(within(rows[1]!).getByText('Beheerder')).toBeInTheDocument();
    expect(within(rows[2]!).getByText('Uitnodiging verstuurd')).toHaveAttribute(
      'data-variant',
      'attention',
    );
    expect(within(rows[3]!).getByText('Uitgeschakeld')).toBeInTheDocument();
  });

  it('toont op een breed scherm een tabel', async () => {
    // Arrange
    setViewport(true);
    baseApi();

    // Act
    renderPanel();

    // Assert
    const table = await screen.findByRole('table');
    expect(within(table).getAllByRole('row')).toHaveLength(5);
    expect(screen.getByRole('region', { name: 'Teamleden' })).toBeInTheDocument();
  });

  it('nodigt een teamlid uit met de juiste gegevens en meldt dat de uitnodiging is verstuurd', async () => {
    // Arrange
    const user = userEvent.setup();
    const created = { ...SANNE, userId: '5e5e5e5e-5555-4555-8555-555555555555', name: 'Kees' };
    const { calls } = baseApi({
      'POST /api/organisation/members': () => ({
        status: 201,
        body: { ...created, email: 'kees@vandijk.nl' },
      }),
    });
    renderPanel();
    await screen.findByRole('list', { name: 'Teamleden' });

    // Act
    await user.click(screen.getByRole('button', { name: 'Teamlid uitnodigen' }));
    const panel = await screen.findByRole('dialog', { name: 'Teamlid uitnodigen' });
    await user.type(within(panel).getByLabelText('Naam'), ' Kees ');
    await user.type(within(panel).getByLabelText('E-mail'), 'kees@vandijk.nl');
    await user.click(within(panel).getByRole('button', { name: 'Uitnodigen' }));

    // Assert
    expect(await screen.findByText('Uitnodiging verstuurd naar kees@vandijk.nl')).toBeVisible();
    const post = calls.find((call) => call.key === 'POST /api/organisation/members');
    expect(JSON.parse(String(post?.init?.body))).toEqual({
      name: 'Kees',
      email: 'kees@vandijk.nl',
      role: 'planner',
    });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('toont fouten bij de velden en verstuurt dan niets', async () => {
    // Arrange
    const user = userEvent.setup();
    const { calls } = baseApi();
    renderPanel();
    await screen.findByRole('list', { name: 'Teamleden' });

    // Act
    await user.click(screen.getByRole('button', { name: 'Teamlid uitnodigen' }));
    const panel = await screen.findByRole('dialog', { name: 'Teamlid uitnodigen' });
    await user.click(within(panel).getByRole('button', { name: 'Uitnodigen' }));

    // Assert
    expect(within(panel).getByText('Vul een naam in.')).toBeInTheDocument();
    expect(within(panel).getByText('Vul een e-mailadres in.')).toBeInTheDocument();
    expect(calls.some((call) => call.key.startsWith('POST'))).toBe(false);
  });

  it('toont de melding van de API als de laatste beheerder niet uit mag en zet de status terug', async () => {
    // Arrange
    const user = userEvent.setup();
    const { calls } = baseApi({
      [`PATCH /api/organisation/members/${BAS.userId}`]: () => ({
        status: 409,
        body: {
          detail: {
            code: 'last_admin',
            message: 'Er moet minstens één actieve beheerder blijven.',
          },
        },
      }),
    });
    renderPanel();
    await screen.findByRole('list', { name: 'Teamleden' });

    // Act
    const trigger = screen.getByRole('button', { name: 'Acties voor Bas Bakker' });
    await user.click(trigger);
    await user.click(await screen.findByRole('menuitem', { name: 'Uitschakelen' }));
    const confirm = await screen.findByRole('dialog', { name: 'Teamlid uitschakelen' });
    await user.click(within(confirm).getByRole('button', { name: 'Uitschakelen' }));

    // Assert
    expect(
      await screen.findByText('Er moet minstens één actieve beheerder blijven.'),
    ).toBeVisible();
    const patch = calls.find((call) => call.key.startsWith('PATCH'));
    expect(JSON.parse(String(patch?.init?.body))).toEqual({ active: false });
    const row = screen.getByText('Bas Bakker').closest('li');
    await waitFor(() => expect(within(row!).getByText('Actief')).toBeInTheDocument());
    expect(confirm).toBeVisible();
    await user.click(within(confirm).getByRole('button', { name: 'Annuleren' }));
    await waitFor(() => expect(trigger).toHaveFocus());
  });

  it('markeert de eigen rij en biedt daar geen Uitschakelen', async () => {
    // Arrange
    const user = userEvent.setup();
    baseApi();
    renderPanel();
    await screen.findByRole('list', { name: 'Teamleden' });

    // Act
    await user.click(screen.getByRole('button', { name: 'Acties voor Anna Beheer' }));
    const menu = await screen.findByRole('menu');
    expect(within(menu).getByRole('menuitem', { name: 'Wachtwoord wijzigen' })).toBeInTheDocument();
    expect(within(menu).queryByRole('menuitem', { name: 'Uitschakelen' })).not.toBeInTheDocument();
    expect(
      within(menu).queryByRole('menuitem', { name: 'Uit team verwijderen' }),
    ).not.toBeInTheDocument();
  });

  it('biedt opnieuw versturen alleen bij een openstaande uitnodiging', async () => {
    // Arrange
    const user = userEvent.setup();
    const { calls } = baseApi({
      [`POST /api/organisation/members/${SANNE.userId}/invitation`]: () => ({ status: 202 }),
    });
    renderPanel();
    await screen.findByRole('list', { name: 'Teamleden' });

    // Act
    await user.click(screen.getByRole('button', { name: 'Acties voor Sanne Planner' }));
    await user.click(
      await screen.findByRole('menuitem', { name: 'Uitnodiging opnieuw versturen' }),
    );

    // Assert
    expect(
      await screen.findByText('Uitnodiging opnieuw verstuurd naar sanne@vandijk.nl'),
    ).toBeVisible();
    expect(calls.some((call) => call.key.endsWith('/invitation'))).toBe(true);
    await user.click(screen.getByRole('button', { name: 'Acties voor Piet Oud' }));
    const menu = await screen.findByRole('menu');
    expect(within(menu).queryByText('Uitnodiging opnieuw versturen')).not.toBeInTheDocument();
    expect(within(menu).getByRole('menuitem', { name: 'Inschakelen' })).toBeInTheDocument();
  });

  it('toont een fout met een knop om het opnieuw te proberen', async () => {
    // Arrange
    const user = userEvent.setup();
    let attempts = 0;
    baseApi({
      'GET /api/organisation/members': () => {
        attempts += 1;
        return attempts === 1
          ? { status: 500, body: { detail: 'kapot' } }
          : { status: 200, body: [ANNA] };
      },
    });
    renderPanel();

    // Act
    await user.click(await screen.findByRole('button', { name: 'Opnieuw proberen' }));

    // Assert
    expect(await screen.findByText('Anna Beheer')).toBeInTheDocument();
    expect(attempts).toBe(2);
  });
});

it('bewerkt naam en rol via het teamformulier', async () => {
  const user = userEvent.setup();
  const { calls } = baseApi({
    [`PATCH /api/organisation/members/${BAS.userId}`]: () => ({
      status: 200,
      body: { ...BAS, name: 'Bas Planning', role: 'planner' },
    }),
  });
  renderPanel();
  await user.click(await screen.findByRole('button', { name: 'Acties voor Bas Bakker' }));
  await user.click(await screen.findByRole('menuitem', { name: 'Bewerken' }));
  const dialog = screen.getByRole('dialog', { name: 'Teamlid bewerken' });
  await user.clear(within(dialog).getByLabelText('Naam'));
  await user.type(within(dialog).getByLabelText('Naam'), 'Bas Planning');
  await user.selectOptions(within(dialog).getByLabelText('Rol'), 'planner');
  await user.click(within(dialog).getByRole('button', { name: 'Opslaan' }));
  await waitFor(() => expect(dialog).not.toBeInTheDocument());
  expect(JSON.parse(String(calls.find((c) => c.key.startsWith('PATCH'))?.init?.body))).toEqual({
    name: 'Bas Planning',
    role: 'planner',
  });
});

it('verwijderen vraagt bevestiging en verwijdert alleen het gekozen teamlid', async () => {
  const user = userEvent.setup();
  let removed = false;
  const { calls } = baseApi({
    'GET /api/organisation/members': () => ({
      status: 200,
      body: removed ? [ANNA, SANNE, PIET] : [ANNA, BAS, SANNE, PIET],
    }),
    [`DELETE /api/organisation/members/${BAS.userId}`]: () => {
      removed = true;
      return { status: 204 };
    },
  });
  renderPanel();
  await user.click(await screen.findByRole('button', { name: 'Acties voor Bas Bakker' }));
  await user.click(await screen.findByRole('menuitem', { name: 'Uit team verwijderen' }));
  const dialog = screen.getByRole('dialog', { name: 'Uit team verwijderen' });
  expect(calls.some((c) => c.key.startsWith('DELETE'))).toBe(false);
  expect(dialog).toHaveTextContent('Bestaande ritten en de geschiedenis blijven bewaard.');
  await user.click(within(dialog).getByRole('button', { name: 'Verwijderen' }));
  await waitFor(() => expect(screen.queryByText('Bas Bakker')).not.toBeInTheDocument());
  expect(screen.getByText('Anna Beheer')).toBeVisible();
  expect(calls.filter((c) => c.key.startsWith('DELETE'))).toHaveLength(1);
});

it('herstellen gebruikt een herstellink zonder wachtwoord in het beheerformulier', async () => {
  const user = userEvent.setup();
  const { calls } = baseApi({
    [`POST /api/organisation/members/${BAS.userId}/password-reset`]: () => ({ status: 202 }),
  });
  renderPanel();
  await user.click(await screen.findByRole('button', { name: 'Acties voor Bas Bakker' }));
  await user.click(await screen.findByRole('menuitem', { name: 'Wachtwoord herstellen' }));
  const dialog = screen.getByRole('dialog', { name: 'Wachtwoord herstellen' });
  expect(within(dialog).queryByLabelText('Nieuw wachtwoord')).not.toBeInTheDocument();
  await user.click(within(dialog).getByRole('button', { name: 'Herstellink versturen' }));
  await waitFor(() => expect(dialog).not.toBeInTheDocument());
  expect(calls.some((c) => c.key.endsWith('/password-reset'))).toBe(true);
});
