import { useMemo } from 'react';
import { useQueries } from '@tanstack/react-query';
import type { Workbench, WorkbenchTodo } from '@wms/contracts';
import { outboundKeys } from '../outbound/keys';
import { p51Keys } from '../outbound/p5-1/keys';

const NO_ITEMS: WorkbenchTodo[] = [];

function orderIdOf(href: string): string {
  return /\/outbound\/([^/?#]+)/.exec(href)?.[1] ?? '';
}

/**
 * P5-1 O10：工作台「待发货」可见项只保留仍有待发数量或存在活动趟次的单。
 * t10 起 API count 已按全量剩余>0 计算；Web 只过滤 top-N 可见项，不再按可见项扣减计数。
 * 读取失败时保守保留，避免误吞待办。
 */
export function useOutboundO10(data: Workbench): Workbench {
  const pending = data.pending.data;
  const items = pending?.outbound.items ?? NO_ITEMS;
  const ids = useMemo(() => items.map((item) => orderIdOf(item.href)), [items]);
  const details = useQueries({
    queries: ids.map((id) => ({
      ...outboundKeys.detail(id),
      enabled: Boolean(id),
      staleTime: 30_000,
      retry: false,
      refetchOnWindowFocus: false,
    })),
  });
  const trips = useQueries({
    queries: ids.map((id) => ({
      ...p51Keys.trips(id),
      enabled: Boolean(id),
      staleTime: 30_000,
      retry: false,
      refetchOnWindowFocus: false,
    })),
  });
  if (!pending) return data;
  let removed = 0;
  const visible = items.filter((_, index) => {
    const detail = details[index]?.data;
    if (!detail) return true;
    const trip = trips[index]?.data;
    // 趟次读取尚未完成或旧库不可用时按「可能有活动趟」保留，不让待办闪没。
    const activeTrip = trip ? Boolean(trip.current) : true;
    if (detail.remainingPackages > 0 || detail.remainingWeightGrams > 0 || activeTrip) return true;
    removed += 1;
    return false;
  });
  if (!removed) return data;
  return {
    ...data,
    pending: {
      ...data.pending,
      data: {
        ...pending,
        outbound: {
          ...pending.outbound,
          items: visible,
        },
      },
    },
  };
}
