import { useRef, useState, type FormEvent } from 'react';

import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { TextField } from '@/components/ui/TextField';
import { confirmError, newPasswordError, PASSWORD_MIN_CHARS } from '@/features/auth/validation';

interface SetPasswordFormProps {
  askName?: boolean;
  submitLabel: string;
  pending: boolean;
  serverError?: string;
  onSubmit: (values: { name: string; password: string }) => void;
}

interface FieldErrors {
  name?: string;
  password?: string;
  confirmation?: string;
}

/** Gedeeld formulier voor wachtwoord herstellen en uitnodiging accepteren. */
export function SetPasswordForm({
  askName = false,
  submitLabel,
  pending,
  serverError,
  onSubmit,
}: SetPasswordFormProps) {
  const nameRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const confirmationRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [errors, setErrors] = useState<FieldErrors>({});

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next: FieldErrors = {
      name: askName && !name.trim() ? 'Vul je naam in.' : undefined,
      password: newPasswordError(password),
      confirmation: confirmError(password, confirmation),
    };
    setErrors(next);
    if (next.name) return nameRef.current?.focus();
    if (next.password) return passwordRef.current?.focus();
    if (next.confirmation) return confirmationRef.current?.focus();
    onSubmit({ name: name.trim(), password });
  }

  return (
    <form noValidate onSubmit={handleSubmit} className="flex flex-col gap-5">
      {serverError ? <Alert tone="error">{serverError}</Alert> : null}
      {askName ? (
        <TextField
          ref={nameRef}
          label="Naam"
          name="name"
          autoComplete="name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          error={errors.name}
        />
      ) : null}
      <TextField
        ref={passwordRef}
        label="Nieuw wachtwoord"
        type="password"
        name="new-password"
        autoComplete="new-password"
        hint={`Minimaal ${PASSWORD_MIN_CHARS} tekens.`}
        value={password}
        onChange={(event) => setPassword(event.target.value)}
        error={errors.password}
      />
      <TextField
        ref={confirmationRef}
        label="Herhaal wachtwoord"
        type="password"
        name="confirm-password"
        autoComplete="new-password"
        value={confirmation}
        onChange={(event) => setConfirmation(event.target.value)}
        error={errors.confirmation}
      />
      <Button type="submit" pending={pending} className="mt-1 w-full">
        {submitLabel}
      </Button>
    </form>
  );
}
