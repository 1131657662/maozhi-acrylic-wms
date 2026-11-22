import { Link, useLocation } from '@umijs/max';
import { OverflowText } from '../OverflowText';
import type { ReactNode } from 'react';
import { Tooltip } from 'antd';
import { ArrowLeftOutlined } from '@ant-design/icons';
import { internalDestination, listDestination } from '../../features/outbound/list-route';

const RETURN_HOVER_DELAY_SECONDS = 0.3;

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
function useListDestination(fallback: string) {
  const { state }: { state: unknown } = useLocation();
  const value = state && typeof state === 'object' && 'listReturn' in state ? state.listReturn : undefined;
  return listDestination(value, fallback);
}

export function ListBackLink({ fallback, children }: { fallback: string; children: ReactNode }) {
  return <Link to={useListDestination(fallback)}>{children}</Link>;
}

export function DetailBackArrow({ fallback, label }: { fallback: string; label: string }) {
  const to = useListDestination(fallback);
  return (
    <Tooltip title={label} placement="bottom" mouseEnterDelay={RETURN_HOVER_DELAY_SECONDS} trigger={['hover', 'focus']}>
      <Link className="document-back-arrow" to={to} aria-label={label}>
        <ArrowLeftOutlined aria-hidden />
      </Link>
    </Tooltip>
  );
}
