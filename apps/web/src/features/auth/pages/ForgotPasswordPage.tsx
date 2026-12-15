import { useMutation } from '@tanstack/react-query';
import { useRef, useState, type FormEvent } from 'react';

import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { TextField } from '@/components/ui/TextField';
import { TextLink } from '@/components/ui/TextLink';
import { requestPasswordReset } from '@/features/auth/api';
import { AuthLayout } from '@/features/auth/AuthLayout';
import { emailError } from '@/features/auth/validation';

export function ForgotPasswordPage() {
  const emailRef = useRef<HTMLInputElement>(null);
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string>();
  const request = useMutation({ mutationFn: requestPasswordReset });

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const problem = emailError(email);
    setError(problem);
    if (problem) return emailRef.current?.focus();
    request.mutate(email.trim());
  }

  return (
    <AuthLayout
      title="Wachtwoord vergeten"
      intro={
        request.isSuccess
          ? undefined
          : 'Je ontvangt een link om een nieuw wachtwoord in te stellen.'
      }
    >
      {request.isSuccess ? (
        <Alert tone="success">
          Als dit e-mailadres bij Qweon bekend is, ontvang je binnen enkele minuten een link om een
          nieuw wachtwoord in te stellen.
        </Alert>
      ) : (
        <form noValidate onSubmit={onSubmit} className="flex flex-col gap-5">
          {request.error ? <Alert tone="error">{request.error.message}</Alert> : null}
          <TextField
            ref={emailRef}
            label="E-mailadres"
            type="email"
            name="email"
            autoComplete="username"
            inputMode="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            error={error}
          />
          <Button type="submit" pending={request.isPending} className="mt-1 w-full">
            Stuur herstellink
          </Button>
        </form>
      )}
      <TextLink to="/inloggen" className="self-start">
        Terug naar inloggen
      </TextLink>
    </AuthLayout>
  );
}
