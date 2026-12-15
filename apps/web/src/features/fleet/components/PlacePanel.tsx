import { NativeSelect } from '@/components/ui/NativeSelect';
import { MapPinIcon } from 'lucide-react';
import { useId, useRef, useState, type FormEvent } from 'react';
import { useDemo } from '@/features/demo/context';
import { toast } from 'sonner';

import { Button } from '@/components/ui/Button';
import { EditPanel } from '@/components/ui/EditPanel';
import { TextField } from '@/components/ui/TextField';
import type { Place } from '@/features/fleet/api';
import { FormError, FormGrid, SwitchField } from '@/features/fleet/components/fields';
import { useFirstInvalidFocus } from '@/features/fleet/components/useFirstInvalidFocus';
import { saveError, type SaveError } from '@/features/fleet/errors';
import {
  fieldErrors,
  placeFormSchema,
  placeFormValues,
  type PlaceFormValues,
} from '@/features/fleet/forms';
import { useLookupPlace, useSavePlace } from '@/features/fleet/hooks';
import { ApiError } from '@/lib/api';

interface PlacePanelProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  place?: Place;
  onRefresh: () => void;
  /** Het formulier is na een conflict opnieuw gevuld met de nieuwste gegevens. */
  refreshed?: boolean;
}

export function PlacePanel({
  open,
  onOpenChange,
  place,
  onRefresh,
  refreshed = false,
}: PlacePanelProps) {
  const formId = useId();
  const lookupVersion = useRef(0);
  const demo = useDemo();
  const [values, setValues] = useState(() => ({
    ...placeFormValues(place),
    countryCode: place?.countryCode ?? (demo ? ('BE' as const) : ('NL' as const)),
  }));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<SaveError | null>(null);
  const [lookupMessage, setLookupMessage] = useState<{ text: string; error: boolean } | null>(null);
  const save = useSavePlace();
  const lookup = useLookupPlace();
  const formRef = useFirstInvalidFocus(errors);

  function set<K extends keyof PlaceFormValues>(key: K, value: PlaceFormValues[K]) {
    if (key === 'address' || key === 'countryCode') {
      lookupVersion.current += 1;
      setLookupMessage(null);
      setValues((current) => ({ ...current, [key]: value, latitude: '', longitude: '' }));
    } else setValues((current) => ({ ...current, [key]: value }));
  }

  function findLocation() {
    const address = values.address.trim();
    if (!address) {
      setErrors({ address: 'Vul eerst een adres in.' });
      return;
    }
    setLookupMessage(null);
    const version = ++lookupVersion.current;
    lookup.mutate(
      { address, countryCode: values.countryCode ?? 'NL' },
      {
        onSuccess: (result) => {
          if (version !== lookupVersion.current) return;
          const { coordinates } = result;
          if (coordinates) {
            // De API rondt al af op 6 decimalen; alleen de Nederlandse komma erin.
            setValues((current) => ({
              ...current,
              latitude: String(coordinates.lat).replace('.', ','),
              longitude: String(coordinates.lng).replace('.', ','),
            }));
            setErrors(({ latitude: _lat, longitude: _lng, ...rest }) => rest);
            setLookupMessage({
              text: 'Locatie gevonden. Controleer de coördinaten.',
              error: false,
            });
          } else {
            setLookupMessage({
              text: result.reason ?? 'Dit adres is niet gevonden. Vul de coördinaten zelf in.',
              error: true,
            });
          }
        },
        onError: (error) => {
          if (version !== lookupVersion.current) return;
          setLookupMessage({
            text:
              error instanceof ApiError ? error.message : 'Zoeken lukte niet. Probeer het opnieuw.',
            error: true,
          });
        },
      },
    );
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const parsed = placeFormSchema.safeParse(values);
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      return;
    }
    setErrors({});
    setFormError(null);
    save.mutate(
      { body: parsed.data, target: place },
      {
        onSuccess: (saved) => {
          toast.success(place ? `${saved.name} opgeslagen.` : `${saved.name} toegevoegd.`);
          onOpenChange(false);
        },
        onError: (error) => setFormError(saveError(error)),
      },
    );
  }

  return (
    <EditPanel
      open={open}
      onOpenChange={onOpenChange}
      title={place ? 'Adres bewerken' : 'Adres toevoegen'}
      footer={
        <>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            Annuleren
          </Button>
          <Button type="submit" form={formId} pending={save.isPending}>
            Opslaan
          </Button>
        </>
      }
    >
      <form id={formId} ref={formRef} noValidate onSubmit={submit}>
        <FormError error={formError} onRefresh={onRefresh} refreshed={refreshed} />
        <FormGrid>
          <label className="flex flex-col gap-2 text-sm font-medium">
            Land
            <NativeSelect
              value={values.countryCode ?? 'NL'}
              onChange={(event) => set('countryCode', event.target.value as 'NL' | 'BE')}
            >
              <option value="NL">Nederland</option>
              <option value="BE">België</option>
            </NativeSelect>
          </label>
          <TextField
            label="Naam"
            value={values.name}
            onChange={(event) => set('name', event.target.value)}
            error={errors.name}
            autoComplete="off"
          />
          <TextField
            label="Adres"
            value={values.address}
            onChange={(event) => set('address', event.target.value)}
            error={errors.address}
            hint="Straat, huisnummer, postcode en plaats."
            autoComplete="off"
          />
          <div className="flex flex-col gap-2">
            <Button
              variant="secondary"
              className="self-start"
              onClick={findLocation}
              pending={lookup.isPending}
            >
              <MapPinIcon aria-hidden="true" />
              Locatie zoeken
            </Button>
            <div aria-live="polite">
              {lookupMessage ? (
                <p
                  className={
                    lookupMessage.error
                      ? 'text-qw-meta font-medium text-qw-danger'
                      : 'text-qw-meta text-qw-secondary'
                  }
                >
                  {lookupMessage.text}
                </p>
              ) : null}
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField
              label="Breedtegraad"
              value={values.latitude}
              onChange={(event) => set('latitude', event.target.value)}
              error={errors.latitude}
              inputMode="decimal"
              autoComplete="off"
            />
            <TextField
              label="Lengtegraad"
              value={values.longitude}
              onChange={(event) => set('longitude', event.target.value)}
              error={errors.longitude}
              inputMode="decimal"
              autoComplete="off"
            />
          </div>
          <SwitchField
            label="Standaardvertrekadres"
            checked={values.isDefault}
            onCheckedChange={(checked) => set('isDefault', checked)}
            hint="Nieuwe busjes vertrekken standaard vanaf dit adres."
          />
          <SwitchField
            label="Actief"
            checked={values.active}
            onCheckedChange={(checked) => set('active', checked)}
          />
        </FormGrid>
      </form>
    </EditPanel>
  );
}
