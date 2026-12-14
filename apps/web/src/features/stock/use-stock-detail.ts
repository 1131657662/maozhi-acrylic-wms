import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { stockDetailKeys } from './detail-keys';
import type { ProductDetailParams, WarehouseDetailParams } from './detail-params';

/** P6-5/P17 两个只读详情：一个对象页只发一个汇总请求，KPI、计数与表格共用同一份数据。 */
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
