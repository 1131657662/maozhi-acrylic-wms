import { useQuery } from '@tanstack/react-query';
import { stockOverviewKeys } from './overview-keys';

export function useStockOverview() {
  return useQuery({ ...stockOverviewKeys.view(), staleTime: 0, retry: false });
}
