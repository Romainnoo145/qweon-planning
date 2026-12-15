import { Navigate, useSearchParams } from 'react-router';
import { BeheerPage } from './BeheerPage';
export function BeheerRoute() {
  const [params] = useSearchParams();
  return params.get('tab') === 'team' ? (
    <Navigate to="/instellingen?tab=team" replace />
  ) : (
    <BeheerPage />
  );
}
