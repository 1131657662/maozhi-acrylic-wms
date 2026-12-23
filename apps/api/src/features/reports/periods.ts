import type { ReportQuery, ReportMonthlyRow } from '@wms/contracts';
import type { Period, Cell, CellChain, LedgerEvent } from './types.ts';

export function nextDay(day: string): string {
  return new Date(Date.parse(day) + 86400000).toISOString().slice(0, 10);
}
export function reportPeriods(query: ReportQuery): Period[] {
  const start = query.fromDay + ' 00:00:00',
    end = nextDay(query.toDay) + ' 00:00:00';
  const periods: Period[] = [{ key: 'range', start, end }];
  let month = query.fromDay.slice(0, 7) + '-01';
  while (month <= query.toDay) {
    const next = new Date(Date.parse(month));
    next.setUTCMonth(next.getUTCMonth() + 1);
    const finish = next.toISOString().slice(0, 10);
    periods.push({
      key: month.slice(0, 7),
      start: month + ' 00:00:00' < start ? start : month + ' 00:00:00',
      end: finish + ' 00:00:00' > end ? end : finish + ' 00:00:00',
    });
    month = finish;
  }
  return periods;
}
export function emptyMonth(
  cell: Pick<Cell, 'warehouseCode' | 'warehouseName' | 'productCode' | 'productName'>,
  period: string,
): ReportMonthlyRow {
  return {
    ...cell,
    id: JSON.stringify([period, cell.warehouseCode, cell.productCode]),
    period,
    openingPackages: null,
    openingGrams: null,
    closingPackages: null,
    closingGrams: null,
    differencePackages: null,
    differenceGrams: null,
    inboundPackages: 0,
    inboundGrams: 0,
    outboundPackages: 0,
    outboundGrams: 0,
    adjustmentPackages: 0,
    adjustmentGrams: 0,
    otherMovementPackages: 0,
    otherMovementGrams: 0,
    inboundConfirmedPackages: 0,
    inboundConfirmedGrams: 0,
    inboundReversedPackages: 0,
    inboundReversedGrams: 0,
    outboundConfirmedPackages: 0,
    outboundConfirmedGrams: 0,
    outboundReversedPackages: 0,
    outboundReversedGrams: 0,
    manualPackages: 0,
    manualGrams: 0,
    correctionPackages: 0,
    correctionGrams: 0,
    countPackages: 0,
    countGrams: 0,
    importPackages: 0,
    importGrams: 0,
    unknownPackages: 0,
    unknownGrams: 0,
    netPackages: 0,
    netGrams: 0,
    inboundDocuments: 0,
    outboundDocuments: 0,
    inboundReversals: 0,
    outboundReversals: 0,
    checkState: '可验证',
    reasons: [],
    timeStatus: '已换算为上海时间',
  };
}
export function cellFor(
  event: Pick<LedgerEvent, 'warehouseCode' | 'warehouseName' | 'productCode' | 'productName'> &
    Partial<Pick<LedgerEvent, 'ownerCode' | 'ownerName'>>,
  periods: Period[],
  byOwner = false,
): Cell {
  const identity = {
    warehouseCode: event.warehouseCode,
    warehouseName: event.warehouseName,
    productCode: event.productCode,
    productName: event.productName,
    ...(byOwner
      ? { ownerCode: event.ownerCode ?? '', ownerName: event.ownerName ?? '历史未记录' }
      : {}),
  };
  return {
    ...identity,
    periods: new Map(periods.map((p) => [p.key, emptyMonth(identity, p.key)])),
    chains: new Map(),
    events: [],
    firstTime: null,
    missingTime: false,
  };
}
export function chainFor(cell: Cell, event: LedgerEvent, periods: Period[]): CellChain {
  const existing = cell.chains.get(event.chainKey);
  if (existing) return existing;
  const chain: CellChain = {
    key: event.chainKey,
    layer: event.inventoryLayer,
    periods: new Map(periods.map((p) => [p.key, emptyMonth(identityOf(cell), p.key)])),
    firstTime: null,
    missingTime: false,
    events: [],
    boundaries: new Map(),
  };
  cell.chains.set(chain.key, chain);
  return chain;
}
function identityOf(cell: Cell) {
  return {
    warehouseCode: cell.warehouseCode,
    warehouseName: cell.warehouseName,
    productCode: cell.productCode,
    productName: cell.productName,
    ...(cell.ownerCode !== undefined
      ? { ownerCode: cell.ownerCode, ownerName: cell.ownerName ?? '历史未记录' }
      : {}),
  };
}
export function mark(row: ReportMonthlyRow, reason: string): void {
  row.checkState = '不可验证';
  if (!row.reasons.includes(reason) && row.reasons.length < 12) row.reasons.push(reason);
}
const balanceKeys = ['openingPackages', 'openingGrams', 'closingPackages', 'closingGrams'] as const;
const identityKeys = ['id', 'period', 'warehouseCode', 'warehouseName', 'productCode', 'productName'];
const textKeys = ['checkState', 'reasons', 'timeStatus'];
/** 桶链在首笔之前可证明为 0（044 桶表从空开始）；聚合链保持现有「无证据即空值」。 */
export function finalizeChain(chain: CellChain): void {
  if (chain.layer !== 'bucket') return;
  const first = chain.events[0];
  if (first && (first.beforePackages !== 0 || first.beforeGrams !== 0)) {
    for (const row of chain.periods.values())
      mark(row, '首笔件重流水已有期初件数，缺少更早记录，暂时无法核对。请检查期初库存。');
    return;
  }
  for (const row of chain.periods.values()) {
    if (row.openingPackages === null) row.openingPackages = 0;
    if (row.openingGrams === null) row.openingGrams = 0;
    if (row.closingPackages === null) row.closingPackages = 0;
    if (row.closingGrams === null) row.closingGrams = 0;
  }
}
/** 合并各层链为仓品月度行：数量相加；任一链期初/期末未知则合计未知；不可验证原因合并。 */
export function mergeChains(cell: Cell, periods: Period[]): void {
  for (const chain of cell.chains.values()) finalizeChain(chain);
  const merged = new Map<string, ReportMonthlyRow>();
  for (const period of periods) {
    const row = emptyMonth(identityOf(cell), period.key);
    const parts = [...cell.chains.values()].map((chain) => chain.periods.get(period.key)!);
    const known = new Set(balanceKeys);
    for (const part of parts) {
      for (const [key, value] of Object.entries(part)) {
        if (identityKeys.includes(key) || textKeys.includes(key)) continue;
        if ((balanceKeys as readonly string[]).includes(key)) {
          if (value === null) known.delete(key as (typeof balanceKeys)[number]);
          else if (known.has(key as (typeof balanceKeys)[number]))
            (row as unknown as Record<string, number | null>)[key] =
              ((row as unknown as Record<string, number | null>)[key] ?? 0) + (value as number);
          continue;
        }
        if (typeof value === 'number') {
          const record = row as unknown as Record<string, number>;
          record[key] = (record[key] ?? 0) + value;
        }
      }
      if (part.checkState === '不可验证') row.checkState = '不可验证';
      for (const reason of part.reasons) mark(row, reason);
    if (part.timeStatus !== '已换算为上海时间') row.timeStatus = part.timeStatus;
    }
    for (const key of balanceKeys)
      if (!known.has(key)) (row as unknown as Record<string, number | null>)[key] = null;
    merged.set(period.key, row);
  }
  cell.periods = merged;
  cell.firstTime = [...cell.chains.values()].reduce<string | null>(
    (first, chain) => (!first || (chain.firstTime && chain.firstTime < first) ? (chain.firstTime ?? first) : first),
    null,
  );
  cell.missingTime = [...cell.chains.values()].some((chain) => chain.missingTime);
}
