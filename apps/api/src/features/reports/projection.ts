import { createHash, type Hash } from 'node:crypto';
import type { ReportQuery } from '@wms/contracts';
import type { Database, Row } from '../../db/mysql.ts';
import type { Cell, Period, Projection } from './types.ts';
import { balanceFields, balanceFrom, dimensionFilter } from './sql.ts';
import { normalizeEvent } from './normalize.ts';
import { cellFor, chainFor, mergeChains, reportPeriods } from './periods.ts';
import { consumeEvent, finishRow } from './accumulate.ts';
import { validateAnchors } from './anchors.ts';
import { totalBalance } from './totals.ts';
import { sourceDiagnostics, hashReferences } from './diagnostics.ts';
import { documentCounts } from './counts.ts';
import { reportSnapshot, snapshotLocalTime, REPORT_BATCH_SIZE, type ReportSnapshot } from './snapshot.ts';
import { recordMonthlyDocument, type MonthlyDocuments } from './monthly-documents.ts';
import { analysisLedger } from './analysis-ledger.ts';
import { stockJournalLayersReady } from '../../db/schema-support.ts';

interface ProjectionState {
  monthlyDocuments: Map<string, MonthlyDocuments>;
  cells: Map<string, Cell>;
  periods: Period[];
  digest: Hash;
  cursor: number;
  missingTime: number;
  historical: boolean;
  detailTotal: number;
  chronological: boolean;
  lastTime: string;
  movement: ReportQuery['movement'];
  captureEvents: boolean;
  snapshot: ReportSnapshot;
  cutoffTime: string;
  turnoverOnly: boolean;
  analysis: boolean;
  layered: boolean;
  byOwner: boolean;
  countDocuments: boolean;
}
function consumeRow(state: ProjectionState, row: Row, event = normalizeEvent(row)): void {
  if (!state.analysis) state.digest.update(JSON.stringify(row));
  state.cursor = event.sequence;
  if (event.deleted) return;
  // 收发存单数按业务单号去重：projection 只选平衡列，这里用 chartDocumentId
  // （入库单/出库单/更正单/来源单号）补齐事件单据身份；历史来源同样适用。
  if (row.chartDocumentId != null) event.documentId = String(row.chartDocumentId);
  const key = state.byOwner
    ? JSON.stringify([event.ownerCode, event.warehouseCode, event.productCode])
    : JSON.stringify([event.warehouseCode, event.productCode]);
  const cell = state.cells.get(key) ?? cellFor(event, state.periods, state.byOwner);
  state.cells.set(key, cell);
  cell.auditTail = event;
  if (event.historical) cell.auditHistoricalTail = event;
  const chain = chainFor(cell, event, state.periods);
  chain.auditTail = event;
  if (event.historical) chain.auditHistoricalTail = event;
  if (event.localTime && event.localTime > state.cutoffTime) {
    chain.hasLaterEvents = true;
    cell.hasLaterEvents = true;
    return;
  }
  state.historical ||= event.historical;
  if (!event.localTime) state.missingTime++;
  if (event.localTime) {
    state.chronological &&= event.localTime >= state.lastTime;
    state.lastTime = event.localTime;
  }
  const range = state.periods[0]!;
  if (!state.analysis && event.localTime && event.localTime >= range.start && event.localTime < range.end)
    recordMonthlyDocument(
      state.monthlyDocuments,
      { ...event, documentId: row.chartDocumentId == null ? null : String(row.chartDocumentId) },
      event.localTime,
    );
  if (
    !state.analysis &&
    event.localTime &&
    event.localTime >= range.start &&
    event.localTime < range.end &&
    ['inbound', 'outbound'].includes(event.family) &&
    (state.movement === 'all' || state.movement === event.family)
  )
    state.detailTotal++;
  if (state.captureEvents) cell.events!.push(event);
  consumeEvent(cell, event, state.periods);
}
async function readEvents(db: Database, state: ProjectionState, query: ReportQuery): Promise<void> {
  const filter = dimensionFilter(query);
  if (state.analysis) {
    for (const event of await analysisLedger(db, state.snapshot, query.owner ?? null, state.layered))
      consumeRow(state, {}, event);
    return;
  }
  for (;;) {
    // A primary-key batch stays bounded; hash joins otherwise sort the remaining ledger on every batch.
    const rows = await db.all(
      `SELECT /*+ NO_BNL(p,w,o) */ STRAIGHT_JOIN ${balanceFields(state.layered)},
       COALESCE(s.inbound_receipt_id,s.order_id,sc.inbound_receipt_id,sc.outbound_order_id,NULLIF(s.source_order_no,'')) AS chartDocumentId
       ${state.turnoverOnly ? balanceFrom(state.layered).replace('FROM stock_journal s', 'FROM stock_journal s FORCE INDEX(PRIMARY)') : balanceFrom(state.layered)}
      WHERE s.id>? AND s.id<=? ${filter.sql} ORDER BY s.id LIMIT ?`,
      [state.cursor, state.snapshot.watermarks.journalMaxId, ...filter.values, REPORT_BATCH_SIZE],
    );
    if (!rows.length) return;
    for (const row of rows) consumeRow(state, row);
  }
}
export interface BuildProjectionOptions {
  captureEvents?: boolean;
  snapshot?: ReportSnapshot;
  turnoverOnly?: boolean;
  analysis?: boolean;
  /** P9 收发存：按 (货主,仓库,商品) 拆分单元，供 groupBy=product|warehouse|owner 汇总。 */
  byOwner?: boolean;
  /** 收发存的单数按业务单号去重，由读取层从事件重算；跳过逐单元 SQL 计数。 */
  countDocuments?: boolean;
}
export async function buildProjection(
  db: Database,
  query: ReportQuery,
  options: BuildProjectionOptions = {},
): Promise<Projection> {
  const snapshot = options.snapshot ?? (await reportSnapshot(db, query));
  const layered = await stockJournalLayersReady(db);
  const state: ProjectionState = {
    monthlyDocuments: new Map(),
    cells: new Map(),
    periods: options.analysis ? reportPeriods(query).slice(0, 1) : reportPeriods(query),
    digest: createHash('sha256'),
    cursor: 0,
    missingTime: 0,
    historical: false,
    detailTotal: 0,
    chronological: true,
    lastTime: '',
    movement: query.movement,
    captureEvents: options.captureEvents ?? false,
    snapshot,
    cutoffTime: snapshotLocalTime(snapshot),
    turnoverOnly: options.turnoverOnly ?? false,
    analysis: options.analysis ?? false,
    layered,
    byOwner: options.byOwner ?? false,
    countDocuments: options.countDocuments ?? true,
  };
  await readEvents(db, state, query);
  // 先按层链重放，再合并为仓品月度行；单数与锚点只作用于合并行。
  for (const cell of state.cells.values()) mergeChains(cell, state.periods);
  if (!options.turnoverOnly && !options.analysis && state.countDocuments)
    await documentCounts(db, state.cells, { query, snapshot: state.snapshot });
  await validateAnchors(db, { ...state, query });
  if (!options.turnoverOnly && !options.analysis) await hashReferences(db, state.digest);
  const diagnostics = await sourceDiagnostics(db, query, state.snapshot);
  state.digest.update(JSON.stringify(diagnostics));
  for (const cell of state.cells.values()) for (const row of cell.periods.values()) finishRow(row);
  return finishProjection(state, query, diagnostics);
}
function finishProjection(
  state: ProjectionState,
  query: ReportQuery,
  diagnostics: Awaited<ReturnType<typeof sourceDiagnostics>>,
): Projection {
  const entries = [...state.cells.values()],
    reconciliation = totalBalance(entries);
  if (diagnostics.unassignedRows) {
    reconciliation.checkState = '不可验证';
    reconciliation.reasons.push('存在无法判定库存来源的流水，未混入有库存资格商品的发生额；需核实基础资料');
  }
  return {
    monthlyDocuments: state.monthlyDocuments,
    snapshot: state.snapshot,
    cells: state.cells,
    layered: state.layered,
    periods: state.analysis ? reportPeriods(query) : state.periods,
    detailTotal: state.detailTotal,
    chronological: state.chronological,
    digest: state.digest.digest('hex'),
    monthly: entries.flatMap((c) => [...c.periods.values()].filter((r) => r.period !== 'range')),
    metadata: {
      source: query.scope ?? query.source!,
      fromDay: query.fromDay,
      toDay: query.toDay,
      watermark: state.cursor,
      timeStatus: state.historical ? '时间未核实' : 'UTC → 上海时间',
      ...diagnostics,
      missingTime: state.missingTime,
      unverifiedCells: entries.filter((c) => c.periods.get('range')!.checkState === '不可验证').length,
      totalCells: entries.length,
      reconciliation,
    },
  };
}
