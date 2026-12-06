import { useMemo } from 'react';
import { useQueries } from '@tanstack/react-query';
import type { WebOutboundRow } from '@wms/contracts';
import { p51Keys } from './keys';

export type TripHint = 'loading' | 'weight_pending' | 'cancelled';

/**
 * 列表趟次提示：同一页内只对未结束的出库单补一条趟次读取，
 * 把「装车中 / 待补重量 / 空车取消」作为状态旁的提示，不新增订单状态。
 */
export function useTripHints(rows: WebOutboundRow[]): Map<string, TripHint> {
  const targets = useMemo(
    () => rows.filter((row) => !row.historyReadOnly && ['open', 'partially_shipped'].includes(row.status)),
    [rows],
  );
  const queries = useQueries({
    queries: targets.map((row) => ({
      ...p51Keys.trips(row.id),
      staleTime: 15_000,
      retry: false,
      refetchOnWindowFocus: false,
    })),
  });
  // 查询结果数组的引用在部分 react-query 版本里保持稳定，不能只依赖数组本身做 memo。
  const hints = new Map<string, TripHint>();
  targets.forEach((row, index) => {
    const data = queries[index]?.data;
    if (!data) return;
    if (data.current)
      hints.set(row.id, data.current.status === 'weight_pending' ? 'weight_pending' : 'loading');
    else {
      const last = data.items.at(-1);
      if (last?.status === 'cancelled') hints.set(row.id, 'cancelled');
    }
  });
  return hints;
}
