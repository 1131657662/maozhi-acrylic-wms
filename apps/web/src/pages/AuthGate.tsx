import { RequestError } from '../components/RequestError';
import type { ReactNode } from 'react';
import { Navigate, useLocation } from '@umijs/max';
import { Button } from 'antd';
import { useSession } from '../features/auth/use-session';
import { PageDataSkeleton } from '../components/loading/page-data-skeleton';
import { internalDestination } from '../features/outbound/list-route';

export function AuthGate({ children }: { children: ReactNode }) {
  const location = useLocation();
  const { data: session, isLoading, error, refetch } = useSession();
  if (isLoading) return <PageDataSkeleton />;
  if (error)
    return <RequestError type="error" error={error} action={<Button onClick={() => void refetch()}>重试</Button>} />;
  if (!session)
    return (
      <Navigate
        to={`/user/login?redirect=${encodeURIComponent(internalDestination(location.pathname + location.search + location.hash))}`}
        replace
      />
    );
  return <>{children}</>;
}
