import { useState, type FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { TextField } from '@/components/ui/TextField';
import { changePassword } from './api';
import { meQueryKey } from './session';
import { confirmError, newPasswordError } from './validation';
import { apiErrorMessage } from '@/features/team/api';

export function ChangePasswordPanel() {
  const [current, setCurrent] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [errors, setErrors] = useState<{
    current?: string;
    password?: string;
    confirmation?: string;
  }>({});
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const mutation = useMutation({
    mutationFn: () => changePassword(current, password),
    onSuccess: () => {
      setCurrent('');
      setPassword('');
      setConfirmation('');
      queryClient.clear();
      queryClient.setQueryData(meQueryKey, null);
      navigate('/inloggen', {
        replace: true,
        state: { notice: 'Wachtwoord gewijzigd. Log opnieuw in met je nieuwe wachtwoord.' },
      });
    },
  });
  function submit(event: FormEvent) {
    event.preventDefault();
    const next = {
      current: current ? undefined : 'Vul je huidige wachtwoord in.',
      password: newPasswordError(password),
      confirmation: confirmError(password, confirmation),
    };
    setErrors(next);
    if (Object.values(next).some(Boolean)) return;
    mutation.mutate();
  }
  return (
    <form
      onSubmit={submit}
      noValidate
      className="flex flex-col gap-4 border-t border-gray-200 pt-5"
    >
      <h2 className="text-qw-heading">Wachtwoord wijzigen</h2>
      <p className="text-qw-meta text-qw-secondary">
        Na wijzigen log je op alle apparaten opnieuw in.
      </p>
      {mutation.isError ? <Alert tone="error">{apiErrorMessage(mutation.error)}</Alert> : null}
      <TextField
        label="Huidig wachtwoord"
        type="password"
        autoComplete="current-password"
        value={current}
        error={errors.current}
        onChange={(event) => setCurrent(event.target.value)}
      />
      <TextField
        label="Nieuw wachtwoord"
        type="password"
        autoComplete="new-password"
        value={password}
        hint="Minimaal 12 tekens."
        error={errors.password}
        onChange={(event) => setPassword(event.target.value)}
      />
      <TextField
        label="Herhaal wachtwoord"
        type="password"
        autoComplete="new-password"
        value={confirmation}
        error={errors.confirmation}
        onChange={(event) => setConfirmation(event.target.value)}
      />
      <Button type="submit" pending={mutation.isPending}>
        Wachtwoord opslaan
      </Button>
    </form>
  );
}
