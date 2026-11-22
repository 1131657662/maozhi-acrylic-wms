import type { ReactNode } from 'react';
import { useSyncExternalStore } from 'react';
import { Badge, theme } from 'antd';
import { useSession } from '../../features/auth/use-session';
import { slotCopy } from './copy';
import { observeSlots, readSlot, slotKeys, type DocumentKind } from './document-slot';

export function DraftBadge({ kind, children }: { kind: DocumentKind; children: ReactNode }) {
  const username = useSession().data?.username;
  const { token } = theme.useToken();
  const present = useSyncExternalStore(
    observeSlots,
    () => {
      try {
        return Boolean(username && readSlot(slotKeys(username, kind)));
      } catch {
        return false;
      }
    },
    () => false,
  );
  return (
    <Badge dot={present} color={token.colorWarning} aria-label={present ? slotCopy.hasDraft : undefined}>
      {children}
    </Badge>
  );
}
