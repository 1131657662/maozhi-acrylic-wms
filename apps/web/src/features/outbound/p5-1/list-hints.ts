import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { WebOutboundRow } from '@wms/contracts';
import { p51Keys } from './keys';

export type TripHint = 'loading' | 'weight_pending' | 'cancelled';

/**
 * 列表趟次提示：同一页未结束出库单合并成一次只读摘要请求，
 * 把「装车中 / 待补重量 / 空车取消」作为状态旁的提示，不新增订单状态。
 */
export function useTripHints(rows: WebOutboundRow[]): Map<string, TripHint> {
  const ids = useMemo(
    () =>
      rows
        .filter((row) => !row.historyReadOnly && ['open', 'partially_shipped'].includes(row.status))
        .map((row) => row.id)
        .sort(),
    [rows],
  );
  const query = useQuery({
    ...p51Keys.tripSummaries(ids),
    enabled: ids.length > 0,
    staleTime: 15_000,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const hints = new Map<string, TripHint>();
  for (const item of query.data?.items ?? []) {
    if (!item.found) continue;
    if (item.currentTrip) {
      hints.set(item.orderId, item.currentTrip.status === 'weight_pending' ? 'weight_pending' : 'loading');
      continue;
    }
    if (item.lastTrip?.status === 'cancelled') hints.set(item.orderId, 'cancelled');
  }
  return hints;
}
