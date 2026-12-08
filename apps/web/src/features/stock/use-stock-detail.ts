import { keepPreviousData, useQuery } from '@tanstack/react-query';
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
