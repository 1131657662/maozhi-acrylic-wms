import type { PendingItemList, TripDetail, WorkList } from '@wms/contracts';
import type { OutboundDocument } from '../object-header';

export interface LineLoad {
  packages: number;
  weightGrams: number;
}

/**
 * 本趟逐行已记：优先取服务端保存的趟次记录；没有记录的行再取本趟作业清单有效项。
 * 与趟次读模型一致，避免同一行把草稿和作业项重复相加。
 */
export function lineLoads(trip: TripDetail | null, workList: WorkList | null): Map<string, LineLoad> {
  const loads = new Map<string, LineLoad>();
  const recorded = new Set<string>();
  if (trip) {
    for (const line of trip.lines) {
      if (line.disposition === 'unrecorded') continue;
      recorded.add(line.lineId);
      loads.set(line.lineId, {
        packages: line.actualPackages ?? 0,
        weightGrams: line.actualWeightGrams ?? 0,
      });
    }
  }
  if (trip && workList?.session?.tripId === trip.id) {
    for (const item of workList.items) {
      if (item.status !== 'active' || recorded.has(item.lineId)) continue;
      const current = loads.get(item.lineId) ?? { packages: 0, weightGrams: 0 };
      current.packages += item.pieceCount;
      current.weightGrams += item.weightGrams;
      loads.set(item.lineId, current);
    }
  }
  return loads;
}

export function pendingByProduct(
  pending: PendingItemList | null,
  status: 'pending' | 'assigned' | 'active',
): Map<string, number> {
  const counts = new Map<string, number>();
  for (const item of pending?.items ?? []) {
    const matches =
      status === 'active'
        ? item.status === 'pending' || item.status === 'assigned'
        : item.status === status;
    if (!matches) continue;
    counts.set(item.productCode, (counts.get(item.productCode) ?? 0) + 1);
  }
  return counts;
}

/** 有效已发 = 最后一次更正后的有效数量；没有更正时沿用原始已发。 */
export function effectiveShipped(
  order: OutboundDocument,
  line: OutboundDocument['lines'][number],
): { packages: number; weightGrams: number } {
  const effective = order.corrections?.lines.find((entry) => entry.originalLineId === line.id)?.effective;
  return effective ?? { packages: line.actualPackages, weightGrams: line.actualWeightGrams };
}
