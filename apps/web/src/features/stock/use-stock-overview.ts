import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { stockOverviewKeys, type OverviewView } from './overview-keys';

/** 切视角时保留旧数据，避免整页骨架闪动；数字仍来自各自响应。 */
export function useStockOverview(view: OverviewView) {
  return useQuery({ ...stockOverviewKeys.view(view), staleTime: 0, retry: false, placeholderData: keepPreviousData });
}
