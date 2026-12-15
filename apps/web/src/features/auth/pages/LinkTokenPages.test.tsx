import { fireEvent, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { mockApi, renderApp } from '@/test/render';

const TOKEN = 'T'.repeat(43);
const noSession = () => ({ status: 401, body: { detail: 'Log opnieuw in.' } });

function fill(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

describe('AcceptInvitationPage', () => {
  it('controleert de herhaling en activeert daarna het account met de linktoken', async () => {
    // Arrange
    window.history.replaceState(null, '', `/uitnodiging#token=${TOKEN}`);
    const api = mockApi({
      'GET /api/auth/me': noSession,
      'POST /api/auth/invitations/accept': () => ({ status: 204 }),
    });
    renderApp('/uitnodiging');
    await screen.findByRole('heading', { name: 'Account activeren' });
    fill('Naam', 'Anna de Vries');
    fill('Nieuw wachtwoord', 'nieuw-sterk-wachtwoord');
    fill('Herhaal wachtwoord', 'iets-anders-dan-dat');

    // Act
    fireEvent.click(screen.getByRole('button', { name: 'Account activeren' }));
    const confirmation = screen.getByLabelText('Herhaal wachtwoord');
    const focusedAfterMismatch = document.activeElement === confirmation;
    fill('Herhaal wachtwoord', 'nieuw-sterk-wachtwoord');
    fireEvent.click(screen.getByRole('button', { name: 'Account activeren' }));

    // Assert
    expect(focusedAfterMismatch).toBe(true);
    expect(await screen.findByRole('status')).toHaveTextContent('Je account is klaar');
    const accept = api.calls.find((call) => call.key === 'POST /api/auth/invitations/accept');
    expect(JSON.parse(String(accept?.init?.body))).toEqual({
      token: TOKEN,
      name: 'Anna de Vries',
      password: 'nieuw-sterk-wachtwoord',
    });
    expect(window.location.hash).toBe('');
  });

  it('toont de melding van de server als de link verlopen is', async () => {
    // Arrange
    window.history.replaceState(null, '', `/uitnodiging#token=${TOKEN}`);
    mockApi({
      'GET /api/auth/me': noSession,
      'POST /api/auth/invitations/accept': () => ({
        status: 400,
        body: {
          detail: {
            code: 'invalid_link',
            message: 'Deze link is verlopen of al gebruikt. Vraag een nieuwe aan.',
          },
        },
      }),
    });
    renderApp('/uitnodiging');
    await screen.findByRole('heading', { name: 'Account activeren' });
    fill('Naam', 'Anna');
    fill('Nieuw wachtwoord', 'nieuw-sterk-wachtwoord');
    fill('Herhaal wachtwoord', 'nieuw-sterk-wachtwoord');

    // Act
    fireEvent.click(screen.getByRole('button', { name: 'Account activeren' }));

    // Assert
    expect(await screen.findByRole('alert')).toHaveTextContent('verlopen of al gebruikt');
  });
});
