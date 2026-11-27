import type { ReactNode } from 'react';
import { Badge, Tooltip } from 'antd';
import { MESSAGES, messageCopy as t } from '@wms/contracts';
import { useUnread } from './use-unread';

/** Header bell badge: the only unread entry after the message center left the sider (WEB_UX_SPEC §1.3). */
export function MessageMenuLabel({ children }: { children: ReactNode }) {
  const { data: count, error: countError, isPending: loadingCount } = useUnread();
  const unread = countError || loadingCount ? undefined : count?.unreadCount;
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
