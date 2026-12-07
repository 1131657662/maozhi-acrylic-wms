import { createQueryKeys } from '@lukemorales/query-key-factory';
import { stockOverviewSchema } from '@wms/contracts';
import { request } from '../../api/client';

/** 概览是单个只读请求：KPI、每仓、最近变动与提示共用同一快照。 */
export const stockOverviewKeys = createQueryKeys('stock-overview', {
  view: () => ({
    queryKey: ['view'],
    queryFn: () => request('/web/stock/overview', stockOverviewSchema),
  }),
});
