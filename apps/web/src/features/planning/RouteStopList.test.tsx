import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { expect, it, vi } from 'vitest';
import type { PlannedStop } from './api';
import { RouteStopList } from './RouteStopList';
import { buildMapFeatures } from './model';
import { moveVisit } from './visits';
const depot = { lat: 50.91, lng: 3.25 };
function stop(
  id: string,
  coordinates: PlannedStop['coordinates'],
  name: string,
  kind: PlannedStop['kind'],
): PlannedStop {
  return {
    orderStopId: id,
    orderId: `order-${id}`,
    reference: `Levering ${id}`,
    kind,
    name,
    address: `${name} 12, België`,
    coordinates,
    packages: 4,
    goods: 'Winterbanden',
    load: { weightKg: 40 },
    remaining: { weightKg: 860 },
  };
}
const stops = [
  stop('a', depot, 'Depot', 'pickup'),
  stop('b', depot, 'Depot', 'pickup'),
  stop('c', { lat: 50.92, lng: 3.27 }, 'Garage De Horizon', 'delivery'),
  stop('d', { lat: 50.92, lng: 3.27 }, 'Garage De Horizon', 'pickup'),
  stop('e', { lat: 50.94, lng: 3.28 }, 'Autohuis Veldzicht', 'delivery'),
  stop('f', depot, 'Depot', 'delivery'),
];
it('toont een vlakke genummerde route en bewaart alle ladingdetails', async () => {
  const user = userEvent.setup();
  render(
    <MemoryRouter>
      <RouteStopList
        vehicleName="Bus 01"
        stops={stops}
        depot={depot}
        editable={false}
        pending={false}
        onMove={vi.fn()}
        shipments={{ date: '2026-10-09', orders: undefined }}
      />
    </MemoryRouter>,
  );
  const list = screen.getByRole('list', { name: 'Stops van Bus 01' });
  expect(within(list).getAllByRole('listitem')).toHaveLength(4);
  expect(within(list).getByText('Afleveren + Ophalen')).toBeVisible();
  expect(
    within(list).getByRole('button', { name: 'Goederen stop 1: Vertrek depot, 8 stuks' }),
  ).toBeVisible();
  expect(
    within(list).getByRole('button', { name: 'Goederen stop 2: Garage De Horizon, 8 stuks' }),
  ).toBeVisible();
  expect(list.querySelector('[data-slot="badge"]')).toBeNull();
  expect(list.querySelector('details')).toBeNull();
  await user.click(
    screen.getByRole('button', { name: 'Goederen stop 2: Garage De Horizon, 8 stuks' }),
  );
  const detail = screen.getByRole('dialog', { name: 'Inhoud stop 2' });
  expect(within(detail).getAllByText('Winterbanden')).toHaveLength(2);
  expect(within(detail).getByRole('link', { name: 'Levering d' })).toHaveAttribute(
    'href',
    '/opdrachten?datum=2026-10-09&zoek=Levering+d',
  );
});
it('verplaatst een hele stop via een compact menu en houdt het depot vast', async () => {
  const onMove = vi.fn();
  const user = userEvent.setup();
  render(
    <MemoryRouter>
      <RouteStopList
        vehicleName="Bus 01"
        stops={stops}
        depot={depot}
        editable
        pending={false}
        onMove={onMove}
      />
    </MemoryRouter>,
  );
  expect(screen.queryByRole('button', { name: 'Acties voor stop 1' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Acties voor stop 4' })).not.toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Acties voor stop 2' }));
  await user.click(screen.getByRole('menuitem', { name: 'Verplaatsen…' }));
  await user.selectOptions(screen.getByLabelText('Nieuwe positie'), '2');
  await user.click(screen.getByRole('button', { name: 'Verplaatsen' }));
  expect(onMove).toHaveBeenCalledWith(1, 2);
  expect(moveVisit(stops, 1, 2)).toEqual(['a', 'b', 'e', 'c', 'd', 'f']);
});
it('gebruikt op de kaart dezelfde stopnummers en deelt de depotmarker bij terugkomst', () => {
  const route = { vehicleId: 'v1', stops, geometry: null } as Parameters<
    typeof buildMapFeatures
  >[0][number];
  const points = buildMapFeatures([route], 'v1', true).stops.features;
  expect(points.map((p) => p.properties.label)).toEqual(['1 · 4', '2', '3']);
  expect(points.map((p) => p.geometry.coordinates)).toEqual([
    [3.25, 50.91],
    [3.27, 50.92],
    [3.28, 50.94],
  ]);
});

it('houdt details en verplaatsen bruikbaar na herberekenen en verplaatst beide opdrachten samen', async () => {
  const user = userEvent.setup();
  const onTransfer = vi.fn();
  const renderList = (pending: boolean) => (
    <MemoryRouter>
      <RouteStopList
        vehicleName="Bus 01"
        stops={stops}
        depot={depot}
        editable
        pending={pending}
        onMove={vi.fn()}
        onTransfer={onTransfer}
      />
    </MemoryRouter>
  );
  const view = render(renderList(false));
  expect(screen.getByRole('button', { name: 'Details stop 1: Vertrek depot' })).toBeEnabled();
  view.rerender(renderList(true));
  expect(screen.getByRole('button', { name: 'Acties voor stop 2' })).toBeDisabled();
  view.rerender(renderList(false));
  const menu = screen.getByRole('button', { name: 'Acties voor stop 2' });
  expect(menu.closest('[aria-disabled="true"]')).toBeNull();
  await user.click(menu);
  await user.click(screen.getByRole('menuitem', { name: 'Naar ander busje…' }));
  expect(onTransfer).toHaveBeenCalledWith(['order-c', 'order-d'], 'Garage De Horizon');
});
