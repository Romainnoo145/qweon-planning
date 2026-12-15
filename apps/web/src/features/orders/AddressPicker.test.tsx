import { useState } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';
import { AddressPicker, type AddressValue } from './AddressPicker';

it('selects a Belgian addressbook entry and clears its coordinates when edited', async () => {
  function Form() {
    const [value, setValue] = useState<AddressValue>({ name: '', address: '', countryCode: 'NL' });
    return (
      <>
        <AddressPicker
          value={value}
          onChange={setValue}
          places={[
            {
              id: 'depot',
              name: 'Depot',
              address: 'Markt 1, 8870 Ingelmunster',
              countryCode: 'BE',
              latitude: 50.92,
              longitude: 3.25,
              active: true,
              isDefault: true,
              revision: 1,
            },
          ]}
        />
        <output data-testid="value">{JSON.stringify(value)}</output>
      </>
    );
  }
  render(<Form />);
  const user = userEvent.setup();
  await user.selectOptions(screen.getByLabelText('Uit adresboek'), 'depot');
  expect(JSON.parse(screen.getByTestId('value').textContent!)).toMatchObject({
    countryCode: 'BE',
    coordinates: { lat: 50.92, lng: 3.25 },
  });
  await user.type(screen.getByLabelText('Adres'), ' A');
  expect(JSON.parse(screen.getByTestId('value').textContent!).coordinates).toBeNull();
  await user.selectOptions(screen.getByLabelText('Land'), 'NL');
  expect(JSON.parse(screen.getByTestId('value').textContent!).countryCode).toBe('NL');
});
