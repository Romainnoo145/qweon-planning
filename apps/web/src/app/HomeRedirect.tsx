import { Navigate } from 'react-router';

import { homePathFor } from '@/features/auth/navigation';
import { useMe } from '@/features/auth/session';

export function HomeRedirect() {
  const { data: me } = useMe();
  return <Navigate to={me ? homePathFor(me.role) : '/inloggen'} replace />;
}
