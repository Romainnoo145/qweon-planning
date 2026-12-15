import { Navigate, Outlet, useLocation } from 'react-router';

import { Button } from '@/components/ui/Button';
import { useMe } from '@/features/auth/session';

export function RequireAuth() {
  const me = useMe();
  const location = useLocation();

  if (me.isPending) {
    return (
      <div role="status" aria-live="polite" className="p-6 text-qw-meta text-qw-secondary">
        Qweon laden…
      </div>
    );
  }
  if (me.isError) {
    return (
      <div className="mx-auto flex max-w-[400px] flex-col gap-4 p-6">
        <p role="alert" className="text-qw-body font-medium">
          {me.error.message}
        </p>
        <Button variant="secondary" onClick={() => void me.refetch()} className="self-start">
          Opnieuw proberen
        </Button>
      </div>
    );
  }
  if (!me.data) {
    return <Navigate to="/inloggen" replace state={{ from: location.pathname }} />;
  }
  return <Outlet />;
}
