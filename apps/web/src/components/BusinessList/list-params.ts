import type { ListParams } from '../../features/web-lists/keys';

/**
 * R2 F14：列表参数单一来源。
 * - 保存视图（use-list-views）与默认视图入口（view-entry）共用本文件的「页面接受的参数」定义；
 * - 报表 kind 的「当前查询支持键」与 features/reports/report-params.ts 的归一化白名单同源；
 * - 旧保存视图曾接受、由页面归一化/忽略的兼容键单列在 LEGACY_VIEW_KEYS，仅用于入口接受，不扩大实际查询参数。
 */

/** 非筛选键：分页/排序，不触发 URL 显式筛选模式。 */
export const NON_FILTER_KEYS: readonly string[] = ['page', 'pageSize', 'sortBy', 'direction'];

/** 页面级已登记的额外非筛选键：库存页的 `layer` 是层视图切换（聚合/桶），不是业务条件。 */
const KIND_NON_FILTER: Record<string, readonly string[]> = { stock: ['layer'] };
export const kindNonFilter = (kind: string): readonly string[] => KIND_NON_FILTER[kind] ?? [];

const PAGE_KEYS = [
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
  'page',
  'pageSize',
  'sortBy',
  'direction',
] as const;

/** 各页当前支持的查询/视图参数（保存与恢复共用；报表项与 report-params.ts ALLOWED 一致）。 */
const PARAM_KEYS: Record<string, readonly string[]> = {
  inbound: [
    'from',
    'to',
    'documentNo',
    'keyword',
    'owner',
    'vehicleNo',
    'containerNo',
    'billType',
    'status',
    'quickStatus',
    'statusMissing',
    'postingState',
    'history',
    'warehouse',
    'productCodes',
    'productMode',
    'deliveryNo',
    'createdBy',
  ],
  outbound: [
    'from',
    'to',
    'documentNo',
    'keyword',
    'owner',
    'customer',
    'vehicle',
    'vehicleNo',
    'containerNo',
    'billType',
    'status',
    'quickStatus',
    'statusMissing',
    'stale',
    'warehouse',
    'productCodes',
    'productMode',
    'deliveryNo',
    'createdBy',
  ],
  audit: ['from', 'to', 'action', 'keyword', 'category', 'actor', 'channel', 'result', 'dangerous'],
  stock: [
    'keyword',
    'owner',
    'warehouse',
    'warehouseCodes',
    'product',
    'productCode',
    'productCodes',
    'productMode',
    'productModel',
    'externalCode',
    'batchNo',
    'grade',
    'pieceWeight',
    'packagesMin',
    'packagesMax',
    'weightGramsMin',
    'weightGramsMax',
    'agingBucket',
    'hasUnaging',
    'lastMovementFrom',
    'lastMovementTo',
    'hasPending',
    'hasStock',
    'zeroStock',
    'negativeStock',
    'planGap',
    'categoryCodes',
    'packagingTraits',
    'packageColors',
    'units',
    'attributes',
    'searchText',
    'searchField',
    'searchExact',
    'exact',
    'fragments',
    'listMode',
    'productList',
    'view',
    'split',
    'show',
    'layer',
    'scope',
    // 旧库存截止链接/旧视图可能携带的条件（页面已不参与库存列表查询，默认忽略）。
    'date',
    'fromDay',
    'toDay',
    'cutoffDay',
    'basis',
    'movement',
    'movements',
    'types',
    'source',
    'drilldown',
  ],
  'report-details': [...PAGE_KEYS, 'movement', 'movements', 'types'],
  'report-stock-summary': [...PAGE_KEYS, 'groupBy', 'activity', 'trendMonths'],
  'report-aging': [...PAGE_KEYS, 'cutoffDay', 'band', 'quick'],
  'report-turnover': [...PAGE_KEYS, 'category'],
  'report-count-variance': [
    'fromDay',
    'toDay',
    'owner',
    'warehouse',
    'product',
    'scope',
    'direction',
    'sortBy',
    'sortDirection',
    'page',
    'pageSize',
  ],
  'stock-journal': [
    'fromDay',
    'toDay',
    'owner',
    'warehouse',
    'product',
    'warehouseCodes',
    'productCode',
    'layer',
    'types',
    'sourceNo',
    'page',
    'pageSize',
    'sortBy',
    'direction',
    'asOf',
  ],
};

/** 旧保存视图曾接受、由页面归一化或以中文提示忽略的键：保持旧视图可加载，不参与新保存。 */
const LEGACY_VIEW_KEYS: Record<string, readonly string[]> = {
  'report-details': ['drilldown', 'sourceMovement'],
  'report-stock-summary': ['movement', 'movements', 'types', 'drilldown', 'sourceMovement'],
  'report-aging': ['movement', 'movements', 'types', 'drilldown', 'sourceMovement'],
  'report-turnover': ['cutoffDay', 'movement', 'movements', 'types', 'band', 'groupBy', 'drilldown', 'sourceMovement'],
  'report-count-variance': ['cutoffDay', 'basis', 'drilldown', 'warehouseCodes', 'productCode'],
  'stock-journal': ['movement', 'basis', 'scope', 'drilldown'],
};

/** 报表当前查询支持的键（report-params.ts 归一化白名单唯一来源）。 */
export function reportQueryKeys(kind: string): readonly string[] {
  return kind.startsWith('report-') || kind === 'stock-journal' ? (PARAM_KEYS[kind] ?? []) : [];
}

/** 视图入口接受的业务参数键 = 当前支持键 + 旧视图兼容键。 */
export function acceptedParamKeys(kind: string): readonly string[] {
  return [...(PARAM_KEYS[kind] ?? []), ...(LEGACY_VIEW_KEYS[kind] ?? [])];
}

export function isAcceptedViewKey(kind: string, key: string): boolean {
  return (
    NON_FILTER_KEYS.includes(key) ||
    kindNonFilter(kind).includes(key) ||
    key.startsWith('cf.') ||
    acceptedParamKeys(kind).includes(key)
  );
}

/** 保存视图时写入的参数：页面接受的键（含非筛选键与自定义筛选），不含 page/traceId。 */
export function saveableViewParams(kind: string, params: ListParams): ListParams {
  const next: ListParams = {};
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || key === 'page' || key === 'traceId') continue;
    if (!isAcceptedViewKey(kind, key)) continue;
    next[key] = value;
  }
  return next;
}

/** 入口参数全部能被该页识别时，默认视图才生效。 */
export function viewParamsAccepted(kind: string, params: Record<string, string>): boolean {
  return Object.keys(params).every((key) => isAcceptedViewKey(kind, key));
}

/**
 * F13：单据列表工具栏重建查询时保留的来源条件。
 * 这些键不在筛选表单里，只有移除来源标签、切换来源范围或重置才会清除；
 * 其它表单字段仍由表单值决定（清空即移除）。
 */
export const SOURCE_FILTER_KEYS: readonly string[] = ['quickStatus', 'stale', 'history'];

export function preservedSourceParams(params: ListParams): ListParams {
  const next: ListParams = {};
  for (const key of SOURCE_FILTER_KEYS) {
    const value = params[key];
    if (value !== undefined && value !== '') next[key] = value;
  }
  return next;
}
