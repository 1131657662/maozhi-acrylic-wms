import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { asOfKeys, type AsOfParams } from './as-of-keys';

/** 截止库存只读查询；切换条件时保留上一份结果，避免表格闪空。 */
export function useStockAsOf(params: AsOfParams) {
  return useQuery({ ...asOfKeys.view(params), placeholderData: keepPreviousData, staleTime: 0, retry: false });
}
