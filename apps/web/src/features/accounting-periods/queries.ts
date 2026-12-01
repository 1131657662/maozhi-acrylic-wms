import { createMutationKeys, createQueryKeys } from '@lukemorales/query-key-factory';
import { accountingPeriodDetailSchema, accountingPeriodListSchema } from '@wms/contracts';
import { request } from '../../api/client';
import { PERIOD_UI } from './copy';

/** 期间列表与详情查询；键前缀供关账/重开后统一失效。 */
export const periodKeys = createQueryKeys('accounting-periods', {
  list: (limit: number) => ({
    queryKey: [limit],
    queryFn: ({ signal }) => request(`/accounting-periods?limit=${limit}`, accountingPeriodListSchema, { signal }),
  }),
  detail: (period: string) => ({
    queryKey: [period],
    queryFn: ({ signal }) => request(`/accounting-periods/${period}`, accountingPeriodDetailSchema, { signal }),
  }),
});

export const periodMutations = createMutationKeys('accounting-periods', { close: null, reopen: null });

export const PERIOD_LIST_LIMIT = PERIOD_UI.listMonths;
