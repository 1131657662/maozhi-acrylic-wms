import { Link, useLocation } from '@umijs/max';
import { OverflowText } from '../OverflowText';
import type { ReactNode } from 'react';
import { internalDestination, listDestination } from '../../features/outbound/list-route';

export function ListDetailLink({ to, children }: { to: string; children: ReactNode }) {
  const location = useLocation();
  const state = { listReturn: internalDestination(location.pathname + location.search + location.hash) };
  if (typeof children === 'string') return <OverflowText text={children} link={<Link to={to} state={state} />} />;
  return (
    <Link to={to} state={state}>
      {children}
    </Link>
  );
}
export function ListBackLink({ fallback, children }: { fallback: string; children: ReactNode }) {
  const { state }: { state: unknown } = useLocation();
  const value = state && typeof state === 'object' && 'listReturn' in state ? state.listReturn : undefined;
  return <Link to={listDestination(value, fallback)}>{children}</Link>;
}
