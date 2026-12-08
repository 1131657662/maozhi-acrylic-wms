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
  if (params.page !== undefined) search.set('page', String(params.page));
  if (params.pageSize !== undefined) search.set('pageSize', String(params.pageSize));
  if (params.sortBy) search.set('sortBy', params.sortBy);
  if (params.direction) search.set('direction', params.direction);
  return search;
}

/** 导出忽略分页：同一筛选、全部行 + 合计。 */
export function asOfExportSearch(params: AsOfParams): URLSearchParams {
  const { page: _page, pageSize: _pageSize, ...rest } = params;
  return asOfSearch(rest);
}

export const asOfKeys = createQueryKeys('stock-as-of', {
  view: (params: AsOfParams) => ({
    queryKey: [params],
    queryFn: () => request(`/stock/as-of?${asOfSearch(params)}`, stockAsOfSchema),
  }),
});
