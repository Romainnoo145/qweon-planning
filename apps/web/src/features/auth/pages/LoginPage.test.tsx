import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { mockApi, PLANNER, renderApp } from '@/test/render';

const noSession = () => ({ status: 401, body: { detail: 'Log opnieuw in.' } });

function fill(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

describe('LoginPage', () => {
  it('logt in en gaat naar de oorspronkelijk gevraagde pagina', async () => {
    // Arrange
    const api = mockApi({
      'GET /api/auth/me': noSession,
      'POST /api/auth/login': () => ({ status: 200, body: PLANNER }),
    });
    const { router } = renderApp('/opdrachten');
    await screen.findByRole('heading', { name: 'Inloggen' });

    // Act
    fill('E-mailadres', '  planner@vandijk.nl ');
    fill('Wachtwoord', 'correct-paard-batterij');
    fireEvent.click(screen.getByRole('button', { name: 'Inloggen' }));

    // Assert
    await waitFor(() => expect(router.state.location.pathname).toBe('/opdrachten'));
    const login = api.calls.find((call) => call.key === 'POST /api/auth/login');
    expect(JSON.parse(String(login?.init?.body))).toEqual({
      email: 'planner@vandijk.nl',
      password: 'correct-paard-batterij',
    });
    expect(new Headers(login?.init?.headers).get('X-Qweon-Client')).toBe('web');
  });

  it('toont de melding van de server bij een fout wachtwoord', async () => {
    // Arrange
    mockApi({
      'GET /api/auth/me': noSession,
      'POST /api/auth/login': () => ({
        status: 401,
        body: {
          detail: { code: 'invalid_credentials', message: 'E-mailadres of wachtwoord klopt niet.' },
        },
      }),
    });
    renderApp('/inloggen');
    await screen.findByRole('heading', { name: 'Inloggen' });

    // Act
    fill('E-mailadres', 'planner@vandijk.nl');
    fill('Wachtwoord', 'fout');
    fireEvent.click(screen.getByRole('button', { name: 'Inloggen' }));

    // Assert
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'E-mailadres of wachtwoord klopt niet.',
    );
  });

  it('controleert de velden zonder de server te raadplegen en zet de focus op het eerste', async () => {
    // Arrange
    const api = mockApi({ 'GET /api/auth/me': noSession });
    renderApp('/inloggen');
    await screen.findByRole('heading', { name: 'Inloggen' });

    // Act
    fill('E-mailadres', 'geen-email');
    fireEvent.click(screen.getByRole('button', { name: 'Inloggen' }));

    // Assert
    const email = screen.getByLabelText('E-mailadres');
    expect(email).toHaveAttribute('aria-invalid', 'true');
    expect(email).toHaveAccessibleDescription(/geldig e-mailadres/);
    expect(email).toHaveFocus();
    expect(screen.getByLabelText('Wachtwoord')).toHaveAccessibleDescription(
      'Vul je wachtwoord in.',
    );
    expect(api.calls.map((call) => call.key)).toEqual(['GET /api/auth/me']);
  });

  it('meldt een netwerkfout in gewone taal', async () => {
    // Arrange
    mockApi({
      'GET /api/auth/me': noSession,
      'POST /api/auth/login': () => {
        throw new TypeError('Failed to fetch');
      },
    });
    renderApp('/inloggen');
    await screen.findByRole('heading', { name: 'Inloggen' });

    // Act
    fill('E-mailadres', 'planner@vandijk.nl');
    fill('Wachtwoord', 'correct-paard-batterij');
    fireEvent.click(screen.getByRole('button', { name: 'Inloggen' }));

    // Assert
    expect(await screen.findByRole('alert')).toHaveTextContent('Geen verbinding met Qweon');
  });
});
