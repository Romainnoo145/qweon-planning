import { ChevronDownIcon } from 'lucide-react';
import { useId, useState, type FormEvent } from 'react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/Button';
import { EditPanel } from '@/components/ui/EditPanel';
import { TextField } from '@/components/ui/TextField';
import type { Fleet, Vehicle } from '@/features/fleet/api';
import { FormError, FormGrid, SelectField, SwitchField } from '@/features/fleet/components/fields';
import { useFirstInvalidFocus } from '@/features/fleet/components/useFirstInvalidFocus';
import { saveError, type SaveError } from '@/features/fleet/errors';
import {
  fieldErrors,
  NONE,
  vehicleFormSchema,
  vehicleFormValues,
  type VehicleFormValues,
} from '@/features/fleet/forms';
import { useSaveVehicle } from '@/features/fleet/hooks';
import { cn } from '@/lib/utils';
import { ColorField } from '@/features/fleet/components/ColorField';

interface VehiclePanelProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  vehicle?: Vehicle;
  fleet: Fleet;
  onRefresh: () => void;
  /** Het formulier is na een conflict opnieuw gevuld met de nieuwste gegevens. */
  refreshed?: boolean;
}

export function VehiclePanel({
  open,
  onOpenChange,
  vehicle,
  fleet,
  onRefresh,
  refreshed = false,
}: VehiclePanelProps) {
  const formId = useId();
  const extraId = useId();
  const [values, setValues] = useState(() => vehicleFormValues(vehicle, fleet.places));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<SaveError | null>(null);
  const [extraOpen, setExtraOpen] = useState(
    () => vehicle?.volumeM3 != null || vehicle?.loadMeters != null,
  );
  const save = useSaveVehicle();
  const formRef = useFirstInvalidFocus(errors);

  function set<K extends keyof VehicleFormValues>(key: K, value: VehicleFormValues[K]) {
    setValues((current) => ({ ...current, [key]: value }));
  }

  const placeOptions = [
    ...fleet.places
      .filter((place) => place.active)
      .map((place) => ({ value: place.id, label: place.name })),
    { value: NONE, label: 'Geen vertrekadres' },
  ];
  const driverOptions = [
    { value: NONE, label: 'Geen vaste chauffeur' },
    ...fleet.drivers
      .filter((driver) => driver.active)
      .map((driver) => ({ value: driver.id, label: driver.name })),
  ];

  function submit(event: FormEvent) {
    event.preventDefault();
    const parsed = vehicleFormSchema.safeParse(values);
    if (!parsed.success) {
      const next = fieldErrors(parsed.error);
      if (next.volumeM3 || next.loadMeters) setExtraOpen(true);
      setErrors(next);
      return;
    }
    setErrors({});
    setFormError(null);
    save.mutate(
      { body: parsed.data, target: vehicle },
      {
        onSuccess: (saved) => {
          toast.success(vehicle ? `${saved.name} opgeslagen.` : `${saved.name} toegevoegd.`);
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
      title={vehicle ? 'Busje bewerken' : 'Busje toevoegen'}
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
          <TextField
            label="Naam"
            value={values.name}
            onChange={(event) => set('name', event.target.value)}
            error={errors.name}
            autoComplete="off"
          />
          <TextField
            label="Kenteken"
            value={values.plate}
            onChange={(event) => set('plate', event.target.value)}
            error={errors.plate}
            autoComplete="off"
          />
          <TextField
            label="Maximaal gewicht (kg)"
            value={values.capacityKg}
            onChange={(event) => set('capacityKg', event.target.value)}
            error={errors.capacityKg}
            inputMode="numeric"
            autoComplete="off"
          />
          <SelectField
            label="Vertrekadres"
            value={values.depotId}
            onValueChange={(value) => set('depotId', value)}
            options={placeOptions}
            error={errors.depotId}
          />
          <SelectField
            label="Vaste chauffeur"
            value={values.defaultDriverId}
            onValueChange={(value) => set('defaultDriverId', value)}
            options={driverOptions}
            error={errors.defaultDriverId}
          />
          <ColorField
            name={`${formId}-kleur`}
            value={values.color ?? ''}
            onChange={(color) => set('color', color)}
          />
          <SwitchField
            label="Terug naar vertrekadres"
            checked={values.returnToDepot}
            onCheckedChange={(checked) => set('returnToDepot', checked)}
          />
          <SwitchField
            label="Actief"
            checked={values.active}
            onCheckedChange={(checked) => set('active', checked)}
            hint="Een inactief busje wordt niet ingepland."
          />
          <div className="flex flex-col gap-3">
            <Button
              variant="ghost"
              className="-mx-2 justify-between px-2"
              aria-expanded={extraOpen}
              aria-controls={extraId}
              onClick={() => setExtraOpen((current) => !current)}
            >
              Extra beperkingen
              <ChevronDownIcon
                aria-hidden="true"
                className={cn(
                  'transition-transform duration-150 ease-qw',
                  extraOpen && 'rotate-180',
                )}
              />
            </Button>
            <div id={extraId} hidden={!extraOpen} className="flex flex-col gap-4">
              <TextField
                label="Volume (m³)"
                value={values.volumeM3}
                onChange={(event) => set('volumeM3', event.target.value)}
                error={errors.volumeM3}
                hint="Leeg laten als volume niet uitmaakt."
                inputMode="decimal"
                autoComplete="off"
              />
              <TextField
                label="Laadmeters"
                value={values.loadMeters}
                onChange={(event) => set('loadMeters', event.target.value)}
                error={errors.loadMeters}
                hint="Leeg laten als laadmeters niet uitmaken."
                inputMode="decimal"
                autoComplete="off"
              />
            </div>
          </div>
        </FormGrid>
      </form>
    </EditPanel>
  );
}
