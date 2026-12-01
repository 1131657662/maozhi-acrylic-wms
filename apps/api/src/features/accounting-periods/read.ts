import {
  accountingPeriodDetailSchema,
  accountingPeriodListSchema,
  accountingPeriodSnapshotSummarySchema,
  accountingPeriodViewSchema,
  periodOf,
  shiftPeriod,
  shanghaiToday,
  type AccountingPeriodDetail,
  type AccountingPeriodList,
  type AccountingPeriodListQuery,
  type AccountingPeriodSnapshotSummary,
  type AccountingPeriodView,
} from '@wms/contracts';
import type { Database, Row } from '../../db/mysql.ts';
import { isoDate } from '../../db/dates.ts';
import { decimalSumToGrams } from '../../db/weight.ts';
import { readPendingCounts, readPendingDocuments, type PeriodPendingCount } from './pending.ts';

export interface AccountingPeriodRow {
  period: string;
  status: string;
  closedAt: string | null;
  closedBy: string | null;
  reopenedAt: string | null;
  reopenedBy: string | null;
  reopenReason: string | null;
  version: number;
}
export const accountingPeriodColumns =
  'period,status,closed_at,closed_by,reopened_at,reopened_by,reopen_reason,version';

export function accountingPeriodRow(value: Row | undefined): AccountingPeriodRow | undefined {
  if (!value) return undefined;
  return {
    period: String(value.period),
    status: String(value.status),
    closedAt: value.closed_at ? String(value.closed_at) : null,
    closedBy: value.closed_by ? String(value.closed_by) : null,
    reopenedAt: value.reopened_at ? String(value.reopened_at) : null,
    reopenedBy: value.reopened_by ? String(value.reopened_by) : null,
    reopenReason: value.reopen_reason ? String(value.reopen_reason) : null,
    version: Number(value.version),
  };
}

/** 期间列表：当前月往前 `limit` 个月 ∪ 已落库期间，按月份倒序；逐月状态与待确认数量。 */
export async function readAccountingPeriods(db: Database, query: AccountingPeriodListQuery): Promise<AccountingPeriodList> {
  const current = periodOf(shanghaiToday());
  const window = Array.from({ length: query.limit }, (_, offset) => shiftPeriod(current, -offset));
  const rows = (await db.all(`SELECT ${accountingPeriodColumns} FROM accounting_periods`))
    .map(accountingPeriodRow)
    .filter((row): row is AccountingPeriodRow => row !== undefined);
  const byPeriod = new Map(rows.map((row) => [row.period, row]));
  const periods = [...new Set([...window, ...byPeriod.keys()])].sort().reverse().slice(0, query.limit);
  const counts = await readPendingCounts(db, periods);
  const items = periods.map((period) => accountingPeriodView(period, byPeriod.get(period), current, counts.get(period)));
  const currentItem = items.find((item) => item.period === current) ?? accountingPeriodView(current, byPeriod.get(current), current);
  return accountingPeriodListSchema.parse({ current: currentItem, items });
}

/** 单月详情：状态、待确认单号（关账拦截原因）与全部关账快照版本摘要。 */
export async function readAccountingPeriod(db: Database, period: string): Promise<AccountingPeriodDetail> {
  const current = periodOf(shanghaiToday());
  const row = accountingPeriodRow(
    await db.get(`SELECT ${accountingPeriodColumns} FROM accounting_periods WHERE period=?`, [period]),
  );
  const pendingDocuments = await readPendingDocuments(db, period);
  const snapshots = await readSnapshots(db, period);
  return accountingPeriodDetailSchema.parse({
    ...accountingPeriodView(period, row, current, {
      inbound: pendingDocuments.inbound.total,
      outbound: pendingDocuments.outbound.total,
    }),
    reopenedAt: row?.reopenedAt ?? null,
    reopenedBy: row?.reopenedBy ?? null,
    reopenReason: row?.reopenReason ?? null,
    pendingDocuments,
    snapshots,
  });
}

function accountingPeriodView(
  period: string,
  row: AccountingPeriodRow | undefined,
  current: string,
  pending?: PeriodPendingCount,
): AccountingPeriodView {
  const inbound = pending?.inbound ?? 0,
    outbound = pending?.outbound ?? 0;
  return accountingPeriodViewSchema.parse({
    period,
    status: row?.status ?? 'open',
    isCurrent: period === current,
    closedAt: row?.closedAt ? isoDate(row.closedAt) : null,
    closedBy: row?.closedBy ?? null,
    version: row?.version ?? 0,
    pending: { inbound, outbound, total: inbound + outbound },
  });
}

async function readSnapshots(db: Database, period: string): Promise<AccountingPeriodSnapshotSummary[]> {
  const headers = await db.all(
    `SELECT id,snapshot_version,snapshot_at,closed_at,closed_by,line_count,total_packages,total_weight_tonnes
    FROM accounting_period_snapshots WHERE period=? ORDER BY snapshot_version DESC`,
    [period],
  );
  if (!headers.length) return [];
  const ids = headers.map((header) => String(header.id));
  const rows = await db.all(
    `SELECT l.snapshot_id,l.warehouse_code,COALESCE(w.name,l.warehouse_code) AS warehouse_name,
      SUM(l.packages) AS packages,SUM(l.weight_tonnes) AS tonnes,COUNT(*) AS line_count
    FROM accounting_period_snapshot_lines l
    LEFT JOIN master_warehouses w ON w.code=l.warehouse_code
    WHERE l.snapshot_id IN (${ids.map(() => '?').join(',')})
    GROUP BY l.snapshot_id,l.warehouse_code,w.name
    ORDER BY l.warehouse_code`,
    ids,
  );
  const warehouses = new Map<string, AccountingPeriodSnapshotSummary['warehouses']>();
  for (const row of rows) {
    const key = String(row.snapshot_id);
    const list = warehouses.get(key) ?? [];
    list.push({
      warehouseCode: String(row.warehouse_code),
      warehouseName: String(row.warehouse_name),
      packages: Number(row.packages),
      weightGrams: decimalSumToGrams(row.tonnes),
      lineCount: Number(row.line_count),
    });
    warehouses.set(key, list);
  }
  return headers.map((header) =>
    accountingPeriodSnapshotSummarySchema.parse({
      version: Number(header.snapshot_version),
      snapshotAt: isoDate(header.snapshot_at),
      closedAt: isoDate(header.closed_at),
      closedBy: String(header.closed_by),
      lineCount: Number(header.line_count),
      totalPackages: Number(header.total_packages),
      totalWeightGrams: decimalSumToGrams(header.total_weight_tonnes),
      warehouses: warehouses.get(String(header.id)) ?? [],
    }),
  );
}
