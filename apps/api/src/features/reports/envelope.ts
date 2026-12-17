import type {
  ReportGroupBy,
  ActiveReportKind,
  ReportKpi,
  ReportMetaBlock,
  ReportRelated,
  ReportSummary,
  ReportWatermarks,
} from '@wms/contracts';
import { reportSelections } from '@wms/contracts';
import type { ReportSnapshot } from './snapshot.ts';
import { shanghaiToday } from './derived-common.ts';

export interface ReportFilterQuery {
  fromDay: string;
  toDay: string;
  basis?: 'posted' | 'restated';
  asOf?: string;
  source?: string;
  scope?: string;
  owner?: string[];
  warehouse?: string;
  product?: string;
  warehouseCodes?: string;
  productCode?: string;
  movement?: string;
  movements?: string;
  types?: string;
  cutoffDay?: string;
  band?: string;
  groupBy?: ReportGroupBy;
  activity?: string;
  trendMonths?: number;
  category?: string;
  quick?: string;
  layer?: string;
  sourceNo?: string;
  page?: number;
  pageSize?: number;
  sortBy?: string;
  direction?: string;
  sortDirection?: string;
}

export function reportFilters(query: ReportFilterQuery): Record<string, string> {
  const filters: Record<string, string> = {
    fromDay: query.fromDay,
    toDay: query.toDay,
    basis: query.basis ?? 'posted',
  };
  // N13（P20-20）：asOf 是固定快照条件，进入 meta.filters 与相关分析白名单（目标支持时）。
  if (query.asOf) filters.asOf = query.asOf;
  if (query.source) filters.source = query.source;
  if (query.scope) filters.scope = query.scope;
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

type RelatedTarget = ReportRelated[number]['kind'];
/**
 * R03/R04/N04（P20）：相关分析按目标 schema 白名单产出参数。
 * - 目标不接受的内部/专属参数（如 cutoffDay、band、quick、layer、sourceNo、groupBy、
 *   activity、trendMonths、category）从出口移除，输出必须能被目标 schema.parse。
 * - 汇总不消费方向/类型，且入口已清理，所以 summary 目标不接收 movement/movements/types。
 * - count-variance 的 `direction`/`sortDirection`/`sortBy` 与其它报表语义不同，不跨页携带。
 * - stock-journal 不接受 basis/source/scope/movement/movements。
 */
const relatedTargetFields: Record<RelatedTarget, ReadonlySet<string>> = {
  'report-details': new Set([
    'fromDay',
    'toDay',
    'basis',
    'asOf',
    'source',
    'scope',
    'owner',
    'warehouse',
    'product',
    'warehouseCodes',
    'productCode',
    'movement',
    'movements',
    'types',
  ]),
  'report-stock-summary': new Set([
    'fromDay',
    'toDay',
    'basis',
    'asOf',
    'source',
    'scope',
    'owner',
    'warehouse',
    'product',
    'warehouseCodes',
    'productCode',
    'groupBy',
    'activity',
    'trendMonths',
  ]),
  'report-turnover': new Set([
    'fromDay',
    'toDay',
    'basis',
    'asOf',
    'source',
    'scope',
    'owner',
    'warehouse',
    'product',
    'warehouseCodes',
    'productCode',
    'category',
  ]),
  'report-aging': new Set([
    'fromDay',
    'toDay',
    'basis',
    'asOf',
    'source',
    'scope',
    'owner',
    'warehouse',
    'product',
    'warehouseCodes',
    'productCode',
    'cutoffDay',
    'band',
    'quick',
  ]),
  // 盘点差异排序/方向语义与其他报表不同，只允许安全的维度/期间条件。
  'report-count-variance': new Set(['fromDay', 'toDay', 'owner', 'warehouse', 'product']),
  'stock-journal': new Set([
    'fromDay',
    'toDay',
    'asOf',
    'owner',
    'warehouse',
    'product',
    'warehouseCodes',
    'productCode',
    'layer',
    'types',
    'sourceNo',
  ]),
};
function pickRelatedParams(target: RelatedTarget, params: Record<string, string>): Record<string, string> {
  const allowed = relatedTargetFields[target];
  return Object.fromEntries(Object.entries(params).filter(([key]) => allowed.has(key)));
}
/** R06（P20）：汇总旧方向/类型参数兼容接收但不生效，meta.filters 与相关分析出口均不携带。 */
function withoutSummaryLegacy(params: Record<string, string>): Record<string, string> {
  const cleaned = { ...params };
  delete cleaned.movement;
  delete cleaned.movements;
  delete cleaned.types;
  return cleaned;
}

/** 明细生效方向：与 facets.selectedMovement 同口径，movements 优先于非 all 的 movement。 */
function effectiveDirections(query: ReportFilterQuery): string[] {
  const values =
    query.movements !== undefined
      ? reportSelections(query.movements)
      : query.movement && query.movement !== 'all'
        ? [query.movement]
        : [];
  return values.filter((value) => value === 'inbound' || value === 'outbound');
}
/**
 * t29（t27 F-01/F-02）：范围精确映射，不再只做值域过滤。
 * 明细事件类型：inbound（入库确认）/outbound（出库确认）/reversal（任方向撤销）/correction（关联入/出库的更正）。
 * 流水 family：inbound 合并入库确认+入库撤销；outbound 合并出库确认+出库撤销；correction 独立。
 *
 * 明细→流水（目标只接受 types 单一过滤）：
 * - 无方向/双向：要求 inbound 与 reversal 是否选中一致、outbound 与 reversal 是否选中一致
 *   （流水无法只选确认不选撤销）；correction 选中时可映射为流水 correction（全部方向）。
 *   → 映射为 [inbound?]/[outbound?]/[correction?]；无法精确匹配或结果为空返回 null（抑制）。
 * - 单方向：只能精确表达「该方向确认 + 该方向撤销」（types 必须同时包含该方向与 reversal，且不能含
 *   correction——流水 correction 无法按方向拆分）；其余返回 null（含仅方向，因明细方向含关联更正行）。
 * - 明细 types={correction} 且无方向/双向 → 流水 correction（既有 R05 correction 回归保留）。
 */
function journalTypesForDetails(query: ReportFilterQuery): string[] | null {
  const rawTypes = query.types ? reportSelections(query.types) : [];
  const detailsTypes = new Set(['inbound', 'outbound', 'reversal', 'correction']);
  if (rawTypes.some((value) => !detailsTypes.has(value))) return null;
  const selected = new Set(rawTypes.length ? rawTypes : [...detailsTypes]);
  const directions = effectiveDirections(query);
  const single = directions.length === 1 ? directions[0] : null;
  if (single) {
    if (selected.has('correction')) return null;
    if (!selected.has(single) || !selected.has('reversal')) return null;
    return [single];
  }
  const inbound = selected.has('inbound'),
    outbound = selected.has('outbound'),
    reversal = selected.has('reversal'),
    correction = selected.has('correction');
  if (inbound !== reversal || outbound !== reversal) return null;
  const mapped: string[] = [];
  if (inbound) mapped.push('inbound');
  if (outbound) mapped.push('outbound');
  if (correction) mapped.push('correction');
  return mapped.length ? mapped : null;
}
/**
 * 流水→明细：范围精确映射（t29，t27 F-01）。
 * - 流水 inbound 合并入库确认+入库撤销 → 明细 movement=inbound + types=inbound,reversal；
 * - 流水 outbound 同理 → movement=outbound + types=outbound,reversal；
 * - inbound+outbound(+correction) → 明细 types 含 reversal（及 correction）；
 * - 仅 correction → 明细 types=correction；
 * - 流水无 types（含 adjustment/stocktake/import/unknown 等全部 family）或含不可表达值、
 *   inbound/outbound 与 correction 混合 → 无法精确映射，返回 null 抑制明细链接。
 */
function detailsFilterForJournal(rawTypes: string[]): { movement?: 'inbound' | 'outbound'; types: string } | null {
  if (!rawTypes.length) return null;
  const expressible = new Set(['inbound', 'outbound', 'correction']);
  if (rawTypes.some((value) => !expressible.has(value))) return null;
  const inbound = rawTypes.includes('inbound'),
    outbound = rawTypes.includes('outbound'),
    correction = rawTypes.includes('correction');
  if (inbound && outbound)
    return {
      types: ['inbound', 'outbound', 'reversal', ...(correction ? ['correction'] : [])].join(','),
    };
  if (inbound && !correction) return { movement: 'inbound', types: 'inbound,reversal' };
  if (outbound && !correction) return { movement: 'outbound', types: 'outbound,reversal' };
  if (correction && !inbound && !outbound) return { types: 'correction' };
  return null;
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
  const filters = reportFilters(args.query);
  const effectiveFilters = args.kind === 'report-stock-summary' ? withoutSummaryLegacy(filters) : filters;
  return {
    kind: args.kind,
    fromDay: args.query.fromDay,
    toDay: args.query.toDay,
    basis: args.query.basis ?? 'posted',
    asOf: args.snapshot.watermarks.asOf,
    watermarks: args.snapshot.watermarks as ReportWatermarks,
    scopeStatus: scopeStatusOf(args.query.toDay, args.rowCount),
    timeStatus: args.timeStatus,
    filters: effectiveFilters,
    ...(args.groupBy ? { groupBy: args.groupBy } : {}),
  };
}

/** 相关分析：只带目标页支持的条件；不含 viewToken、行 token、UUID 或内部 ID。 */
export function relatedFor(
  kind: ActiveReportKind | 'stock-journal',
  query: ReportFilterQuery,
): ReportRelated {
  const raw = reportFilters(query);
  // R06：从汇总发出的所有相关分析/下钻链接都清理方向/类型（旧参兼容只在汇总入口）。
  const params = kind === 'report-stock-summary' ? withoutSummaryLegacy(raw) : raw;
  const target = (targetKind: RelatedTarget, label: string) => ({
    kind: targetKind,
    label,
    params: pickRelatedParams(targetKind, params),
  });
  switch (kind) {
    case 'report-details': {
      const related: ReportRelated = [target('report-stock-summary', '查看收发存汇总')];
      // R05（P20-3）+ F-02（t26）：流水不接受 reversal；方向条件映射到流水 types，
      // 无法映射（仅 reversal、方向与类型冲突等）时不生成可误跳转的流水链接，由 Web 禁用并说明范围变化。
      const journalTypes = journalTypesForDetails(query);
      if (journalTypes !== null) {
        const journal = target('stock-journal', '查看库存流水');
        delete journal.params.types;
        if (journalTypes.length) journal.params.types = journalTypes.join(',');
        related.push(journal);
      }
      return related;
    }
    case 'report-stock-summary':
      return [target('report-details', '查看出入库明细'), target('report-turnover', '查看周转率')];
    case 'report-turnover':
      return [target('report-details', '查看期间明细'), target('report-stock-summary', '查看收发存汇总')];
    case 'report-aging':
      return [target('report-details', '查看期间明细'), target('stock-journal', '查看库存流水')];
    case 'report-count-variance':
      return [target('stock-journal', '查看库存流水')];
    case 'stock-journal': {
      // F-01（t29）：流水 family 合并撤销、明细按 eventType；只有范围精确可表达时才产出明细链接，
      // 否则抑制（Web 隐藏/禁用并提示），不再只做值域过滤后静默改变范围。
      const rawTypes = query.types ? reportSelections(query.types) : [];
      const detailsFilter = detailsFilterForJournal(rawTypes);
      const related: ReportRelated = [];
      if (detailsFilter) {
        const details = target('report-details', '查看出入库明细');
        delete details.params.movement;
        delete details.params.movements;
        delete details.params.types;
        if (detailsFilter.movement) details.params.movement = detailsFilter.movement;
        details.params.types = detailsFilter.types;
        related.push(details);
      }
      related.push(target('report-stock-summary', '查看收发存汇总'));
      return related;
    }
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
