import {
  ACCOUNTING_PERIOD_PENDING_LIMIT,
  accountingPeriodPendingSchema,
  accountingPeriodText,
  periodFirstDay,
  periodLastDay,
  type AccountingPeriodPending,
} from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { decimalSumToGrams } from '../../db/weight.ts';
import { effectiveBusinessDateSql } from '../date-corrections/projection.ts';
import { outboundActuals } from '../web-lists/outbound-actual.ts';

export interface PeriodPendingCount {
  inbound: number;
  outbound: number;
}

/**
 * P3-0d 关账待确认口径：与截止库存待确认清单一致，按**有效业务日**（最新日期更正 > 单据业务日期）归月。
 * 入库待确认 = posting_state=pending 且 status=pending；出库待确认 = open/partially_shipped。
 * 没有有效业务日的历史/种子行无法归入任何月份（与 P3-0b 口径一致），不会误拦关账。
 */
export function periodRange(period: string): [string, string] {
  return [periodFirstDay(period), periodLastDay(period)];
}

export async function readPendingDocuments(db: Database, period: string): Promise<AccountingPeriodPending> {
  const [from, to] = periodRange(period);
  const [inbound, outbound] = await Promise.all([readPendingInbound(db, from, to), readPendingOutbound(db, from, to)]);
  return accountingPeriodPendingSchema.parse({ inbound, outbound });
}

/** 期间列表用的批量待确认数量：一次 SQL 按有效业务日分组，避免逐月查询。 */
export async function readPendingCounts(db: Database, periods: string[]): Promise<Map<string, PeriodPendingCount>> {
  if (!periods.length) return new Map();
  const sorted = [...periods].sort();
  const [from] = periodRange(sorted[0]!);
  const [, to] = periodRange(sorted.at(-1)!);
  const inboundDate = effectiveBusinessDateSql('inbound', 'r');
  const outboundDate = effectiveBusinessDateSql('outbound', 'o');
  const rows = await db.all(
    `SELECT period,SUM(inbound) AS inbound,SUM(outbound) AS outbound FROM (
      SELECT DATE_FORMAT(${inboundDate},'%Y-%m') AS period,1 AS inbound,0 AS outbound
      FROM inbound_receipts r
      WHERE r.source_del_flag=0 AND r.posting_state='pending' AND r.status='pending'
        AND ${inboundDate} BETWEEN ? AND ?
      UNION ALL
      SELECT DATE_FORMAT(${outboundDate},'%Y-%m') AS period,0 AS inbound,1 AS outbound
      FROM outbound_orders o
      WHERE o.source_del_flag=0 AND o.status IN ('open','partially_shipped')
        AND ${outboundDate} BETWEEN ? AND ?
    ) x GROUP BY period`,
    [from, to, from, to],
  );
  return new Map(
    rows.map((row) => [
      String(row.period),
      { inbound: Number(row.inbound), outbound: Number(row.outbound) },
    ]),
  );
}

async function readPendingInbound(db: Database, from: string, to: string) {
  const effectiveDate = effectiveBusinessDateSql('inbound', 'r');
  const where = `FROM inbound_receipts r
    JOIN inbound_lines l ON l.receipt_id=r.id AND l.source_del_flag=0
    LEFT JOIN master_warehouses w ON w.code=r.warehouse_code
    LEFT JOIN master_owners o ON o.code=r.owner_code
    WHERE r.source_del_flag=0 AND r.posting_state='pending' AND r.status='pending'
      AND ${effectiveDate} BETWEEN ? AND ?`;
  const total = Number((await db.get(`SELECT COUNT(DISTINCT r.id) AS total ${where}`, [from, to]))?.total ?? 0);
  const rows = await db.all(
    `SELECT r.receipt_no AS documentNo,COALESCE(r.business_date,${effectiveDate}) AS businessDate,
      ${effectiveDate} AS effectiveBusinessDate,
      COALESCE(w.name,r.warehouse_code) AS warehouseName,
      COALESCE(o.name,?) AS ownerName,
      SUM(l.packages) AS packages,SUM(l.weight_tonnes) AS tonnes
      ${where}
      GROUP BY r.id,r.receipt_no,r.business_date,r.warehouse_code,r.owner_code,w.name,o.name
      ORDER BY effectiveBusinessDate,r.receipt_no LIMIT ?`,
    [accountingPeriodText.missingOwner, from, to, ACCOUNTING_PERIOD_PENDING_LIMIT],
  );
  return {
    items: rows.map((row) => ({
      documentNo: String(row.documentNo),
      businessDate: String(row.businessDate),
      effectiveBusinessDate: String(row.effectiveBusinessDate),
      warehouseName: String(row.warehouseName),
      ownerName: String(row.ownerName),
      packages: Number(row.packages),
      weightGrams: decimalSumToGrams(row.tonnes),
    })),
    total,
    truncated: total > rows.length,
  };
}

async function readPendingOutbound(db: Database, from: string, to: string) {
  const effectiveDate = effectiveBusinessDateSql('outbound', 'o');
  const where = `FROM outbound_orders o
    LEFT JOIN master_warehouses w ON w.code=o.warehouse_code
    LEFT JOIN master_owners ow ON ow.code=o.owner_code
    WHERE o.source_del_flag=0 AND o.status IN ('open','partially_shipped')
      AND ${effectiveDate} BETWEEN ? AND ?`;
  const total = Number((await db.get(`SELECT COUNT(*) AS total ${where}`, [from, to]))?.total ?? 0);
  const rows = await db.all(
    `SELECT o.id,o.order_no AS documentNo,COALESCE(o.business_date,${effectiveDate}) AS businessDate,
      ${effectiveDate} AS effectiveBusinessDate,o.status,
      COALESCE(w.name,o.warehouse_code) AS warehouseName,
      COALESCE(ow.name,?) AS ownerName
      ${where} ORDER BY effectiveBusinessDate,o.order_no LIMIT ?`,
    [accountingPeriodText.missingOwner, from, to, ACCOUNTING_PERIOD_PENDING_LIMIT],
  );
  let remaining: Awaited<ReturnType<typeof outboundActuals>> = new Map();
  if (rows.length) remaining = await outboundActuals(db, rows.map((row) => String(row.id)));
  return {
    items: rows.map((row) => {
      const actual = remaining.get(String(row.id));
      return {
        documentNo: String(row.documentNo),
        businessDate: String(row.businessDate),
        effectiveBusinessDate: String(row.effectiveBusinessDate),
        status: String(row.status),
        warehouseName: String(row.warehouseName),
        ownerName: String(row.ownerName),
        packages: actual?.remainingPackages ?? 0,
        weightGrams: actual?.remainingWeightGrams ?? 0,
      };
    }),
    total,
    truncated: total > rows.length,
  };
}
