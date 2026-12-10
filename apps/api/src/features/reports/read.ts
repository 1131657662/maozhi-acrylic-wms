import type {
  ReportKind,
  ReportQuery,
  ReportDetailRow,
  ReportMeta,
  ReportMonthlyRow,
  ReportSummary,
} from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { AppError } from '../../shared/errors.ts';
import { hash } from '../../shared/hash.ts';
import { pageResult } from '../web-lists/query.ts';
import { reportSnapshot, rememberReportSnapshot, reportQueryFingerprint } from './snapshot.ts';
import { interactionModel } from './interaction-model.ts';
import { resolveOwnerScope } from '../master-data/owner-filter.ts';
import { addExact } from './arithmetic.ts';
import { kpi, metaBlock, relatedFor, summary } from './envelope.ts';

function validateQuery(query: ReportQuery): void {
  const today = new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);
  if (query.toDay > today)
    throw new AppError('REPORT_FUTURE', '不能将未来日期视为已入账区间，请选择今天或更早的截止日', 422);
}

function documentsOf(rows: ReportDetailRow[]): { documents: number | null; packages: number; grams: number } {
  const ids = new Set<string>();
  let packages = 0,
    grams = 0,
    missing = false;
  for (const row of rows) {
    if (row.documentId) ids.add(row.documentId);
    else if (row.orderNo) ids.add(row.orderNo);
    else missing = true;
    packages = addExact(packages, row.packages);
    grams = addExact(grams, row.weightGrams);
  }
  return { documents: missing ? null : ids.size, packages, grams };
}

function reconciliationKpi(meta: ReportMeta) {
  const difference = meta.reconciliation.differenceGrams;
  return kpi(
    'differenceGrams',
    '对账差额（吨）',
    difference,
    'grams',
    difference === null ? '期初/期末边界证据不足，差额不补 0' : undefined,
  );
}

/** 出入库明细 KPI：单/包/吨 + 净入库 + 对账差额（全筛选范围，不随分页）。 */
export function detailsSummary(rows: ReportDetailRow[], report: ReportMeta): ReportSummary {
  const inbound = documentsOf(rows.filter((row) => row.directionLabel === '入库')),
    outbound = documentsOf(rows.filter((row) => row.directionLabel === '出库')),
    netGrams = addExact(inbound.grams, -outbound.grams);
  return summary(
    [
      kpi('inboundDocuments', '入库单数', inbound.documents, 'documents', inbound.documents === null ? '部分入库流水缺少业务单号，单数不补 0' : undefined),
      kpi('inboundPackages', '入库包数', inbound.packages, 'packages'),
      kpi('inboundGrams', '入库吨数', inbound.grams, 'grams'),
      kpi('outboundDocuments', '出库单数', outbound.documents, 'documents', outbound.documents === null ? '部分出库流水缺少业务单号，单数不补 0' : undefined),
      kpi('outboundPackages', '出库包数', outbound.packages, 'packages'),
      kpi('outboundGrams', '出库吨数', outbound.grams, 'grams'),
      kpi('netGrams', '净入库（吨）', netGrams, 'grams'),
      reconciliationKpi(report),
    ],
    { reconciliation: report.reconciliation },
  );
}

/** 收发存（旧月度）统一 KPI：入库/出库/净入库/期末/对账差额。 */
export function balanceSummary(report: ReportMeta): ReportSummary {
  const balance = report.reconciliation;
  return summary(
    [
      kpi('inboundGrams', '入库（吨）', balance.inboundGrams, 'grams'),
      kpi('outboundGrams', '出库（吨）', balance.outboundGrams, 'grams'),
      kpi('netGrams', '净入库（吨）', addExact(balance.inboundGrams, -balance.outboundGrams), 'grams'),
      kpi(
        'closingGrams',
        '期末（吨）',
        balance.closingGrams,
        'grams',
        balance.closingGrams === null ? '期初/期末边界证据不足，不补 0' : undefined,
      ),
      reconciliationKpi(report),
    ],
    { reconciliation: balance },
  );
}

export function reportReader(kind: ReportKind, query: ReportQuery, exportViewToken?: string) {
  validateQuery(query);
  let model: Awaited<ReturnType<typeof interactionModel>> | undefined;
  let snapshot: Awaited<ReturnType<typeof reportSnapshot>> | undefined;
  return async (db: Database, batch?: { page: number; size: number }) => {
    // Unknown owner codes fail loudly instead of silently returning an empty report (P1_2 §4/§5), including exports.
    await resolveOwnerScope(db, query.owner);
    snapshot ??= await reportSnapshot(db, query, exportViewToken);
    model ??= await interactionModel(db, { kind, query, snapshot });
    const paging = { ...query, page: batch?.page ?? query.page, pageSize: batch?.size ?? query.pageSize };
    const { rows, view, ...metadata } = model;
    const chart = 'chart' in model ? model.chart : { kind: 'none' as const };
    const result = {
      ...pageResult<ReportMonthlyRow | ReportDetailRow>(
        rows.slice((paging.page - 1) * paging.pageSize, paging.page * paging.pageSize),
        rows.length,
        paging,
      ),
      ...metadata,
      ...view,
      chart,
      meta: metaBlock({
        kind,
        query,
        snapshot,
        timeStatus: model.report.timeStatus,
        rowCount: rows.length,
      }),
      summary:
        kind === 'report-details'
          ? detailsSummary(rows as ReportDetailRow[], model.report)
          : balanceSummary(model.report),
      related: relatedFor(kind, query),
    };
    const viewToken = hash(
      JSON.stringify([kind, reportQueryFingerprint(query, snapshot), snapshot.database, model, result]),
    );
    if (!batch) rememberReportSnapshot(viewToken, query, snapshot, { kind, rows, report: model.report, view });
    return { ...result, viewToken };
  };
}
export async function readReport(db: Database, kind: ReportKind, query: ReportQuery) {
  return db.readSnapshot(reportReader(kind, query));
}
