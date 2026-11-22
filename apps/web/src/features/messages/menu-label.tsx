import type { ReactNode } from 'react';
import { Badge, Tooltip, theme } from 'antd';
import { MESSAGES, messageCopy as t } from '@wms/contracts';
import { useUnread } from './use-unread';

export function MessageMenuLabel({ children, header = false }: { children: ReactNode; header?: boolean }) {
  const { token } = theme.useToken();
  const { data: count, error: countError, isPending: loadingCount } = useUnread();
  const unread = countError || loadingCount ? undefined : count?.unreadCount;
  if (header) {
    return (
      <span
        id="header-unread-count"
        data-testid="header-unread-badge"
        aria-label={unread === undefined ? t.unknown : t.unreadCount(unread)}
      >
        <Badge count={unread} size="small" offset={[2, -2]} overflowCount={MESSAGES.badgeMax}>
          {children}
        </Badge>
        {countError && (
          <Tooltip trigger={['hover', 'focus']} title={t.unknown}>
            <span tabIndex={0}>—</span>
          </Tooltip>
        )}
      </span>
    );
  }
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
        <span data-testid="message-unread-badge" aria-label={t.unreadCount(count?.unreadCount ?? 0)}>
          <Badge count={count?.unreadCount} overflowCount={MESSAGES.badgeMax} />
        </span>
      )}
    </span>
  );
}
