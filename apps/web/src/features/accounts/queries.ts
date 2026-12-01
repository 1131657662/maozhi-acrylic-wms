import { createQueryKeys } from '@lukemorales/query-key-factory';
import { managedAccountListSchema } from '@wms/contracts';
import { request } from '../../api/client';

/** 账号列表：键前缀供新建/停用/启用/重置/改角色后统一失效。 */
export const accountKeys = createQueryKeys('accounts', {
  list: {
    queryKey: null,
    queryFn: ({ signal }) => request('/accounts', managedAccountListSchema, { signal }),
  },
});
