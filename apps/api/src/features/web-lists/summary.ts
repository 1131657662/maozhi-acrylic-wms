import type { WebInboundSummary, WebOutboundSummary } from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { aggregateGrams, type Predicate } from './query.ts';
import { outboundLineQuantities } from './outbound-actual.ts';

/** P8-L：聚合失败只降级合计，不阻断当前页行。 */
export const SUMMARY_FAILURE_REASON = '汇总数据暂时不可用，列表行照常显示，请稍后重试';

export interface ListFacets<S> {
  summary: S | null;
  statusCounts: Record<string, number> | null;
  unknownStatusCount?: number;
  summaryReason: string | null;
}

/** 同一次只读事务内取 summary/statusCounts；任一失败返回 null + 中文原因，行照常返回。 */
export async function listFacets<S>(
  load: () => Promise<{
    summary: S;
    statusCounts: Record<string, number>;
    unknownStatusCount?: number;
  }>,
): Promise<ListFacets<S>> {
  try {
    const { summary, statusCounts, unknownStatusCount } = await load();
    return {
      summary,
      statusCounts,
      ...(unknownStatusCount === undefined ? {} : { unknownStatusCount }),
      summaryReason: null,
    };
  } catch {
    return { summary: null, statusCounts: null, summaryReason: SUMMARY_FAILURE_REASON };
  }
}

/** 其他条件不变、按原始 status 分组；null/空值不混入 tab，由 UI 走未识别入口。 */
export async function statusCountsFor(
  db: Database,
  predicate: Predicate,
  column: string,
): Promise<Record<string, number>> {
  const rows = await db.all(
    `SELECT ${column} AS status,COUNT(*) AS count ${predicate.sql} GROUP BY ${column}`,
    predicate.values,
  );
  const counts: Record<string, number> = {};
  for (const row of rows) if (typeof row.status === 'string') counts[row.status] = Number(row.count);
  return counts;
}

export async function nullStatusCount(db: Database, predicate: Predicate, column: string): Promise<number> {
  const row = await db.get(`SELECT COUNT(*) AS count ${predicate.sql} AND ${column} IS NULL`, predicate.values);
  return Number(row?.count ?? 0);
}

export async function inboundSummaryFor(db: Database, predicate: Predicate): Promise<WebInboundSummary> {
  const sql = predicate.sql.replace(
    'FROM inbound_receipts r',
    'FROM inbound_receipts r LEFT JOIN inbound_lines l ON l.receipt_id=r.id AND l.source_del_flag=0',
  );
  const row = await db.get(
    `SELECT COUNT(DISTINCT r.id) AS documents,COALESCE(SUM(l.packages),0) AS packages,
      SUM(l.weight_tonnes) AS tonnes ${sql}`,
    predicate.values,
  );
  return {
    documents: Number(row?.documents ?? 0),
    packages: Number(row?.packages ?? 0),
    weightGrams: aggregateGrams(row?.tonnes ?? '0.0000'),
  };
}

export async function outboundSummaryFor(db: Database, predicate: Predicate): Promise<WebOutboundSummary> {
  const { packages, grams, cancelledPackages, cancelledGrams } = await outboundLineQuantities(db);
  const sql = predicate.sql.replace(
    'FROM outbound_orders o',
    'FROM outbound_lines l JOIN outbound_orders o ON o.id=l.order_id',
  );
  const remainingPackages = `CASE WHEN o.status IN ('short_closed','cancelled','voided') THEN 0
    ELSE GREATEST(0,l.planned_packages-(${packages})-${cancelledPackages}) END`;
  const remainingGrams = `CASE WHEN o.status IN ('short_closed','cancelled','voided') THEN 0
    ELSE GREATEST(0,l.planned_weight_tonnes*1000000-(${grams})-${cancelledGrams}) END`;
  const row = await db.get(
    `SELECT COUNT(DISTINCT o.id) AS documents,COALESCE(SUM(l.planned_packages),0) AS plannedPackages,
      COALESCE(SUM(l.planned_weight_tonnes),0) AS plannedTonnes,
      COALESCE(SUM(${packages}),0) AS actualPackages,COALESCE(SUM(${grams}),0) AS actualGrams,
      COALESCE(SUM(${remainingPackages}),0) AS remainingPackages,
      COALESCE(SUM(${remainingGrams}),0) AS remainingGrams
      ${sql} AND l.source_del_flag=0`,
    predicate.values,
  );
  return {
    documents: Number(row?.documents ?? 0),
    plannedPackages: Number(row?.plannedPackages ?? 0),
    plannedWeightGrams: Math.round(Number(row?.plannedTonnes ?? 0) * 1_000_000),
    actualPackages: Number(row?.actualPackages ?? 0),
    actualWeightGrams: Math.round(Number(row?.actualGrams ?? 0)),
    remainingPackages: Number(row?.remainingPackages ?? 0),
    remainingWeightGrams: Math.round(Number(row?.remainingGrams ?? 0)),
  };
}
