import { createQueryKeys } from '@lukemorales/query-key-factory';
import { stockOverviewSchema } from '@wms/contracts';
import { request } from '../../api/client';

export type OverviewView = 'owner' | 'warehouse';

/** 概览是单个只读请求：KPI、货主/仓库视角、构成、上月末对账、最近变动与提示共用同一响应。 */
export const stockOverviewKeys = createQueryKeys('stock-overview', {
  view: (view: OverviewView) => ({
    queryKey: [view],
    queryFn: () => request(`/web/stock/overview?view=${view}`, stockOverviewSchema),
  }),
});
