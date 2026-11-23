import { createQueryKeys } from '@lukemorales/query-key-factory';
import { messageListSchema, messageQuerySchema, unreadCountSchema, type MessageQuery } from '@wms/contracts';
import { request } from '../../api/client';

export type MessageFilters = MessageQuery;

export function messageParams(filters: MessageFilters) {
  const query = new URLSearchParams({ page: String(filters.page) });
  if (filters.type) query.set('type', filters.type);
  if (filters.unread !== undefined) query.set('unread', String(filters.unread));
  return query;
}

export function messageFilters(search: URLSearchParams): MessageFilters {
  const { type, unread, page } = messageQuerySchema.shape;
  return {
    type: type.safeParse(search.get('type')).data,
    unread: unread.safeParse(search.get('unread')).data,
    page: page.safeParse(search.get('page')).data ?? 1,
  };
}
export const messageKeys = createQueryKeys('messages', {
  count: { queryKey: null, queryFn: () => request('/messages/unread-count', unreadCountSchema) },
  list: (filters: MessageFilters) => ({
    queryKey: [filters],
    queryFn: () => request(`/messages?${messageParams(filters)}`, messageListSchema),
  }),
});
