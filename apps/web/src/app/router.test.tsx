import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { mockApi, PLANNER, renderApp } from '@/test/render';

describe('router', () => {
  it('stuurt een bezoeker zonder sessie naar inloggen', async () => {
    // Arrange
    mockApi({ 'GET /api/auth/me': () => ({ status: 401, body: { detail: 'Log opnieuw in.' } }) });

    // Act
    const { router } = renderApp('/dagplanning');

    // Assert
    expect(await screen.findByRole('heading', { level: 1, name: 'Inloggen' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/inloggen');
  });

  it('toont voor een planner het hoofdmenu met naam en organisatie', async () => {
    // Arrange
    mockApi({ 'GET /api/auth/me': () => ({ status: 200, body: PLANNER }) });

    // Act
    const { router } = renderApp('/');

    // Assert
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Dagplanning' }),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/dagplanning');
    const menu = screen.getByRole('navigation', { name: 'Hoofdmenu' });
    expect(menu).toHaveTextContent('Dagplanning');
    expect(menu).toHaveTextContent('Opdrachten');
    expect(menu).toHaveTextContent('Beheer');
    expect(screen.getByRole('link', { name: 'Instellingen van Sanne Planner' })).toHaveAttribute(
      'href',
      '/instellingen',
    );
  });

  it('toont een herstelbare melding als de server onbereikbaar is', async () => {
    // Arrange
    mockApi({ 'GET /api/auth/me': () => ({ status: 503, body: { detail: 'down' } }) });

    // Act
    renderApp('/dagplanning');

    // Assert
    expect(await screen.findByRole('alert')).toHaveTextContent('Er ging iets mis');
    expect(screen.getByRole('button', { name: 'Opnieuw proberen' })).toBeInTheDocument();
  });
});
