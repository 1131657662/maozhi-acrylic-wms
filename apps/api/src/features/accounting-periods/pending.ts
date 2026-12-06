import {
  ACCOUNTING_PERIOD_PENDING_LIMIT,
  accountingPeriodPendingSchema,
  accountingPeriodText,
  periodFirstDay,
  periodLastDay,
  type AccountingPeriodCarryover,
  type AccountingPeriodCarryoverOrder,
  type AccountingPeriodPending,
  type AccountingPeriodUnposted,
  type AccountingPeriodUnpostedPendingItem,
  type AccountingPeriodUnpostedSession,
  type AccountingPeriodUnpostedTrip,
} from '@wms/contracts';
import type { Database, Row } from '../../db/mysql.ts';
import { decimalSumToGrams } from '../../db/weight.ts';
import { effectiveBusinessDateSql } from '../date-corrections/projection.ts';
import { outboundActuals } from '../web-lists/outbound-actual.ts';

export interface PeriodPendingCount {
  unposted: number;
  carryover: number;
}

export function periodRange(period: string): [string, string] {
  return [periodFirstDay(period), periodLastDay(period)];
}

/** 活动趟/草稿归月日：有确认业务日用它，否则开趟上海日。 */
function tripDate(alias = 't'): string {
  return `COALESCE(${alias}.business_date,DATE(${alias}.opened_at + INTERVAL 8 HOUR))`;
}

/** 未关闭作业会话归月日：会话创建上海日。 */
function sessionDate(alias = 's'): string {
  return `DATE(${alias}.created_at + INTERVAL 8 HOUR)`;
}

function page<T>(items: T[], total: number) {
  return { items, total, truncated: total > items.length };
}

/**
 * P3-0d/P5-2 关账待处理分类：
 * - `unposted` = 本月已发生但尚未写流水的作业，四类分别计数，任一 >0 阻断；
 * - `carryover` = open/partially_shipped 的剩余待发，只提示、不阻断。
 * 两者都按有效业务日归月；无有效业务日的历史行不猜测、不归月。
 */
export async function readPendingDocuments(db: Database, period: string): Promise<AccountingPeriodPending> {
  const [from, to] = periodRange(period);
  const [inbound, outboundTrips, pendingItems, openSessions] = await Promise.all([
    readPendingInbound(db, from, to),
    readActiveTrips(db, from, to),
    readPendingItems(db, from, to),
    readOpenSessions(db, from, to),
  ]);
  const unposted: AccountingPeriodUnposted = {
    inbound,
    outboundTrips,
    pendingItems,
    openSessions,
    total: inbound.total + outboundTrips.total + pendingItems.total + openSessions.total,
  };
  const carryover = await readCarryover(db, {
    from,
    to,
    excludedOrderIds: (await unpostedOrderIds(db, from, to)).get(period) ?? new Set(),
  });
  return accountingPeriodPendingSchema.parse({ unposted, carryover });
}

/** 期间列表用批量计数：一次按归月日分组，避免逐月查询。 */
export async function readPendingCounts(db: Database, periods: string[]): Promise<Map<string, PeriodPendingCount>> {
  if (!periods.length) return new Map();
  const sorted = [...periods].sort();
  const [from] = periodRange(sorted[0]!);
  const [, to] = periodRange(sorted.at(-1)!);
  const inboundDate = effectiveBusinessDateSql('inbound', 'r');
  const trip = tripDate('t');
  const session = sessionDate('s');
  const rows = await db.all(
    `SELECT period,SUM(inbound) AS inbound,SUM(outboundTrips) AS outboundTrips,
      SUM(pendingItems) AS pendingItems,SUM(openSessions) AS openSessions FROM (
      SELECT DATE_FORMAT(${inboundDate},'%Y-%m') AS period,1 AS inbound,0 AS outboundTrips,
        0 AS pendingItems,0 AS openSessions
      FROM inbound_receipts r
      WHERE r.source_del_flag=0 AND r.posting_state='pending' AND r.status='pending'
        AND ${inboundDate} BETWEEN ? AND ?
      UNION ALL
      SELECT DATE_FORMAT(${trip},'%Y-%m'),0,1,0,0
      FROM outbound_trips t JOIN outbound_orders o ON o.id=t.order_id
      WHERE o.source_del_flag=0 AND o.status NOT IN ('cancelled','voided')
        AND t.status IN ('loading','weight_pending') AND ${trip} BETWEEN ? AND ?
      UNION ALL
      SELECT DATE_FORMAT(${trip},'%Y-%m'),0,0,1,0
      FROM outbound_pending_items p
      JOIN outbound_trips t ON t.id=p.trip_id
      JOIN outbound_orders o ON o.id=p.order_id
      WHERE p.status='pending' AND o.source_del_flag=0 AND o.status NOT IN ('cancelled','voided')
        AND ${trip} BETWEEN ? AND ?
      UNION ALL
      SELECT DATE_FORMAT(${session},'%Y-%m'),0,0,0,1
      FROM outbound_work_sessions s JOIN outbound_orders o ON o.id=s.order_id
      WHERE s.status='open' AND o.source_del_flag=0 AND o.status NOT IN ('cancelled','voided')
        AND ${session} BETWEEN ? AND ?
    ) x GROUP BY period`,
    [from, to, from, to, from, to, from, to],
  );
  const counts = new Map<string, PeriodPendingCount>();
  for (const row of rows)
    counts.set(String(row.period), {
      unposted:
        Number(row.inbound) + Number(row.outboundTrips) + Number(row.pendingItems) + Number(row.openSessions),
      carryover: 0,
    });
  const carryover = await readCarryoverCounts(db, { from, to });
  for (const [period, count] of carryover) {
    const current = counts.get(period) ?? { unposted: 0, carryover: 0 };
    current.carryover = count;
    counts.set(period, current);
  }
  return counts;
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
  return page(
    rows.map((row) => ({
      documentNo: String(row.documentNo),
      businessDate: String(row.businessDate),
      effectiveBusinessDate: String(row.effectiveBusinessDate),
      warehouseName: String(row.warehouseName),
      ownerName: String(row.ownerName),
      packages: Number(row.packages),
      weightGrams: decimalSumToGrams(row.tonnes),
    })),
    total,
  );
}

async function readActiveTrips(db: Database, from: string, to: string) {
  const date = tripDate('t');
  const source = `FROM outbound_trips t
    JOIN outbound_orders o ON o.id=t.order_id
    LEFT JOIN (SELECT trip_id,SUM(packages) AS packages,SUM(weight_grams) AS grams
      FROM outbound_trip_lines GROUP BY trip_id) tl ON tl.trip_id=t.id
    LEFT JOIN master_warehouses w ON w.code=o.warehouse_code
    LEFT JOIN master_owners ow ON ow.code=o.owner_code`;
  const where = `${source}
    WHERE o.source_del_flag=0 AND o.status NOT IN ('cancelled','voided')
      AND t.status IN ('loading','weight_pending') AND ${date} BETWEEN ? AND ?`;
  const total = Number((await db.get(`SELECT COUNT(*) AS total ${where}`, [from, to]))?.total ?? 0);
  const rows = await db.all(
    `SELECT t.id,o.order_no AS documentNo,t.trip_no AS tripNo,t.status,
      t.business_date AS businessDate,${date} AS effectiveBusinessDate,
      COALESCE(w.name,o.warehouse_code) AS warehouseName,
      COALESCE(ow.name,?) AS ownerName,
      COALESCE(tl.packages,0) AS packages,COALESCE(tl.grams,0) AS grams
      ${where}
      ORDER BY effectiveBusinessDate,o.order_no,t.trip_no LIMIT ?`,
    [accountingPeriodText.missingOwner, from, to, ACCOUNTING_PERIOD_PENDING_LIMIT],
  );
  return page(
    rows.map((row): AccountingPeriodUnpostedTrip => ({
      documentNo: String(row.documentNo),
      tripNo: Number(row.tripNo),
      status: String(row.status) as AccountingPeriodUnpostedTrip['status'],
      businessDate: row.businessDate == null ? null : String(row.businessDate),
      effectiveBusinessDate: String(row.effectiveBusinessDate),
      warehouseName: String(row.warehouseName),
      ownerName: String(row.ownerName),
      packages: Number(row.packages),
      weightGrams: Number(row.grams),
    })),
    total,
  );
}

async function readPendingItems(db: Database, from: string, to: string) {
  const date = tripDate('t');
  const where = `FROM outbound_pending_items p
    JOIN outbound_trips t ON t.id=p.trip_id
    JOIN outbound_orders o ON o.id=p.order_id
    LEFT JOIN master_warehouses w ON w.code=o.warehouse_code
    LEFT JOIN master_owners ow ON ow.code=o.owner_code
    WHERE p.status='pending' AND o.source_del_flag=0 AND o.status NOT IN ('cancelled','voided')
      AND ${date} BETWEEN ? AND ?`;
  const total = Number((await db.get(`SELECT COUNT(*) AS total ${where}`, [from, to]))?.total ?? 0);
  const rows = await db.all(
    `SELECT p.id,o.order_no AS documentNo,t.trip_no AS tripNo,
      t.business_date AS businessDate,${date} AS effectiveBusinessDate,
      COALESCE(w.name,o.warehouse_code) AS warehouseName,
      COALESCE(ow.name,?) AS ownerName,p.product_name_snapshot AS productName,
      p.pieces AS packages,p.weight_grams AS weightGrams
      ${where}
      ORDER BY effectiveBusinessDate,o.order_no,t.trip_no,p.created_at LIMIT ?`,
    [accountingPeriodText.missingOwner, from, to, ACCOUNTING_PERIOD_PENDING_LIMIT],
  );
  return page(
    rows.map((row): AccountingPeriodUnpostedPendingItem => ({
      documentNo: String(row.documentNo),
      tripNo: row.tripNo == null ? null : Number(row.tripNo),
      businessDate: row.businessDate == null ? null : String(row.businessDate),
      effectiveBusinessDate: String(row.effectiveBusinessDate),
      warehouseName: String(row.warehouseName),
      ownerName: String(row.ownerName),
      productName: String(row.productName),
      packages: Number(row.packages),
      weightGrams: Number(row.weightGrams),
    })),
    total,
  );
}

async function readOpenSessions(db: Database, from: string, to: string) {
  const date = sessionDate('s');
  const where = `FROM outbound_work_sessions s
    JOIN outbound_orders o ON o.id=s.order_id
    LEFT JOIN outbound_trips t ON t.id=s.trip_id
    LEFT JOIN master_warehouses w ON w.code=o.warehouse_code
    LEFT JOIN master_owners ow ON ow.code=o.owner_code
    WHERE s.status='open' AND o.source_del_flag=0 AND o.status NOT IN ('cancelled','voided')
      AND ${date} BETWEEN ? AND ?`;
  const total = Number((await db.get(`SELECT COUNT(*) AS total ${where}`, [from, to]))?.total ?? 0);
  const rows = await db.all(
    `SELECT s.id,o.order_no AS documentNo,t.trip_no AS tripNo,s.attempt_no AS attemptNo,
      ${date} AS effectiveBusinessDate,
      COALESCE(w.name,o.warehouse_code) AS warehouseName,
      COALESCE(ow.name,?) AS ownerName
      ${where}
      ORDER BY effectiveBusinessDate,o.order_no,s.attempt_no LIMIT ?`,
    [accountingPeriodText.missingOwner, from, to, ACCOUNTING_PERIOD_PENDING_LIMIT],
  );
  return page(
    rows.map((row): AccountingPeriodUnpostedSession => ({
      documentNo: String(row.documentNo),
      tripNo: row.tripNo == null ? null : Number(row.tripNo),
      attemptNo: Number(row.attemptNo),
      effectiveBusinessDate: String(row.effectiveBusinessDate),
      warehouseName: String(row.warehouseName),
      ownerName: String(row.ownerName),
    })),
    total,
  );
}

/** 该区间被 `unposted` 命中的订单（按归月期分组），用于 `carryover` 按单去重。 */
async function unpostedOrderIds(db: Database, from: string, to: string): Promise<Map<string, Set<string>>> {
  const trip = tripDate('t');
  const session = sessionDate('s');
  const rows = await db.all(
    `SELECT DISTINCT period,orderId FROM (
      SELECT DATE_FORMAT(${trip},'%Y-%m') AS period,t.order_id AS orderId
      FROM outbound_trips t JOIN outbound_orders o ON o.id=t.order_id
      WHERE o.source_del_flag=0 AND o.status NOT IN ('cancelled','voided')
        AND t.status IN ('loading','weight_pending') AND ${trip} BETWEEN ? AND ?
      UNION ALL
      SELECT DATE_FORMAT(${trip},'%Y-%m'),p.order_id
      FROM outbound_pending_items p
      JOIN outbound_trips t ON t.id=p.trip_id
      JOIN outbound_orders o ON o.id=p.order_id
      WHERE p.status='pending' AND o.source_del_flag=0 AND o.status NOT IN ('cancelled','voided')
        AND ${trip} BETWEEN ? AND ?
      UNION ALL
      SELECT DATE_FORMAT(${session},'%Y-%m'),s.order_id
      FROM outbound_work_sessions s JOIN outbound_orders o ON o.id=s.order_id
      WHERE s.status='open' AND o.source_del_flag=0 AND o.status NOT IN ('cancelled','voided')
        AND ${session} BETWEEN ? AND ?
    ) x`,
    [from, to, from, to, from, to],
  );
  const result = new Map<string, Set<string>>();
  for (const row of rows) {
    const period = String(row.period);
    const set = result.get(period) ?? new Set<string>();
    set.add(String(row.orderId));
    result.set(period, set);
  }
  return result;
}

async function carryoverCandidates(db: Database, from: string, to: string): Promise<Row[]> {
  const date = effectiveBusinessDateSql('outbound', 'o');
  return db.all(
    `SELECT o.id,o.order_no AS documentNo,o.status,o.business_date AS businessDate,
      ${date} AS effectiveBusinessDate,
      COALESCE(w.name,o.warehouse_code) AS warehouseName,
      COALESCE(ow.name,?) AS ownerName
      FROM outbound_orders o
      LEFT JOIN master_warehouses w ON w.code=o.warehouse_code
      LEFT JOIN master_owners ow ON ow.code=o.owner_code
      WHERE o.source_del_flag=0 AND o.status IN ('open','partially_shipped')
        AND ${date} BETWEEN ? AND ?
      ORDER BY effectiveBusinessDate,o.order_no`,
    [accountingPeriodText.missingOwner, from, to],
  );
}

async function readCarryover(
  db: Database,
  input: { from: string; to: string; excludedOrderIds: Set<string> },
): Promise<AccountingPeriodCarryover> {
  const candidates = await carryoverCandidates(db, input.from, input.to);
  const actuals = await actualsFor(db, candidates.map((row) => String(row.id)));
  const items: AccountingPeriodCarryoverOrder[] = [];
  let count = 0,
    packages = 0,
    weightGrams = 0;
  for (const row of candidates) {
    const id = String(row.id);
    if (input.excludedOrderIds.has(id)) continue;
    const actual = actuals.get(id);
    if (!actual || actual.remainingPackages <= 0) continue;
    count++;
    packages += actual.remainingPackages;
    weightGrams += actual.remainingWeightGrams;
    if (items.length < ACCOUNTING_PERIOD_PENDING_LIMIT)
      items.push({
        documentNo: String(row.documentNo),
        status: String(row.status),
        businessDate: row.businessDate == null ? null : String(row.businessDate),
        effectiveBusinessDate: String(row.effectiveBusinessDate),
        warehouseName: String(row.warehouseName),
        ownerName: String(row.ownerName),
        packages: actual.remainingPackages,
        weightGrams: actual.remainingWeightGrams,
      });
  }
  return { count, packages, weightGrams, items, truncated: count > items.length };
}

async function readCarryoverCounts(
  db: Database,
  range: { from: string; to: string },
): Promise<Map<string, number>> {
  const candidates = await carryoverCandidates(db, range.from, range.to);
  const byPeriod = new Map<string, Set<string>>();
  for (const [period, ids] of await unpostedOrderIds(db, range.from, range.to)) byPeriod.set(period, ids);
  const actuals = await actualsFor(db, candidates.map((row) => String(row.id)));
  const counts = new Map<string, number>();
  for (const row of candidates) {
    const id = String(row.id);
    const period = String(row.effectiveBusinessDate).slice(0, 7);
    if (byPeriod.get(period)?.has(id)) continue;
    const actual = actuals.get(id);
    if (!actual || actual.remainingPackages <= 0) continue;
    counts.set(period, (counts.get(period) ?? 0) + 1);
  }
  return counts;
}

/** `outboundActuals` 的 IN 列表分批，避免超长 SQL；候选订单量远小于流水。 */
async function actualsFor(db: Database, ids: string[]) {
  const result = new Map<string, { remainingPackages: number; remainingWeightGrams: number }>();
  for (let index = 0; index < ids.length; index += 500) {
    const chunk = ids.slice(index, index + 500);
    for (const [id, value] of await outboundActuals(db, chunk)) result.set(id, value);
  }
  return result;
}
