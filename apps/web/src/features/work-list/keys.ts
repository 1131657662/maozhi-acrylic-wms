import { createQueryKeys } from '@lukemorales/query-key-factory';
import { workListSchema } from '@wms/contracts';
import { request } from '../../api/client';

export const workListKeys = createQueryKeys('work-list', {
  detail: (orderId: string) => ({
    queryKey: [orderId],
    queryFn: () => request(`/outbound/${orderId}/work-list`, workListSchema),
  }),
});
