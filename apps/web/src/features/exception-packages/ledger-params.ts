import { exceptionPackageReasonSchema, shanghaiToday } from '@wms/contracts';

export const LEDGER_PAGE_SIZES = [20, 50, 100, 200] as const;
export const LEDGER_DEFAULT_PAGE_SIZE = 20;
export const LEDGER_SORT_FIELDS = ['date', 'packages'] as const;

export type LedgerTab = 'all' | 'active' | 'voided';
export type LedgerSort = (typeof LEDGER_SORT_FIELDS)[number];
export type LedgerReason = (typeof exceptionPackageReasonSchema.options)[number];

export interface LedgerState {
  tab: LedgerTab;
  dateFrom: string;
  dateTo: string;
  /** URL 里开始日期晚于结束日期：查询按交换后的范围执行，并在页面给出中文反馈。 */
  invalidRange: boolean;
  allTime: boolean;
  filtered: boolean;
  warehouseCode?: string;
  ownerCode?: string;
  reason?: LedgerReason;
  productKeyword?: string;
  page: number;
  pageSize: number;
  sortBy: LedgerSort;
  direction: 'asc' | 'desc';
}

/** 默认日期范围：上海本月 1 日至今天。 */
export function monthRange(today = shanghaiToday()): { from: string; to: string } {
  return { from: `${today.slice(0, 7)}-01`, to: today };
}

function tabValue(value: string | null): LedgerTab {
  return value === 'active' || value === 'voided' ? value : 'all';
}

function reasonValue(value: string | null): LedgerReason | undefined {
  return exceptionPackageReasonSchema.safeParse(value).success ? (value as LedgerReason) : undefined;
}

function pageValue(value: string | null): number {
  const page = Number(value);
  return Number.isInteger(page) && page >= 1 ? page : 1;
}

function pageSizeValue(value: string | null): number {
  const size = Number(value);
  return (LEDGER_PAGE_SIZES as readonly number[]).includes(size) ? size : LEDGER_DEFAULT_PAGE_SIZE;
}

function sortValue(value: string | null): LedgerSort {
  return value === 'packages' ? 'packages' : 'date';
}

/** 从 URL 还原筛选与分页；空日期参数表示用户显式查看全部时间。 */
export function readLedger(search: URLSearchParams, today = shanghaiToday()): LedgerState {
  const fallback = monthRange(today);
  const dateFrom = search.get('dateFrom');
  const dateTo = search.get('dateTo');
  const explicitRange = search.has('dateFrom') || search.has('dateTo');
  const allTime = explicitRange && (!dateFrom || !dateTo);
  const rawFrom = allTime ? '' : dateFrom || fallback.from;
  const rawTo = allTime ? '' : dateTo || fallback.to;
  const invalidRange = Boolean(rawFrom && rawTo && rawFrom > rawTo);
  const from = invalidRange ? rawTo : rawFrom;
  const to = invalidRange ? rawFrom : rawTo;
  const warehouseCode = search.get('warehouseCode') || undefined;
  const ownerCode = search.get('ownerCode') || undefined;
  const productKeyword = search.get('productKeyword')?.trim() || undefined;
  const reason = reasonValue(search.get('reason'));
  return {
    tab: tabValue(search.get('status')),
    dateFrom: from,
    dateTo: to,
    invalidRange,
    allTime,
    filtered:
      allTime ||
      from !== fallback.from ||
      to !== fallback.to ||
      Boolean(warehouseCode || ownerCode || reason || productKeyword),
    warehouseCode,
    ownerCode,
    reason,
    productKeyword,
    page: pageValue(search.get('page')),
    pageSize: pageSizeValue(search.get('pageSize')),
    sortBy: sortValue(search.get('sortBy')),
    direction: search.get('direction') === 'asc' ? 'asc' : 'desc',
  };
}

/** 只发送列表接口认识的参数；空值不进入查询串。 */
export function ledgerQuery(state: LedgerState): Record<string, string> {
  const params: Record<string, string> = {
    page: String(state.page),
    pageSize: String(state.pageSize),
    sortBy: state.sortBy,
    direction: state.direction,
  };
  if (state.dateFrom) params.dateFrom = state.dateFrom;
  if (state.dateTo) params.dateTo = state.dateTo;
  if (state.tab !== 'all') params.status = state.tab;
  if (state.warehouseCode) params.warehouseCode = state.warehouseCode;
  if (state.ownerCode) params.ownerCode = state.ownerCode;
  if (state.reason) params.reason = state.reason;
  if (state.productKeyword) params.productKeyword = state.productKeyword;
  return params;
}

export function patchLedger(search: URLSearchParams, values: Record<string, string | undefined>): URLSearchParams {
  const next = new URLSearchParams(search);
  for (const [key, value] of Object.entries(values)) {
    if (value === undefined) next.delete(key);
    else next.set(key, value);
  }
  return next;
}

export function defaultLedgerSearch(
  today = shanghaiToday(),
  keep: { tab?: LedgerTab; pageSize?: number } = {},
): URLSearchParams {
  const range = monthRange(today);
  const next = new URLSearchParams();
  next.set('dateFrom', range.from);
  next.set('dateTo', range.to);
  next.set('page', '1');
  if (keep.pageSize) next.set('pageSize', String(keep.pageSize));
  if (keep.tab && keep.tab !== 'all') next.set('status', keep.tab);
  return next;
}
