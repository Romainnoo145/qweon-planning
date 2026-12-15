import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { Toaster } from '@/components/ui/Toaster';
import { OrganisatiesPage } from '@/pages/OrganisatiesPage';
import { mockApi } from '@/test/render';

const VAN_DIJK = {
  id: '0f6b1e0a-5c2d-4e7a-8b9c-1d2e3f4a5b6c',
  name: 'Van Dijk Transport',
  status: 'active',
  userCount: 7,
  createdAt: '2026-03-05T12:00:00Z',
};
const JANSEN = {
  id: '1e7c2f1b-6d3e-4f8a-9cad-2e3f4a5b6c7d',
  name: 'Jansen Koeriers',
  status: 'suspended',
  userCount: 1,
  createdAt: '2026-09-01T12:00:00Z',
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

function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <OrganisatiesPage />
      <Toaster />
    </QueryClientProvider>,
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('OrganisatiesPage', () => {
  it('toont op een smal scherm gestapelde rijen met gebruikers, datum en status', async () => {
    // Arrange
    setViewport(false);
    mockApi({
      'GET /api/platform/organisations': () => ({ status: 200, body: [VAN_DIJK, JANSEN] }),
    });

    // Act
    renderPage();

    // Assert
    expect(screen.getByRole('heading', { level: 1, name: 'Organisaties' })).toBeInTheDocument();
    const list = await screen.findByRole('list', { name: 'Organisaties' });
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    const [first, second] = within(list).getAllByRole('listitem');
    expect(within(first!).getByText('7 gebruikers')).toBeInTheDocument();
    expect(within(first!).getByText('05-03-2026')).toBeInTheDocument();
    expect(within(first!).getByText('Actief')).toBeInTheDocument();
    expect(within(second!).getByText('Opgeschort')).toHaveAttribute('data-variant', 'danger');
  });

  it('toont op een breed scherm een tabel', async () => {
    // Arrange
    setViewport(true);
    mockApi({
      'GET /api/platform/organisations': () => ({ status: 200, body: [VAN_DIJK, JANSEN] }),
    });

    // Act
    renderPage();

    // Assert
    const table = await screen.findByRole('table');
    expect(within(table).getAllByRole('row')).toHaveLength(3);
    expect(within(table).getByRole('columnheader', { name: 'Gebruikers' })).toBeInTheDocument();
  });

  it('toont een lege staat zonder organisaties', async () => {
    // Arrange
    mockApi({ 'GET /api/platform/organisations': () => ({ status: 200, body: [] }) });

    // Act
    renderPage();

    // Assert
    expect(await screen.findByText('Nog geen organisaties')).toBeInTheDocument();
  });

  it('voegt een organisatie toe met de eerste beheerder', async () => {
    // Arrange
    const user = userEvent.setup();
    const created = { ...VAN_DIJK, id: '2f8d3a2c-7e4f-4a9b-8dbe-3f4a5b6c7d8e', name: 'Bakker Bus' };
    const { calls } = mockApi({
      'GET /api/platform/organisations': () => ({ status: 200, body: [VAN_DIJK] }),
      'POST /api/platform/organisations': () => ({ status: 201, body: created }),
    });
    renderPage();
    await screen.findByText('Van Dijk Transport');
    const open = screen.getByRole('button', { name: 'Organisatie toevoegen' });

    // Act
    await user.click(open);
    const panel = await screen.findByRole('dialog', { name: 'Organisatie toevoegen' });
    await user.type(within(panel).getByLabelText('Organisatienaam'), 'Bakker Bus');
    await user.type(within(panel).getByLabelText('Naam beheerder'), 'Bert Bakker');
    await user.type(within(panel).getByLabelText('E-mail beheerder'), 'bert@bakkerbus.nl');
    await user.click(within(panel).getByRole('button', { name: 'Toevoegen' }));

    // Assert
    expect(await screen.findByText('Bakker Bus is toegevoegd')).toBeVisible();
    const post = calls.find((call) => call.key === 'POST /api/platform/organisations');
    expect(JSON.parse(String(post?.init?.body))).toEqual({
      name: 'Bakker Bus',
      adminName: 'Bert Bakker',
      adminEmail: 'bert@bakkerbus.nl',
    });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() => expect(open).toHaveFocus());
  });

  it('schort pas op na bevestiging en legt uit dat iedereen wordt uitgelogd', async () => {
    // Arrange
    const user = userEvent.setup();
    let stored = VAN_DIJK;
    const { calls } = mockApi({
      'GET /api/platform/organisations': () => ({ status: 200, body: [stored] }),
      [`PATCH /api/platform/organisations/${VAN_DIJK.id}`]: () => {
        stored = { ...VAN_DIJK, status: 'suspended' };
        return { status: 200, body: stored };
      },
    });
    renderPage();
    await screen.findByText('Van Dijk Transport');
    const trigger = screen.getByRole('button', { name: 'Acties voor Van Dijk Transport' });

    // Act
    await user.click(trigger);
    await user.click(await screen.findByRole('menuitem', { name: 'Opschorten' }));
    const confirm = await screen.findByRole('dialog', { name: 'Van Dijk Transport opschorten?' });
    const patchesBeforeConfirm = calls.filter((call) => call.key.startsWith('PATCH')).length;
    const explanation = within(confirm).queryByText(/worden direct uitgelogd/);
    await user.click(within(confirm).getByRole('button', { name: 'Opschorten' }));

    // Assert
    expect(patchesBeforeConfirm).toBe(0);
    expect(explanation).toHaveTextContent(
      'Alle gebruikers van Van Dijk Transport worden direct uitgelogd',
    );
    expect(await screen.findByText('Van Dijk Transport is opgeschort')).toBeVisible();
    const patch = calls.find((call) => call.key.startsWith('PATCH'));
    expect(JSON.parse(String(patch?.init?.body))).toEqual({ status: 'suspended' });
    expect(await screen.findByText('Opgeschort')).toBeInTheDocument();
    await waitFor(() => expect(trigger).toHaveFocus());
  });

  it('annuleren bij opschorten verstuurt niets', async () => {
    // Arrange
    const user = userEvent.setup();
    const { calls } = mockApi({
      'GET /api/platform/organisations': () => ({ status: 200, body: [VAN_DIJK] }),
    });
    renderPage();
    await screen.findByText('Van Dijk Transport');

    // Act
    await user.click(screen.getByRole('button', { name: 'Acties voor Van Dijk Transport' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Opschorten' }));
    const confirm = await screen.findByRole('dialog', { name: 'Van Dijk Transport opschorten?' });
    await user.click(within(confirm).getByRole('button', { name: 'Annuleren' }));

    // Assert
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(calls.some((call) => call.key.startsWith('PATCH'))).toBe(false);
    expect(screen.getByText('Actief')).toBeInTheDocument();
  });

  it('heractiveert een opgeschorte organisatie direct', async () => {
    // Arrange
    const user = userEvent.setup();
    const { calls } = mockApi({
      'GET /api/platform/organisations': () => ({ status: 200, body: [JANSEN] }),
      [`PATCH /api/platform/organisations/${JANSEN.id}`]: () => ({
        status: 200,
        body: { ...JANSEN, status: 'active' },
      }),
    });
    renderPage();
    await screen.findByText('Jansen Koeriers');

    // Act
    await user.click(screen.getByRole('button', { name: 'Acties voor Jansen Koeriers' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Heractiveren' }));

    // Assert
    expect(await screen.findByText('Jansen Koeriers is weer actief')).toBeVisible();
    const patch = calls.find((call) => call.key.startsWith('PATCH'));
    expect(JSON.parse(String(patch?.init?.body))).toEqual({ status: 'active' });
  });
});
