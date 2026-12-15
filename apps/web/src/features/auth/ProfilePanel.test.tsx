import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';
import { mockApi, PLANNER } from '@/test/render';
import { ProfilePanel } from './ProfilePanel';
function setup() {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ProfilePanel me={PLANNER} />
    </QueryClientProvider>,
  );
}
it('verstuur een foto als afbeeldingsbytes en behoud de CSRF-header', async () => {
  const { calls } = mockApi({ 'PUT /api/auth/avatar': () => ({ status: 204 }) });
  const user = userEvent.setup();
  setup();
  const file = new File([new Uint8Array([137, 80, 78, 71])], 'avatar.png', { type: 'image/png' });
  await user.upload(screen.getByLabelText('Profielfoto kiezen'), file);
  await waitFor(() => expect(calls).toHaveLength(1));
  expect(calls[0]?.init?.body).toBe(file);
  const headers = new Headers(calls[0]?.init?.headers);
  expect(headers.get('content-type')).toBe('image/png');
  expect(headers.has('X-Qweon-Client')).toBe(true);
});
it('weigert een te grote foto en bewaart een aangepaste naam', async () => {
  const { calls } = mockApi({ 'PATCH /api/auth/profile': () => ({ status: 204 }) });
  const user = userEvent.setup();
  setup();
  await user.upload(
    screen.getByLabelText('Profielfoto kiezen'),
    new File([new Uint8Array(2097153)], 'large.png', { type: 'image/png' }),
  );
  expect(screen.getByRole('alert')).toHaveTextContent('maximaal 2 MB');
  expect(calls).toHaveLength(0);
  await user.clear(screen.getByLabelText('Naam'));
  await user.type(screen.getByLabelText('Naam'), '  Fictieve planner  ');
  await user.click(screen.getByRole('button', { name: 'Wijzigingen opslaan' }));
  await waitFor(() => expect(calls).toHaveLength(1));
  expect(JSON.parse(String(calls[0]?.init?.body))).toEqual({ name: 'Fictieve planner' });
});
