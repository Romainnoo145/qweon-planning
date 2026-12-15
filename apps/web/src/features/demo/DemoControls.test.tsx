import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { DemoContext } from './context';
import { DemoControls } from './DemoControls';
import * as api from './api';
import { ApiError } from '@/lib/api';

const demo = {
  scenarioId: 'belgie-v1',
  revision: 1,
  days: {
    example: '2026-10-08',
    practice: '2026-10-09',
    exceptions: '2026-10-10',
    empty: '2026-10-11',
  },
};
const trip = {
  id: 'trip-1',
  vehicleId: 'v1',
  revision: 1,
  status: 'released' as const,
  stopCount: 2,
  completedCount: 0,
  completedStopIds: [],
};

it('retains one request key and revision after an uncertain response and refreshes data on success', async () => {
  const advance = vi
    .spyOn(api, 'advanceTrip')
    .mockRejectedValueOnce(new ApiError(0, 'Geen verbinding', 'network'))
    .mockResolvedValue({
      tripId: 'trip-1',
      tripRevision: 2,
      completedStopId: 's1',
      status: 'in_progress',
    });
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const invalidate = vi.spyOn(client, 'invalidateQueries');
  render(
    <QueryClientProvider client={client}>
      <DemoContext value={demo}>
        <DemoControls trip={trip} day="2026-10-08" />
      </DemoContext>
    </QueryClientProvider>,
  );
  const user = userEvent.setup();
  await user.click(screen.getByRole('button', { name: 'Simuleer volgende taak' }));
  await screen.findByText('Geen verbinding');
  await user.click(screen.getByRole('button', { name: 'Simuleer volgende taak' }));
  await waitFor(() => expect(advance).toHaveBeenCalledTimes(2));
  expect(advance.mock.calls[0]).toEqual(advance.mock.calls[1]);
  expect(invalidate).toHaveBeenCalledWith({ queryKey: ['orders', '2026-10-08'] });
  advance.mockRestore();
});

it('does not expose simulation in the live application', () => {
  const client = new QueryClient();
  render(
    <QueryClientProvider client={client}>
      <DemoControls trip={trip} day="2026-10-08" />
    </QueryClientProvider>,
  );
  expect(screen.queryByText('Simuleer volgende taak')).not.toBeInTheDocument();
});
