import type { ReactNode } from 'react';
import { useLocation } from '@umijs/max';
import { Alert, Button, Space, type AlertProps } from 'antd';
import { friendlyError } from '../api/errors';
import { errorCopy } from '../text';
import { internalDestination } from '../features/outbound/list-route';

export function RequestError({
  error,
  retry,
  action,
  title,
  description,
  ...props
}: Omit<AlertProps, 'title'> & {
  error: unknown;
  retry?: () => unknown;
  title?: ReactNode;
}) {
  const location = useLocation();
  const info = friendlyError(error);
  const loginPath = `/user/login?redirect=${encodeURIComponent(
    internalDestination(location.pathname + location.search + location.hash),
  )}`;
  const act = () => {
    if (info.kind === 'UNAUTHORIZED') window.location.assign(loginPath);
    else if (info.kind === 'NOT_FOUND') window.history.back();
    else retry?.();
  };
  return (
    <Alert
      {...props}
      type="error"
      showIcon
      title={title ?? info.message}
      description={
        title ? (
          <>
            {info.message}
            {description && <div>{description}</div>}
          </>
        ) : (
          description
        )
      }
      action={
        action ?? (
          <Space>
            {info.kind !== 'FORBIDDEN' && (retry || ['UNAUTHORIZED', 'NOT_FOUND'].includes(info.kind)) && (
              <Button aria-label={errorCopy[info.kind][1]} onClick={act}>
                {errorCopy[info.kind][1]}
              </Button>
            )}
          </Space>
        )
      }
    />
  );
}
