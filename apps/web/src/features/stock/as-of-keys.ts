import { createQueryKeys } from '@lukemorales/query-key-factory';
import { stockAsOfSchema, type StockAsOfQuery } from '@wms/contracts';
import { request } from '../../api/client';

/** 截止库存查询条件；owner 为显式货主码数组（界面只显示名称）。 */
export type AsOfParams = Omit<StockAsOfQuery, 'owner'> & { owner?: string[] };

export function asOfSearch(params: AsOfParams): URLSearchParams {
  const search = new URLSearchParams({ date: params.date });
  if (params.warehouse) search.set('warehouse', params.warehouse);
  if (params.product) search.set('product', params.product);
  if (params.owner?.length) search.set('owner', params.owner.join(','));
  return search;
}

export const asOfKeys = createQueryKeys('stock-as-of', {
  view: (params: AsOfParams) => ({
    queryKey: [params],
    queryFn: () => request(`/stock/as-of?${asOfSearch(params)}`, stockAsOfSchema),
  }),
});
