import {
  agingBandLabels,
  reportCountVarianceQuerySchema,
  reportMovementLabels,
  reportQuerySchema,
  reportSelections,
  reportTypeLabels,
  reportStockSummaryQuerySchema,
  reportTurnoverQuerySchema,
  reportAgingQuerySchema,
  type ActiveReportKind,
  type ReportAgingQuery,
  type ReportCountVarianceQuery,
  type ReportQuery,
  type ReportStockSummaryQuery,
  type ReportTurnoverQuery,
} from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';

/** F27：报表导出范围说明只消费“按 kind 实际解析后的 query + 已解析主数据名称”。 */
export type ReportScopeQuery =
  | ReportQuery
  | ReportStockSummaryQuery
  | ReportTurnoverQuery
  | ReportAgingQuery
  | ReportCountVarianceQuery;

export interface ReportScopeDirectory {
  owners: ReadonlyMap<string, string>;
  warehouses: ReadonlyMap<string, string>;
  products: ReadonlyMap<string, string>;
}

export interface ReportScopeFilter {
  label: string;
  value: string;
}

export interface ReportScopeDescription {
  filters: ReportScopeFilter[];
  text: string;
}

export const EMPTY_REPORT_SCOPE_DIRECTORY: ReportScopeDirectory = {
  owners: new Map(),
  warehouses: new Map(),
  products: new Map(),
};

const OWNER_ALL = '全部货主';
const OWNER_MISSING = '未识别货主';
const WAREHOUSE_MISSING = '未识别仓库';
const PRODUCT_MISSING = '未识别商品';

export function parseReportScopeQuery(
  kind: ActiveReportKind,
  input: Record<string, string>,
): ReportScopeQuery {
  if (kind === 'report-count-variance') return reportCountVarianceQuerySchema.parse(input);
  if (kind === 'report-stock-summary') return reportStockSummaryQuerySchema.parse(input);
  if (kind === 'report-turnover') return reportTurnoverQuerySchema.parse(input);
  if (kind === 'report-aging') return reportAgingQuerySchema.parse(input);
  return reportQuerySchema.parse(input);
}

function ownerValue(query: ReportScopeQuery, directory: ReportScopeDirectory): string {
  const codes = 'owner' in query && Array.isArray(query.owner) ? query.owner : [];
  if (!codes.length) return OWNER_ALL;
  return codes.map((code) => directory.owners.get(code) ?? OWNER_MISSING).join('、');
}

function warehouseValue(query: ReportScopeQuery, directory: ReportScopeDirectory): string {
  const record = query as unknown as Record<string, unknown>;
  const codes = reportSelections(typeof record.warehouseCodes === 'string' ? record.warehouseCodes : undefined);
  const text = typeof record.warehouse === 'string' ? record.warehouse.trim() : '';
  const names = codes.map((code) => directory.warehouses.get(code) ?? WAREHOUSE_MISSING).join('、');
  if (codes.length && text) return `${names}（且名称或编码含“${text}”）`;
  if (codes.length) return names;
  if (text) return `名称或编码含“${text}”`;
  return '全部';
}

function productValue(query: ReportScopeQuery, directory: ReportScopeDirectory): string {
  const record = query as unknown as Record<string, unknown>;
  const exact = typeof record.productCode === 'string' ? record.productCode.trim() : '';
  const text = typeof record.product === 'string' ? record.product.trim() : '';
  const name = exact ? (directory.products.get(exact) ?? PRODUCT_MISSING) : '';
  if (exact && text) return `${name}（且名称或编码含“${text}”）`;
  if (exact) return name;
  if (text) return `名称或编码含“${text}”`;
  return '全部';
}

function labels(value: string | undefined, mapping: Record<string, string>): string {
  return (
    reportSelections(value)
      .map((key) => mapping[key] ?? '未识别')
      .join('、') || '全部'
  );
}

function kindFilters(kind: ActiveReportKind, query: ReportScopeQuery): ReportScopeFilter[] {
  if (kind === 'report-details') {
    const q = query as ReportQuery;
    return [
      {
        label: '方向',
        value: labels(
          q.movements ?? (q.movement === 'inbound' || q.movement === 'outbound' ? q.movement : undefined),
          reportMovementLabels,
        ),
      },
      { label: '类型', value: labels(q.types, reportTypeLabels) },
    ];
  }
  if (kind === 'report-count-variance') {
    const q = query as ReportCountVarianceQuery;
    return [
      { label: '盘点行范围', value: q.scope === 'all' ? '全部盘点行' : '只看有差异' },
      {
        label: '差异方向',
        value: q.direction === 'surplus' ? '盘盈' : q.direction === 'shortage' ? '盘亏' : '全部差异',
      },
    ];
  }
  if (kind === 'report-aging') {
    const q = query as ReportAgingQuery;
    const values: string[] = [];
    if (q.band && q.band !== 'all') values.push(agingBandLabels[q.band]);
    if (q.quick === 'over90') values.push('超 90 天');
    if (q.quick === 'unaged') values.push('不可归龄');
    return [
      { label: '库龄截止日', value: q.cutoffDay },
      { label: '库龄范围', value: values.length ? values.join('、') : '全部库龄' },
    ];
  }
  if (kind === 'report-turnover') {
    const q = query as ReportTurnoverQuery;
    const value =
      q.category === 'noOutbound'
        ? '无出库'
        : q.category === 'calculable'
          ? '可计算'
          : q.category === 'empty'
            ? '次数为空'
            : '全部';
    return [{ label: '周转分类', value }];
  }
  const q = query as ReportStockSummaryQuery;
  const groupBy = q.groupBy === 'owner' ? '货主' : q.groupBy === 'warehouse' ? '货主+仓库' : '货主+仓库+商品';
  const activity = q.activity === 'moved' ? '本期有变动' : q.activity === 'unmoved' ? '无变动' : '全部';
  return [
    { label: '汇总维度', value: groupBy },
    { label: '变动情况', value: activity },
  ];
}

export function describeReportScope(
  kind: ActiveReportKind,
  query: ReportScopeQuery,
  directory: ReportScopeDirectory,
): ReportScopeDescription {
  const filters: ReportScopeFilter[] = [
    { label: '日期范围', value: `${query.fromDay} 至 ${query.toDay}` },
    { label: '货主', value: ownerValue(query, directory) },
    { label: '仓库', value: warehouseValue(query, directory) },
    { label: '商品', value: productValue(query, directory) },
    ...kindFilters(kind, query),
  ];
  return { filters, text: filters.map((filter) => `${filter.label}：${filter.value}`).join('；') };
}

export async function loadReportScopeDirectory(
  db: Database,
  query: ReportScopeQuery,
): Promise<ReportScopeDirectory> {
  const record = query as unknown as Record<string, unknown>;
  const ownerCodes = Array.isArray(record.owner) ? (record.owner as string[]) : [];
  const warehouseCodes = reportSelections(
    typeof record.warehouseCodes === 'string' ? record.warehouseCodes : undefined,
  );
  const productCode = typeof record.productCode === 'string' ? record.productCode.trim() : '';
  const placeholders = (list: readonly string[]) => list.map(() => '?').join(',');
  const owners = new Map<string, string>();
  if (ownerCodes.length) {
    const rows = await db.all(
      `SELECT code,name FROM master_owners WHERE code IN (${placeholders(ownerCodes)})`,
      ownerCodes,
    );
    for (const row of rows)
      if (row.name != null && String(row.name).trim()) owners.set(String(row.code), String(row.name));
  }
  const warehouses = new Map<string, string>();
  if (warehouseCodes.length) {
    const rows = await db.all(
      `SELECT code,name FROM master_warehouses WHERE code IN (${placeholders(warehouseCodes)})`,
      warehouseCodes,
    );
    for (const row of rows)
      if (row.name != null && String(row.name).trim()) warehouses.set(String(row.code), String(row.name));
  }
  const products = new Map<string, string>();
  if (productCode) {
    const rows = await db.all('SELECT code,name,model FROM master_products WHERE code=?', [productCode]);
    for (const row of rows) {
      const name = row.name == null ? '' : String(row.name).trim();
      if (!name) continue;
      const model = row.model == null ? '' : String(row.model).trim();
      products.set(String(row.code), model && model !== name ? `${name}（${model}）` : name);
    }
  }
  return { owners, warehouses, products };
}

export async function prepareReportScope(
  db: Database,
  kind: ActiveReportKind,
  input: Record<string, string>,
): Promise<ReportScopeDescription> {
  const query = parseReportScopeQuery(kind, input);
  const directory = await loadReportScopeDirectory(db, query);
  return describeReportScope(kind, query, directory);
}
