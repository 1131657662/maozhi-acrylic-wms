import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { webStockListSchema } from '@wms/contracts';
import { request } from '../../api/client';
import { stockDetailKeys } from './detail-keys';
import type { ProductDetailParams, WarehouseDetailParams } from './detail-params';

export function useStockWarehouseDetail(code: string, params: WarehouseDetailParams) {
  return useQuery({
    ...stockDetailKeys.warehouse(code, params),
    placeholderData: keepPreviousData,
    staleTime: 0,
    retry: false,
    enabled: code.length > 0,
  });
}

export function useStockProductDetail(code: string, params: ProductDetailParams) {
  return useQuery({
    ...stockDetailKeys.product(code, params),
    placeholderData: keepPreviousData,
    staleTime: 0,
    retry: false,
    enabled: code.length > 0,
  });
}

/**
 * 仓库商品表的服务端行数：复用现有库存列表 total（同筛选），
 * 不用当前页长度推算分页；详情接口本身不含行总数。
 */
export function useStockWarehouseRowTotal(code: string, params: WarehouseDetailParams) {
  const search = new URLSearchParams({
    scope: 'inventory',
    warehouseCodes: code,
    page: '1',
    pageSize: '20',
  });
  if (params.product) search.set('product', params.product);
  if (params.owner.length) search.set('owner', params.owner.join(','));
  return useQuery({
    queryKey: ['stock-detail', 'warehouse-row-total', code, params.owner, params.product],
    queryFn: () => request(`/web/lists/stock?${search}`, webStockListSchema),
    select: (data) => data.total,
    staleTime: 0,
    retry: false,
    enabled: code.length > 0,
  });
}
