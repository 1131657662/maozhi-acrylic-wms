import type {
  ReportBalance,
  ReportGroupBy,
  ReportMonthlyRow,
  ReportStockSummaryQuery,
} from '@wms/contracts';
import { reportBalanceSchema } from '@wms/contracts';
import type { Cell, LedgerEvent, Projection } from './types.ts';
import { emptyMonth } from './periods.ts';
import { addExact } from './arithmetic.ts';
import { totalBalance } from './totals.ts';

const identityKeys = new Set([
  'id',
  'period',
  'period',
  'warehouseCode',
  'warehouseName',
  'productCode',
  'productName',
  'ownerCode',
  'ownerName',
  'groupBy',
  'timeStatus',
  'checkState',
  'reasons',
  'source',
]);
const nullPropagating = new Set([
  'openingPackages',
  'openingGrams',
  'closingPackages',
  'closingGrams',
  'differencePackages',
  'differenceGrams',
  'inboundDocuments',
  'outboundDocuments',
  'inboundReversals',
  'outboundReversals',
]);
export type SummaryRowDraft = ReportMonthlyRow & {
  ownerCode: string;
  ownerName: string;
  groupBy: ReportGroupBy;
};

function ownerOf(cell: Cell): { ownerCode: string; ownerName: string } {
  return {
    ownerCode: cell.ownerCode ?? '',
    ownerName: cell.ownerName ?? '历史未记录',
  };
}

export function productRows(projection: Projection): SummaryRowDraft[] {
  const rows: SummaryRowDraft[] = [];
  for (const cell of projection.cells.values()) {
    const owner = ownerOf(cell);
    for (const [period, row] of cell.periods) {
      if (period === 'range') continue;
      rows.push({
        ...row,
        ...owner,
        groupBy: 'product',
        id: rowId('product', owner.ownerCode, cell.warehouseCode, cell.productCode, period),
      });
    }
  }
  return rows;
}

function rowId(
  groupBy: ReportGroupBy,
  ownerCode: string,
  warehouseCode: string,
  productCode: string,
  period: string,
): string {
  return JSON.stringify([groupBy, ownerCode, warehouseCode, productCode, period]);
}

function mergeGroup(
  groupBy: ReportGroupBy,
  period: string,
  ownerCode: string,
  ownerName: string,
  warehouseCode: string,
  warehouseName: string,
  productCode: string,
  productName: string,
  parts: SummaryRowDraft[],
): SummaryRowDraft {
  const row = emptyMonth(
    {
      warehouseCode,
      warehouseName,
      productCode,
      productName,
      ...(ownerCode !== '' || ownerName !== '' ? { ownerCode, ownerName } : {}),
    },
    period,
  ) as SummaryRowDraft;
  const merged = { ...row, ownerCode, ownerName, groupBy } as SummaryRowDraft;
  const seenNullKeys = new Set<string>();
  Object.assign(merged, {
    period,
    warehouseCode,
    warehouseName,
    productCode,
    productName,
    id: rowId(groupBy, ownerCode, warehouseCode, productCode, period),
  });
  for (const part of parts) {
    for (const [key, value] of Object.entries(part)) {
      if (identityKeys.has(key)) continue;
      if (nullPropagating.has(key)) {
        if (!seenNullKeys.has(key)) {
          (merged as unknown as Record<string, unknown>)[key] = value;
          seenNullKeys.add(key);
          continue;
        }
        const current = (merged as unknown as Record<string, unknown>)[key];
        (merged as unknown as Record<string, unknown>)[key] =
          value === null || current === null ? null : addExact(Number(current), Number(value));
        continue;
      }
      if (typeof value === 'number') {
        const current = Number((merged as unknown as Record<string, number>)[key] ?? 0);
        (merged as unknown as Record<string, number>)[key] = addExact(current, value);
      }
    }
    if (part.checkState === '不可验证') merged.checkState = '不可验证';
    for (const reason of part.reasons) if (!merged.reasons.includes(reason) && merged.reasons.length < 12) merged.reasons.push(reason);
    if (part.timeStatus !== 'UTC → 上海时间') merged.timeStatus = part.timeStatus;
  }
  merged.netPackages = addExact(merged.inboundPackages, -merged.outboundPackages);
  merged.netGrams = addExact(merged.inboundGrams, -merged.outboundGrams);
  if (parts.every((part) => part.differencePackages !== null && part.differenceGrams !== null)) {
    merged.differencePackages = addExact(...parts.map((part) => part.differencePackages!));
    merged.differenceGrams = addExact(...parts.map((part) => part.differenceGrams!));
  } else {
    merged.differencePackages = null;
    merged.differenceGrams = null;
    if (!merged.reasons.includes('分组内存在不可验证的期初/期末，差额不补 0')) {
      merged.reasons.push('分组内存在不可验证的期初/期末，差额不补 0');
    }
    merged.checkState = '不可验证';
  }
  return merged;
}

export function groupRows(rows: SummaryRowDraft[], groupBy: ReportGroupBy): SummaryRowDraft[] {
  if (groupBy === 'product') return rows;
  const groups = new Map<string, SummaryRowDraft[]>();
  for (const row of rows) {
    const key =
      groupBy === 'warehouse'
        ? JSON.stringify([row.ownerCode, row.warehouseCode, row.period])
        : JSON.stringify([row.ownerCode, row.period]);
    const group = groups.get(key) ?? [];
    group.push(row);
    groups.set(key, group);
  }
  return [...groups.values()].map((group) => {
    const first = group[0]!;
    return mergeGroup(
      groupBy,
      first.period,
      first.ownerCode,
      first.ownerName,
      groupBy === 'warehouse' ? first.warehouseCode : '',
      groupBy === 'warehouse' ? first.warehouseName : '',
      '',
      '',
      group,
    );
  });
}

interface DocumentStat {
  inbound: Set<string>;
  outbound: Set<string>;
  inboundReversals: Set<string>;
  outboundReversals: Set<string>;
  missingInbound: boolean;
  missingOutbound: boolean;
}
function emptyDocumentStat(): DocumentStat {
  return {
    inbound: new Set(),
    outbound: new Set(),
    inboundReversals: new Set(),
    outboundReversals: new Set(),
    missingInbound: false,
    missingOutbound: false,
  };
}
function recordDocument(
  stat: DocumentStat,
  event: Pick<LedgerEvent, 'family' | 'reverse' | 'documentId' | 'orderNo' | 'operationId' | 'id'>,
): void {
  if (event.family !== 'inbound' && event.family !== 'outbound') return;
  if (event.reverse) {
    const ids = event.family === 'inbound' ? stat.inboundReversals : stat.outboundReversals;
    ids.add(event.operationId ?? event.id);
    return;
  }
  const id = event.documentId || event.orderNo;
  if (id) (event.family === 'inbound' ? stat.inbound : stat.outbound).add(id);
  else if (event.family === 'inbound') stat.missingInbound = true;
  else stat.missingOutbound = true;
}
export interface DocumentEvent {
  ownerCode: string;
  warehouseCode: string;
  productCode: string;
  /** 本地自然日（上海），用于按 fromDay/toDay 截断，而不是只按月。 */
  day: string;
  month: string;
  family: LedgerEvent['family'];
  reverse: boolean;
  documentId: string | null;
  orderNo: string;
  operationId: string | null;
  id: string;
}
export function postedDocumentEvents(cells: Cell[]): DocumentEvent[] {
  const events: DocumentEvent[] = [];
  for (const cell of cells)
    for (const event of cell.events ?? [])
      if (event.localTime)
        events.push({
          ownerCode: cell.ownerCode ?? '',
          warehouseCode: cell.warehouseCode,
          productCode: cell.productCode,
          day: event.localTime.slice(0, 10),
          month: event.localTime.slice(0, 7),
          family: event.family,
          reverse: event.reverse,
          documentId: event.documentId,
          orderNo: event.orderNo,
          operationId: event.operationId,
          id: event.id,
        });
  return events;
}
/** 单数按业务单号去重：分组时不能把各行单数相加（REPORTS_PAGE_SPEC §0.4）。 */
export function applyDocumentCounts(
  rows: SummaryRowDraft[],
  events: DocumentEvent[],
  groupBy: ReportGroupBy,
  range: { fromDay: string; toDay: string },
): void {
  const rowByKey = new Map<string, SummaryRowDraft>();
  for (const row of rows) {
    const key =
      groupBy === 'owner'
        ? JSON.stringify([row.ownerCode, row.period])
        : groupBy === 'warehouse'
          ? JSON.stringify([row.ownerCode, row.warehouseCode, row.period])
          : JSON.stringify([row.ownerCode, row.warehouseCode, row.productCode, row.period]);
    rowByKey.set(key, row);
  }
  const stats = new Map<string, DocumentStat>();
  const fromMonth = range.fromDay.slice(0, 7),
    toMonth = range.toDay.slice(0, 7);
  for (const event of events) {
    const { day, month } = event;
    if (day < range.fromDay || day > range.toDay) continue;
    if (month < fromMonth || month > toMonth) continue;
    const key =
      groupBy === 'owner'
        ? JSON.stringify([event.ownerCode, month])
        : groupBy === 'warehouse'
          ? JSON.stringify([event.ownerCode, event.warehouseCode, month])
          : JSON.stringify([event.ownerCode, event.warehouseCode, event.productCode, month]);
    if (!rowByKey.has(key)) continue;
    const stat = stats.get(key) ?? emptyDocumentStat();
    recordDocument(stat, event);
    stats.set(key, stat);
  }
  for (const [key, row] of rowByKey) {
    const stat = stats.get(key);
    if (!stat) {
      row.inboundDocuments = 0;
      row.outboundDocuments = 0;
      row.inboundReversals = 0;
      row.outboundReversals = 0;
      continue;
    }
    row.inboundDocuments = stat.missingInbound ? null : stat.inbound.size;
    row.outboundDocuments = stat.missingOutbound ? null : stat.outbound.size;
    row.inboundReversals = stat.inboundReversals.size;
    row.outboundReversals = stat.outboundReversals.size;
  }
}

const sortKeys = {
  period: (row: SummaryRowDraft) => row.period,
  ownerName: (row: SummaryRowDraft) => row.ownerName,
  warehouseCode: (row: SummaryRowDraft) => row.warehouseCode,
  productCode: (row: SummaryRowDraft) => row.productCode,
} as const;

/** P18 收发存 activity：行区间内 inbound/outbound/adjustment/otherMovement 任一绝对量 > 0。 */
const movementKeys = [
  'inboundPackages',
  'inboundGrams',
  'outboundPackages',
  'outboundGrams',
  'adjustmentPackages',
  'adjustmentGrams',
  'otherMovementPackages',
  'otherMovementGrams',
] as const;
export function hasStockMovement(row: SummaryRowDraft): boolean {
  return movementKeys.some((key) => Math.abs(Number(row[key] ?? 0)) > 0);
}
/** activity 排序内的次级稳定量：四类变动的绝对吨数之和。 */
export function stockActivityGrams(row: SummaryRowDraft): number {
  return (
    Math.abs(row.inboundGrams) +
    Math.abs(row.outboundGrams) +
    Math.abs(row.adjustmentGrams) +
    Math.abs(row.otherMovementGrams)
  );
}
const numericSortKeys = new Set(['closingGrams', 'inboundGrams', 'outboundGrams', 'adjustmentGrams']);

export function sortSummaryRows<T extends SummaryRowDraft>(
  rows: T[],
  query: Pick<ReportStockSummaryQuery, 'sortBy' | 'direction'>,
): T[] {
  const sign = query.direction === 'asc' ? 1 : -1;
  const tie = (left: T, right: T) =>
    sign *
    (left.ownerCode.localeCompare(right.ownerCode) ||
      left.warehouseCode.localeCompare(right.warehouseCode) ||
      left.productCode.localeCompare(right.productCode) ||
      left.period.localeCompare(right.period));
  if (query.sortBy === 'activity') {
    return [...rows].sort((left, right) => {
      const leftMoved = hasStockMovement(left) ? 1 : 0,
        rightMoved = hasStockMovement(right) ? 1 : 0;
      if (leftMoved !== rightMoved) return sign * (leftMoved - rightMoved);
      const leftVolume = stockActivityGrams(left),
        rightVolume = stockActivityGrams(right);
      if (leftVolume !== rightVolume) return sign * (leftVolume - rightVolume);
      return tie(left, right);
    });
  }
  if (numericSortKeys.has(query.sortBy)) {
    const key = query.sortBy as 'closingGrams' | 'inboundGrams' | 'outboundGrams' | 'adjustmentGrams';
    return [...rows].sort((left, right) => {
      const leftValue = left[key],
        rightValue = right[key];
      if (leftValue === null || rightValue === null) {
        if (leftValue === rightValue) return tie(left, right);
        // 未知值不参与排序，恒定排在已知值之后。
        return leftValue === null ? 1 : -1;
      }
      if (leftValue !== rightValue) return sign * (leftValue - rightValue);
      return tie(left, right);
    });
  }
  const pick = sortKeys[query.sortBy as keyof typeof sortKeys] ?? sortKeys.period;
  return [...rows].sort((left, right) => sign * pick(left).localeCompare(pick(right)) || tie(left, right));
}

export function summaryTotals(cells: Cell[]): ReportBalance {
  return reportBalanceSchema.parse(totalBalance(cells));
}
