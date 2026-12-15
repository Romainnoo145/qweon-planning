import { ChangePasswordPanel } from '@/features/auth/ChangePasswordPanel';
import { LogOut } from 'lucide-react';
import { useNavigate } from 'react-router';

import { AccountSummary } from '@/app/AccountSummary';
import { PageHeader } from '@/components/PageHeader';
import { Button } from '@/components/ui/Button';
import { useLogout, useMe } from '@/features/auth/session';

export function AccountPage() {
  const { data: me } = useMe();
  const logout = useLogout();
  const navigate = useNavigate();
  if (!me) return null;

  return (
    <div className="flex min-h-full flex-col">
      <PageHeader title="Account" />
      <section className="mx-4 flex max-w-md flex-col gap-5 rounded-2xl border border-gray-200 bg-white p-5 md:mx-6 md:p-6">
        <AccountSummary me={me} />
        <ChangePasswordPanel />
        <Button
          variant="secondary"
          pending={logout.isPending}
          className="self-start"
          onClick={() =>
            logout.mutate(undefined, {
              onSettled: () => navigate('/inloggen', { replace: true }),
            })
          }
        >
          <LogOut aria-hidden="true" className="size-4" />
          Uitloggen
        </Button>
      </section>
    </div>
  );
}
