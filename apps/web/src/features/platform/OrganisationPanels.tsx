import { useId, useState, type FormEvent } from 'react';
import { toast } from 'sonner';

import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { EditPanel } from '@/components/ui/EditPanel';
import { TextField } from '@/components/ui/TextField';
import { useCreateOrganisation } from '@/features/platform/api';
import {
  createOrganisationFormSchema,
  renameOrganisationFormSchema,
  type CreateOrganisationForm,
  type Organisation,
} from '@/features/platform/model';
import { apiErrorMessage } from '@/features/team/api';
import { firstFieldErrors } from '@/features/team/model';
import { useLastValue } from '@/features/team/useLastValue';

const EMPTY_CREATE: CreateOrganisationForm = { name: '', adminName: '', adminEmail: '' };

/** Organisatie toevoegen: maakt de organisatie aan en nodigt de eerste beheerder uit. */
export function CreateOrganisationPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const formId = useId();
  const create = useCreateOrganisation();
  const [values, setValues] = useState<CreateOrganisationForm>(EMPTY_CREATE);
  const [errors, setErrors] = useState<Partial<Record<keyof CreateOrganisationForm, string>>>({});

  function close() {
    setValues(EMPTY_CREATE);
    setErrors({});
    create.reset();
    onClose();
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const parsed = createOrganisationFormSchema.safeParse(values);
    if (!parsed.success) {
      setErrors(firstFieldErrors<keyof CreateOrganisationForm>(parsed.error));
      return;
    }
    setErrors({});
    create.mutate(parsed.data, {
      onSuccess: (organisation) => {
        toast.success(`${organisation.name} is toegevoegd`, {
          description: `Uitnodiging verstuurd naar ${parsed.data.adminEmail}`,
        });
        close();
      },
    });
  }

  return (
    <EditPanel
      open={open}
      onOpenChange={(next) => {
        if (!next) close();
      }}
      title="Organisatie toevoegen"
      description="De beheerder krijgt een mail met een link om een wachtwoord te kiezen."
      footer={
        <>
          <Button variant="secondary" onClick={close}>
            Annuleren
          </Button>
          <Button type="submit" form={formId} pending={create.isPending}>
            Toevoegen
          </Button>
        </>
      }
    >
      <form id={formId} noValidate onSubmit={submit} className="flex flex-col gap-4 pt-1">
        {create.isError ? <Alert tone="error">{apiErrorMessage(create.error)}</Alert> : null}
        <TextField
          label="Organisatienaam"
          autoComplete="organization"
          value={values.name}
          error={errors.name}
          onChange={(event) => setValues({ ...values, name: event.target.value })}
        />
        <TextField
          label="Naam beheerder"
          autoComplete="off"
          value={values.adminName}
          error={errors.adminName}
          onChange={(event) => setValues({ ...values, adminName: event.target.value })}
        />
        <TextField
          label="E-mail beheerder"
          type="email"
          autoComplete="off"
          value={values.adminEmail}
          error={errors.adminEmail}
          onChange={(event) => setValues({ ...values, adminEmail: event.target.value })}
        />
      </form>
    </EditPanel>
  );
}

/** Naam wijzigen; opslaan gaat optimistisch via de pagina. */
export function RenameOrganisationPanel({
  organisation,
  onClose,
  onSave,
}: {
  organisation: Organisation | null;
  onClose: () => void;
  onSave: (organisation: Organisation, name: string) => void;
}) {
  const formId = useId();
  const [name, setName] = useState<string | null>(null);
  const [error, setError] = useState<string | undefined>(undefined);
  const shown = useLastValue(organisation);
  const value = name ?? shown?.name ?? '';

  function close() {
    setName(null);
    setError(undefined);
    onClose();
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!organisation) return;
    const parsed = renameOrganisationFormSchema.safeParse({ name: value });
    if (!parsed.success) {
      setError(firstFieldErrors<'name'>(parsed.error).name);
      return;
    }
    if (parsed.data.name !== organisation.name) onSave(organisation, parsed.data.name);
    close();
  }

  return (
    <EditPanel
      open={organisation !== null}
      onOpenChange={(open) => {
        if (!open) close();
      }}
      title="Naam wijzigen"
      footer={
        <>
          <Button variant="secondary" onClick={close}>
            Annuleren
          </Button>
          <Button type="submit" form={formId}>
            Opslaan
          </Button>
        </>
      }
    >
      <form id={formId} noValidate onSubmit={submit} className="flex flex-col gap-4 pt-1">
        <TextField
          label="Organisatienaam"
          autoComplete="organization"
          value={value}
          error={error}
          onChange={(event) => setName(event.target.value)}
        />
      </form>
    </EditPanel>
  );
}

/** Bevestiging voor opschorten: iedereen in de organisatie wordt direct uitgelogd. */
export function SuspendOrganisationPanel({
  organisation,
  onClose,
  onConfirm,
}: {
  organisation: Organisation | null;
  onClose: () => void;
  onConfirm: (organisation: Organisation) => void;
}) {
  const shown = useLastValue(organisation);
  return (
    <EditPanel
      open={organisation !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={`${shown?.name ?? 'Organisatie'} opschorten?`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Annuleren
          </Button>
          <Button
            variant="destructive"
            onClick={() => {
              if (organisation) onConfirm(organisation);
              onClose();
            }}
          >
            Opschorten
          </Button>
        </>
      }
    >
      <p className="text-qw-body">
        Alle gebruikers van {shown?.name} worden direct uitgelogd, ook chauffeurs in de app. Niemand
        kan weer inloggen tot je de organisatie heractiveert.
      </p>
    </EditPanel>
  );
}
