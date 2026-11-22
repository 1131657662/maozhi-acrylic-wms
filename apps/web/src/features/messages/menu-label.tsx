import type { ReactNode } from 'react';
import { Badge, Tooltip, theme } from 'antd';
import { MESSAGES, messageCopy as t } from '@wms/contracts';
import { useUnread } from './use-unread';

export function MessageMenuLabel({ children, header = false }: { children: ReactNode; header?: boolean }) {
  const { token } = theme.useToken();
  const { data: count, error: countError, isPending: loadingCount } = useUnread();
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: token.marginXS }}>
      {children}
      {countError ? (
        <Tooltip trigger={['hover', 'focus']} title={t.unknown}>
          <span tabIndex={0} aria-label={t.unknown}>
            —
          </span>
        </Tooltip>
      ) : loadingCount ? (
        <span aria-label={t.unknown}>…</span>
      ) : (
        <span
          data-testid={header ? 'header-unread-badge' : 'message-unread-badge'}
          aria-label={t.unreadCount(count?.unreadCount ?? 0)}
        >
          <Badge count={count?.unreadCount} overflowCount={MESSAGES.badgeMax} />
        </span>
      )}
    </span>
  );
}
