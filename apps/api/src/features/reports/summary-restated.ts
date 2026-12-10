import {
  reportBalanceSchema,
  type ReportMonthlyRow,
  type ReportQuery,
  type ReportView,
  type RestatedBalance,
} from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { hash } from '../../shared/hash.ts';
import { addMovement } from './accumulate.ts';
import { addExact } from './arithmetic.ts';
import { buildBridge } from './bridge.ts';
import { emptyMonth } from './periods.ts';
import { restatedBalance } from './restated-balance.ts';
import { dayInRange, readDatedEvents, type DatedEvent } from './restated-events.ts';
import type { Projection } from './types.ts';
import type { SummaryRowDraft } from './summary-rows.ts';

/**
 * 收发存重述：与月度重述同口径（有效业务日、期初/期末取实际入账边界），
 * 但按 (货主,仓库,商品) 单元重放，供 groupBy 三种口径复用。
 */
export async function buildSummaryRestatement(db: Database, query: ReportQuery, projection: Projection) {
  const events = (await readDatedEvents(db, query, projection)).filter((event) =>
    projection.cells.has(
      JSON.stringify([event.ownerCode ?? '', event.warehouseCode, event.productCode]),
    ),
  );
  const balance = restatedBalance(events);
  const view: ReportView = {
    basis: 'restated',
    inventoryBasis: 'posted',
    watermarks: projection.snapshot.watermarks,
    balanceMode: 'unverifiable',
    bridge: buildBridge(events, query),
    restatedBalance: balance,
  };
  return { events, view, digest: hash(JSON.stringify(events)) };
}

type CountField = 'inboundDocuments' | 'outboundDocuments' | 'inboundReversals' | 'outboundReversals';
function copyCount(row: SummaryRowDraft, event: DatedEvent, counts: Map<string, Set<string>>): void {
  if (event.family !== 'inbound' && event.family !== 'outbound') return;
  const field: CountField = `${event.family}${event.reverse ? 'Reversals' : 'Documents'}`;
  const key = JSON.stringify([row.id, field]),
    ids = counts.get(key) ?? new Set<string>();
  const id = event.reverse ? (event.operationId ?? event.id) : event.documentId || event.orderNo;
  if (!id) {
    row[field] = null;
    return;
  }
  ids.add(id);
  counts.set(key, ids);
  if (row[field] !== null) row[field] = ids.size;
}

function restatedCopy(posted: SummaryRowDraft, balance?: RestatedBalance): SummaryRowDraft {
  const identity = {
    warehouseCode: posted.warehouseCode,
    warehouseName: posted.warehouseName,
    productCode: posted.productCode,
    productName: posted.productName,
    ownerCode: posted.ownerCode,
    ownerName: posted.ownerName,
  };
  const postedBalance = reportBalanceSchema.parse(
    Object.fromEntries(
      Object.keys(reportBalanceSchema.shape).map((key) => [key, posted[key as keyof ReportMonthlyRow]]),
    ),
  );
  return {
    ...(emptyMonth(identity, posted.period) as SummaryRowDraft),
    id: posted.id,
    ownerCode: posted.ownerCode,
    ownerName: posted.ownerName,
    groupBy: posted.groupBy,
    openingPackages: posted.openingPackages,
    openingGrams: posted.openingGrams,
    closingPackages: posted.closingPackages,
    closingGrams: posted.closingGrams,
    differencePackages: posted.differencePackages,
    differenceGrams: posted.differenceGrams,
    checkState: posted.checkState,
    reasons: [...posted.reasons],
    timeStatus: posted.timeStatus,
    postedBalance,
    restatedBalance: balance,
  };
}

/** 重述行：期初/期末/差额保留实际入账边界，收发与单数按有效业务日重算。 */
export function restatedSummaryRows(
  rows: SummaryRowDraft[],
  events: DatedEvent[],
  query: Pick<ReportQuery, 'fromDay' | 'toDay'>,
  balance?: RestatedBalance,
): SummaryRowDraft[] {
  const restated = new Map(
    rows.map((row) => [
      JSON.stringify([row.ownerCode, row.warehouseCode, row.productCode, row.period]),
      restatedCopy(row, balance),
    ]),
  );
  const counts = new Map<string, Set<string>>();
  for (const event of events) {
    if (!dayInRange(event.reportingDate, query)) continue;
    const row = restated.get(
      JSON.stringify([event.ownerCode ?? '', event.warehouseCode, event.productCode, event.reportingDate!.slice(0, 7)]),
    );
    if (!row) continue;
    addMovement(row, event);
    copyCount(row, event, counts);
  }
  for (const row of restated.values()) {
    row.netPackages = addExact(row.inboundPackages, -row.outboundPackages);
    row.netGrams = addExact(row.inboundGrams, -row.outboundGrams);
  }
  return [...restated.values()];
}
