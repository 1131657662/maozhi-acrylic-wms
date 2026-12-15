import type {
  ReportGroupBy,
  ActiveReportKind,
  ReportKpi,
  ReportMetaBlock,
  ReportRelated,
  ReportSummary,
  ReportWatermarks,
} from '@wms/contracts';
import type { ReportSnapshot } from './snapshot.ts';
import { shanghaiToday } from './derived-common.ts';

export interface ReportFilterQuery {
  fromDay: string;
  toDay: string;
  basis?: 'posted' | 'restated';
  owner?: string[];
  warehouse?: string;
  product?: string;
  warehouseCodes?: string;
  productCode?: string;
  movement?: string;
  movements?: string;
  types?: string;
  cutoffDay?: string;
  groupBy?: ReportGroupBy;
  activity?: string;
  trendMonths?: number;
  category?: string;
  quick?: string;
}

export function reportFilters(query: ReportFilterQuery): Record<string, string> {
  const filters: Record<string, string> = {
    fromDay: query.fromDay,
    toDay: query.toDay,
    basis: query.basis ?? 'posted',
  };
  if (query.owner?.length) filters.owner = query.owner.join(',');
  if (query.warehouse) filters.warehouse = query.warehouse;
  if (query.product) filters.product = query.product;
  if (query.warehouseCodes) filters.warehouseCodes = query.warehouseCodes;
  if (query.productCode) filters.productCode = query.productCode;
  if (query.movement && query.movement !== 'all') filters.movement = query.movement;
  if (query.movements) filters.movements = query.movements;
  if (query.types) filters.types = query.types;
  if (query.cutoffDay) filters.cutoffDay = query.cutoffDay;
  if (query.groupBy) filters.groupBy = query.groupBy;
  if (query.activity && query.activity !== 'all') filters.activity = query.activity;
  if (query.trendMonths !== undefined) filters.trendMonths = String(query.trendMonths);
  if (query.category && query.category !== 'all') filters.category = query.category;
  if (query.quick && query.quick !== 'all') filters.quick = query.quick;
  return filters;
}

/** 范围完整性：截止日为上海今天时尚未完整；无行时为空。 */
export function scopeStatusOf(toDay: string, rowCount: number, today = shanghaiToday()): 'complete' | 'incomplete' | 'empty' {
  if (toDay >= today) return 'incomplete';
  return rowCount === 0 ? 'empty' : 'complete';
}

export function metaBlock(args: {
  kind: ActiveReportKind;
  query: ReportFilterQuery;
  snapshot: ReportSnapshot;
  timeStatus: string;
  rowCount: number;
  groupBy?: ReportGroupBy;
}): ReportMetaBlock {
  return {
    kind: args.kind,
    fromDay: args.query.fromDay,
    toDay: args.query.toDay,
    basis: args.query.basis ?? 'posted',
    asOf: args.snapshot.watermarks.asOf,
    watermarks: args.snapshot.watermarks as ReportWatermarks,
    scopeStatus: scopeStatusOf(args.query.toDay, args.rowCount),
    timeStatus: args.timeStatus,
    filters: reportFilters(args.query),
    ...(args.groupBy ? { groupBy: args.groupBy } : {}),
  };
}

/** 相关分析：只带目标页支持的条件；不含 viewToken、行 token、UUID 或内部 ID。 */
export function relatedFor(kind: ActiveReportKind, query: ReportFilterQuery): ReportRelated {
  const params = reportFilters(query);
  delete params.groupBy;
  // P18 新增筛选/趋势参数只属于对应报表，不带给不支持这些参数的相关分析目标页。
  if (kind === 'report-stock-summary' || kind === 'report-turnover' || kind === 'report-aging') {
    delete params.activity;
    delete params.trendMonths;
  }
  if (kind === 'report-turnover' || kind === 'report-aging') delete params.category;
  if (kind === 'report-aging') delete params.quick;
  const target = (targetKind: ReportRelated[number]['kind'], label: string, extra: Record<string, string> = {}) => ({
    kind: targetKind,
    label,
    params: { ...params, ...extra },
  });
  switch (kind) {
    case 'report-details':
      return [target('report-stock-summary', '查看收发存汇总'), target('stock-journal', '查看库存流水')];
    case 'report-stock-summary':
      return [target('report-details', '查看出入库明细'), target('report-turnover', '查看周转率')];
    case 'report-turnover':
      return [target('report-details', '查看期间明细'), target('report-stock-summary', '查看收发存汇总')];
    case 'report-aging':
      return [target('report-details', '查看期间明细'), target('stock-journal', '查看库存流水')];
    case 'report-count-variance':
      return [target('stock-journal', '查看库存流水')];
    default:
      return [];
  }
}

export function kpi(
  key: string,
  label: string,
  value: number | null,
  unit: ReportKpi['unit'],
  reason?: string,
  detail?: string,
): ReportKpi {
  return { key, label, value, unit, ...(reason ? { reason } : {}), ...(detail ? { detail } : {}) };
}

export function summary(kpis: ReportKpi[], extra: Omit<ReportSummary, 'kpis'> = {}): ReportSummary {
  return { kpis, ...extra };
}

export function knownSum(values: (number | null)[]): number | null {
  return values.some((value) => value === null) ? null : values.reduce<number>((sum, value) => sum + value!, 0);
}

export function ratio(numerator: number | null, denominator: number | null): number | null {
  if (numerator === null || denominator === null || denominator <= 0) return null;
  return numerator / denominator;
}

export const insufficientReason = '分母为零或证据不足，不按 0 或 100% 展示';
