import { useId } from 'react';
import { NativeSelect } from '@/components/ui/NativeSelect';
import { TextField } from '@/components/ui/TextField';
import type { Place } from '@/features/fleet/api';
import type { Coordinates } from './api';

export interface AddressValue {
  name: string;
  address: string;
  countryCode: 'NL' | 'BE';
  coordinates?: Coordinates | null;
}

/** A place copies a verified location; changing the address invalidates that location. */
export function AddressPicker({
  value,
  places,
  onChange,
  error,
}: {
  value: AddressValue;
  places: Place[];
  onChange: (value: AddressValue) => void;
  error?: string;
}) {
  const id = useId();
  const active = places.filter((place) => place.active);
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <label htmlFor={`${id}-place`} className="flex min-w-0 flex-col gap-2 text-sm font-medium">
        Uit adresboek
        <NativeSelect
          id={`${id}-place`}
          value=""
          onChange={(event) => {
            const place = active.find((item) => item.id === event.target.value);
            if (place)
              onChange({
                name: place.name,
                address: place.address,
                countryCode: place.countryCode ?? 'NL',
                coordinates: { lat: place.latitude, lng: place.longitude },
              });
          }}
        >
          <option value="">Kies een opgeslagen adres</option>
          {active.map((place) => (
            <option key={place.id} value={place.id}>
              {place.name} — {place.address}
            </option>
          ))}
        </NativeSelect>
      </label>
      <label htmlFor={`${id}-country`} className="flex min-w-0 flex-col gap-2 text-sm font-medium">
        Land
        <NativeSelect
          id={`${id}-country`}
          value={value.countryCode}
          onChange={(event) =>
            onChange({
              ...value,
              countryCode: event.target.value as 'NL' | 'BE',
              coordinates: null,
            })
          }
        >
          <option value="NL">Nederland</option>
          <option value="BE">België</option>
        </NativeSelect>
      </label>
      <TextField
        label="Naam"
        value={value.name}
        maxLength={255}
        onChange={(event) => onChange({ ...value, name: event.target.value })}
      />
      <TextField
        label="Adres"
        value={value.address}
        maxLength={255}
        error={error}
        required
        onChange={(event) => onChange({ ...value, address: event.target.value, coordinates: null })}
        hint="Straat huisnummer, postcode plaats."
      />
    </div>
  );
}
