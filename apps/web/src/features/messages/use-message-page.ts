import type { MouseEvent } from 'react';
import { history, useSearchParams } from '@umijs/max';
import { messageCopy as t, type SystemMessage } from '@wms/contracts';
import { useMessages } from './use-messages';
import { useReadMessage } from './use-read-message';
import { useUnread } from './use-unread';
import { messageFilters, messageParams, type MessageFilters } from './keys';

export function useMessagePage() {
  const [search, setSearch] = useSearchParams();
  const filters = messageFilters(search);
  const setFilters = (next: MessageFilters) => setSearch(messageParams(next), { replace: true });
  const query = useMessages(filters);
  const { data: count, error: countError } = useUnread();
  const { mutateAsync: read, isPending: reading, error: readError } = useReadMessage();
  const open = (row: SystemMessage, event: MouseEvent<HTMLAnchorElement>) => {
    const native = event.ctrlKey || event.metaKey || event.shiftKey || event.altKey;
    if (!native) {
      event.preventDefault();
      history.push(row.linkPath);
    }
    // The shared request layer surfaces write errors even after this page unmounts.
    void read(row.id).catch(() => {});
  };
  return {
    filters,
    setFilters,
    query,
    reading,
    readError,
    open,
    description: countError ? t.unknown : count ? t.unreadCount(count.unreadCount) : '…',
    disableAll: !count?.unreadCount || !!countError,
    readAll: () => {
      void read(undefined).catch(() => {});
    },
    changePage: (page: number) => setFilters({ ...filters, page }),
  };
}
