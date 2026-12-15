import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';

import { Alert } from '@/components/ui/Alert';
import { TextLink } from '@/components/ui/TextLink';
import { acceptInvitation, resetPassword } from '@/features/auth/api';
import { AuthLayout } from '@/features/auth/AuthLayout';
import { SetPasswordForm } from '@/features/auth/pages/SetPasswordForm';
import { takeLinkToken } from '@/features/auth/validation';

export function ResetPasswordPage() {
  const [token] = useState(takeLinkToken);
  const reset = useMutation({
    mutationFn: (password: string) => resetPassword(token ?? '', password),
  });

  return (
    <AuthLayout title="Nieuw wachtwoord instellen">
      {!token ? (
        <>
          <Alert tone="error">Deze link is onvolledig. Vraag een nieuwe herstellink aan.</Alert>
          <TextLink to="/wachtwoord-vergeten" className="self-start">
            Nieuwe link aanvragen
          </TextLink>
        </>
      ) : reset.isSuccess ? (
        <>
          <Alert tone="success">Je wachtwoord is gewijzigd. Log opnieuw in.</Alert>
          <TextLink to="/inloggen" className="self-start">
            Naar inloggen
          </TextLink>
        </>
      ) : (
        <SetPasswordForm
          submitLabel="Wachtwoord opslaan"
          pending={reset.isPending}
          serverError={reset.error?.message}
          onSubmit={({ password }) => reset.mutate(password)}
        />
      )}
    </AuthLayout>
  );
}

export function AcceptInvitationPage() {
  const [token] = useState(takeLinkToken);
  const accept = useMutation({
    mutationFn: ({ name, password }: { name: string; password: string }) =>
      acceptInvitation(token ?? '', name, password),
  });

  return (
    <AuthLayout
      title="Account activeren"
      intro={token && !accept.isSuccess ? 'Kies je naam en een wachtwoord.' : undefined}
    >
      {!token ? (
        <Alert tone="error">
          Deze uitnodigingslink is onvolledig. Vraag de beheerder om een nieuwe uitnodiging.
        </Alert>
      ) : accept.isSuccess ? (
        <>
          <Alert tone="success">Je account is klaar. Log in met je e-mailadres.</Alert>
          <TextLink to="/inloggen" className="self-start">
            Naar inloggen
          </TextLink>
        </>
      ) : (
        <SetPasswordForm
          askName
          submitLabel="Account activeren"
          pending={accept.isPending}
          serverError={accept.error?.message}
          onSubmit={(values) => accept.mutate(values)}
        />
      )}
    </AuthLayout>
  );
}
