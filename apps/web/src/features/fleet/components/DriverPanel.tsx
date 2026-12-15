import { useId, useState, type FormEvent } from 'react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/Button';
import { EditPanel } from '@/components/ui/EditPanel';
import { TextField } from '@/components/ui/TextField';
import type { Driver, DriverResult } from '@/features/fleet/api';
import { FormError, FormGrid, SwitchField } from '@/features/fleet/components/fields';
import { useFirstInvalidFocus } from '@/features/fleet/components/useFirstInvalidFocus';
import { saveError, type SaveError } from '@/features/fleet/errors';
import {
  driverFormSchema,
  driverFormValues,
  fieldErrors,
  type DriverFormValues,
} from '@/features/fleet/forms';
import { useSaveDriver } from '@/features/fleet/hooks';

interface DriverPanelProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  driver?: Driver;
  onRefresh: () => void;
  /** Het formulier is na een conflict opnieuw gevuld met de nieuwste gegevens. */
  refreshed?: boolean;
  /** Krijgt het antwoord mee, inclusief een eenmalig `initialPassword`. */
  onSaved: (driver: DriverResult) => void;
}

export function DriverPanel({
  open,
  onOpenChange,
  driver,
  onRefresh,
  refreshed = false,
  onSaved,
}: DriverPanelProps) {
  const formId = useId();
  const [values, setValues] = useState(() => driverFormValues(driver));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<SaveError | null>(null);
  const save = useSaveDriver();
  const formRef = useFirstInvalidFocus(errors);

  function set<K extends keyof DriverFormValues>(key: K, value: DriverFormValues[K]) {
    setValues((current) => ({ ...current, [key]: value }));
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const parsed = driverFormSchema.safeParse(values);
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      return;
    }
    setErrors({});
    setFormError(null);
    save.mutate(
      { body: parsed.data, target: driver },
      {
        onSuccess: (saved) => {
          toast.success(driver ? `${saved.name} opgeslagen.` : `${saved.name} toegevoegd.`);
          onSaved(saved);
        },
        onError: (error) => setFormError(saveError(error)),
      },
    );
  }

  return (
    <EditPanel
      open={open}
      onOpenChange={onOpenChange}
      title={driver ? 'Chauffeur bewerken' : 'Chauffeur toevoegen'}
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
            label="E-mailadres"
            type="email"
            value={values.email}
            onChange={(event) => set('email', event.target.value)}
            error={errors.email}
            autoComplete="off"
          />
          <TextField
            label="Telefoon"
            type="tel"
            value={values.phone}
            onChange={(event) => set('phone', event.target.value)}
            error={errors.phone}
            autoComplete="off"
          />
          <SwitchField
            label="App-toegang"
            checked={values.appAccess}
            onCheckedChange={(checked) => set('appAccess', checked)}
            hint="Hiervoor is een e-mailadres nodig. Je krijgt daarna eenmalig een wachtwoord te zien."
          />
          <SwitchField
            label="Actief"
            checked={values.active}
            onCheckedChange={(checked) => set('active', checked)}
            hint="Een inactieve chauffeur kun je niet aan een busje koppelen."
          />
        </FormGrid>
      </form>
    </EditPanel>
  );
}
