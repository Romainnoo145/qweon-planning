import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { expect, it } from 'vitest';
import { mockApi } from '@/test/render';
import { ChangePasswordPanel } from './ChangePasswordPanel';
function setup() {
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/account']}>
        <Routes>
          <Route path="/account" element={<ChangePasswordPanel />} />
          <Route path="/inloggen" element={<h1>Opnieuw inloggen</h1>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}
it('blokkeert lege of niet overeenkomende wachtwoorden zonder API-verzoek', async () => {
  const { calls } = mockApi({});
  const user = userEvent.setup();
  setup();
  await user.click(screen.getByRole('button', { name: 'Wachtwoord opslaan' }));
  expect(screen.getByText('Vul je huidige wachtwoord in.')).toBeVisible();
  await user.type(screen.getByLabelText('Huidig wachtwoord'), 'bestaand-wachtwoord');
  await user.type(screen.getByLabelText('Nieuw wachtwoord'), 'nieuw-veilig-wachtwoord');
  await user.type(screen.getByLabelText('Herhaal wachtwoord'), 'ander-wachtwoord');
  await user.click(screen.getByRole('button', { name: 'Wachtwoord opslaan' }));
  expect(calls).toHaveLength(0);
});
it('houdt het formulier open bij een onjuist huidig wachtwoord en logt uit na succes', async () => {
  let attempts = 0;
  mockApi({
    'POST /api/auth/password/change': () =>
      ++attempts === 1
        ? {
            status: 422,
            body: {
              detail: {
                code: 'current_password_invalid',
                message: 'Je huidige wachtwoord klopt niet.',
              },
            },
          }
        : { status: 204 },
  });
  const user = userEvent.setup();
  setup();
  await user.type(screen.getByLabelText('Huidig wachtwoord'), 'bestaand-wachtwoord');
  await user.type(screen.getByLabelText('Nieuw wachtwoord'), 'nieuw-veilig-wachtwoord');
  await user.type(screen.getByLabelText('Herhaal wachtwoord'), 'nieuw-veilig-wachtwoord');
  await user.click(screen.getByRole('button', { name: 'Wachtwoord opslaan' }));
  expect(await screen.findByText('Je huidige wachtwoord klopt niet.')).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Wachtwoord opslaan' }));
  await waitFor(() =>
    expect(screen.getByRole('heading', { name: 'Opnieuw inloggen' })).toBeVisible(),
  );
});
