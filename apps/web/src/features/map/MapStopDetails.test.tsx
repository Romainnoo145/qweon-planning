import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { MapStopDetails } from './MapStopDetails';
import { buildMapFeatures } from '@/features/planning/model';
import type { PlannedRoute, PlannedStop } from '@/features/planning/api';
const task = (
  id: string,
  kind: 'pickup' | 'delivery',
  goods: string,
  lat: number,
): PlannedStop => ({
  orderStopId: id,
  orderId: 'order-1',
  reference: 'Banden winterwissel',
  kind,
  name: 'Bandendienst De Linde',
  address: 'Markt 4, Tielt',
  coordinates: { lat, lng: 3.3 },
  packages: 8,
  goods,
  load: {},
  remaining: {},
});
it('bewaart producten van alle taken op dezelfde kaartlocatie, ook bij terugkomst', async () => {
  const stops = [
    task('a', 'pickup', 'Winterbanden 205/55 R16', 50.9),
    task('b', 'delivery', 'Winterbanden 205/55 R16', 51),
    task('c', 'pickup', 'Retour zomerbanden', 51),
    task('d', 'delivery', 'Retour zomerbanden', 50.9),
  ];
  const map = buildMapFeatures(
    [{ vehicleId: 'v1', stops, geometry: null } as PlannedRoute],
    'v1',
    true,
    new Map([['v1', { lat: 50.9, lng: 3.3 }]]),
  );
  expect(map.details?.['v1:1']?.map((s) => s.orderStopId)).toEqual(['a', 'd']);
  const close = vi.fn();
  render(<MapStopDetails stops={map.details!['v1:2']!} label="2" depot={false} onClose={close} />);
  const panel = screen.getByRole('region', { name: 'Producten op deze stop' });
  expect(within(panel).getByText('Winterbanden 205/55 R16')).toBeVisible();
  expect(within(panel).getByText('Retour zomerbanden')).toBeVisible();
  expect(within(panel).getAllByText('8 stuks')).toHaveLength(2);
  expect(within(panel).getByText('Afleveren')).toBeVisible();
  expect(within(panel).getByText('Ophalen')).toBeVisible();
  await userEvent.click(screen.getByRole('button', { name: 'Productdetails sluiten' }));
  expect(close).toHaveBeenCalledOnce();
});
