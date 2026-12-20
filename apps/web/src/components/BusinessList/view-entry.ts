import { viewCopy } from './view-copy';
import { readDefaultViewName, readViews, type ListView } from './view-store';

/**
 * P10 入口优先级（唯一口径）：
 *   URL 显式业务筛选 > 用户默认视图 > 页面内置默认（全部）
 * 判定只看进入页面时的原始 URL；默认视图应用**不改写 URL**。
 */

/** 非筛选键：只有这四个不会触发 URL 模式；页面要新增必须在该页显式登记并传入 nonFilterKeys。 */
export const NON_FILTER_KEYS: readonly string[] = ['page', 'pageSize', 'sortBy', 'direction'];

/** 页面级已登记的额外非筛选键：库存页的 `layer` 是层视图切换（聚合/桶），不是业务条件。 */
const KIND_NON_FILTER: Record<string, readonly string[]> = { stock: ['layer'] };
const kindNonFilter = (kind: string): readonly string[] => KIND_NON_FILTER[kind] ?? [];

/** 各页面接受的业务筛选键（保存视图里出现其它键 → 该页无法识别，本次回全部）。 */
const KIND_KEYS: Record<string, readonly string[]> = {
  inbound: [
    'from', 'to', 'documentNo', 'keyword', 'owner', 'vehicleNo', 'containerNo', 'billType', 'status', 'quickStatus', 'statusMissing',
    'postingState', 'warehouse', 'productCodes', 'productMode', 'deliveryNo', 'createdBy',
  ],
  outbound: [
    'from', 'to', 'documentNo', 'keyword', 'owner', 'customer', 'vehicle', 'vehicleNo', 'containerNo', 'billType', 'status', 'quickStatus',
    'statusMissing', 'warehouse', 'productCodes', 'productMode', 'deliveryNo', 'createdBy',
  ],
  audit: ['from', 'to', 'action', 'keyword', 'category', 'actor', 'channel', 'result', 'dangerous'],
  stock: ['keyword', 'owner', 'warehouse', 'warehouseCodes', 'product', 'productCode', 'batchNo', 'grade', 'pieceWeight', 'layer', 'scope', 'date'],
  'report-details': [
    'fromDay', 'toDay', 'warehouse', 'product', 'warehouseCodes', 'productCode', 'types', 'movements', 'movement',
    'basis', 'owner', 'scope', 'sourceNo', 'drilldown', 'source', 'sourceMovement', 'layer', 'band', 'groupBy',
  ],
  'report-stock-summary': [
    'fromDay', 'toDay', 'warehouse', 'product', 'warehouseCodes', 'productCode', 'types', 'movements', 'movement',
    'basis', 'owner', 'groupBy', 'scope', 'drilldown', 'source', 'sourceMovement',
  ],
  'stock-journal': ['fromDay', 'toDay', 'warehouse', 'product', 'owner', 'layer', 'types', 'sourceNo', 'movement', 'basis', 'scope', 'drilldown'],
  'report-aging': [
    'fromDay', 'toDay', 'cutoffDay', 'warehouse', 'product', 'warehouseCodes', 'productCode', 'types', 'movements',
    'movement', 'basis', 'owner', 'scope', 'drilldown', 'source', 'sourceMovement', 'band',
  ],
  'report-turnover': [
    'fromDay', 'toDay', 'cutoffDay', 'warehouse', 'product', 'warehouseCodes', 'productCode', 'types', 'band', 'basis',
    'owner', 'scope', 'drilldown', 'source', 'sourceMovement', 'groupBy',
  ],
  'report-count-variance': ['fromDay', 'toDay', 'cutoffDay', 'warehouse', 'product', 'owner', 'scope', 'direction', 'basis', 'drilldown'],
};

export function acceptedParamKeys(kind: string): readonly string[] {
  return KIND_KEYS[kind] ?? [];
}

export interface ListEntryOptions {
  kind: string;
  identity: string;
  /** 该页额外的非筛选 URL 键（默认只有 page/pageSize/sortBy/direction）。 */
  nonFilterKeys?: readonly string[];
}

export interface ListEntry {
  mode: 'url' | 'default' | 'all';
  view: ListView | null;
  defaultName: string | null;
  /** 需要常显在该区域的中文提示；null 表示无提示。 */
  notice: string | null;
  /** 悬空/非法默认需要自愈清理（在挂载后的 effect 里删 key，避免渲染期重复清理）。 */
  stale: boolean;
}

function isNonFilter(key: string, extra: readonly string[]): boolean {
  return NON_FILTER_KEYS.includes(key) || extra.includes(key);
}

/** 进入页面时 URL 是否带任一显式业务筛选（值非空）。 */
export function hasExplicitFilters(search: URLSearchParams, extra: readonly string[] = []): boolean {
  for (const [key, value] of search) {
    if (!value) continue;
    if (!isNonFilter(key, extra)) return true;
  }
  return false;
}

function viewAccepted(kind: string, view: ListView): boolean {
  const accepted = acceptedParamKeys(kind);
  return Object.keys(view.params).every(
    (key) => isNonFilter(key, kindNonFilter(kind)) || key.startsWith('cf.') || accepted.includes(key),
  );
}

const NONE = (notice: string | null, stale = false): ListEntry => ({
  mode: 'all',
  view: null,
  defaultName: null,
  notice,
  stale,
});

/**
 * 只判定一次（进入页面时同步读取 localStorage）。
 * 失效处理：悬空视图名/非法 key 本次回全部并标记自愈；无法识别的参数保留视图与默认标记，仅本次回全部。
 */
export function resolveEntry(options: ListEntryOptions, search: URLSearchParams): ListEntry {
  const { kind, identity } = options;
  if (!kind || identity === 'anonymous') return NONE(null);
  if (hasExplicitFilters(search, [...(options.nonFilterKeys ?? []), ...kindNonFilter(kind)]))
    return { mode: 'url', view: null, defaultName: null, notice: null, stale: false };
  const stored = readDefaultViewName(kind, identity);
  if (stored.corrupt) return NONE(viewCopy.defaultUnavailable, true);
  if (!stored.name) return NONE(null);
  const view = readViews(kind, identity).find((item) => item.name === stored.name);
  if (!view) return { ...NONE(viewCopy.defaultUnavailable, true), defaultName: stored.name };
  if (!viewAccepted(kind, view))
    return { mode: 'all', view: null, defaultName: view.name, notice: viewCopy.defaultUnavailable, stale: false };
  return { mode: 'default', view, defaultName: view.name, notice: null, stale: false };
}
