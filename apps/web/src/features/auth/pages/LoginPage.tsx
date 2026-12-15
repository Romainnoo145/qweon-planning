import { useRef, useState, type FormEvent } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router';

import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { TextField } from '@/components/ui/TextField';
import { TextLink } from '@/components/ui/TextLink';
import { AuthLayout } from '@/features/auth/AuthLayout';
import { homePathFor } from '@/features/auth/navigation';
import { useLogin, useMe } from '@/features/auth/session';
import { emailError, safeReturnPath } from '@/features/auth/validation';

interface FieldErrors {
  email?: string;
  password?: string;
}

export function LoginPage() {
  const me = useMe();
  const login = useLogin();
  const navigate = useNavigate();
  const location = useLocation();
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<FieldErrors>({});

  const notice = (location.state as { notice?: unknown } | null)?.notice;
  const from = (location.state as { from?: unknown } | null)?.from;
  if (me.data) {
    return <Navigate to={safeReturnPath(from, homePathFor(me.data.role))} replace />;
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next: FieldErrors = {
      email: emailError(email),
      password: password ? undefined : 'Vul je wachtwoord in.',
    };
    setErrors(next);
    if (next.email) return emailRef.current?.focus();
    if (next.password) return passwordRef.current?.focus();
    login.mutate(
      { email: email.trim(), password },
      {
        onSuccess: (user) =>
          navigate(safeReturnPath(from, homePathFor(user.role)), { replace: true }),
      },
    );
  }

  return (
    <AuthLayout title="Inloggen" intro="Plan en volg de ritten van vandaag.">
      {typeof notice === 'string' ? <Alert tone="success">{notice}</Alert> : null}
      <form noValidate onSubmit={onSubmit} className="flex flex-col gap-5">
        {login.error ? <Alert tone="error">{login.error.message}</Alert> : null}
        <TextField
          ref={emailRef}
          label="E-mailadres"
          type="email"
          name="email"
          autoComplete="username"
          inputMode="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          error={errors.email}
        />
        <div className="flex flex-col gap-2">
          <TextField
            ref={passwordRef}
            label="Wachtwoord"
            type="password"
            name="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            error={errors.password}
          />
          <TextLink to="/wachtwoord-vergeten" tone="muted" className="self-end text-qw-meta">
            Wachtwoord vergeten?
          </TextLink>
        </div>
        <Button type="submit" pending={login.isPending} className="mt-1 w-full">
          Inloggen
        </Button>
      </form>
    </AuthLayout>
  );
}
