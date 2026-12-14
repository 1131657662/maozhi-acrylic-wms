import {
  businessDateSchema,
  cycleCountLayerSchema,
  cycleCountReadingFilterSchema,
  cycleCountStatusSchema,
  cycleTypeSchema,
} from '@wms/contracts';

export const CYCLE_PAGE_SIZES = [20, 50, 100, 200] as const;
export const CYCLE_DEFAULT_PAGE_SIZE = 20;
export const CYCLE_FILTER_KEYS = [
  'warehouseCode',
  'inventoryLayer',
  'cycleType',
  'dateFrom',
  'dateTo',
  'keyword',
  'filter',
] as const;

export type CycleTab = 'all' | 'counting' | 'completed' | 'voided';
export type CycleLayer = 'aggregate' | 'bucket';
export type CycleType = 'weekly' | 'monthly' | 'quarterly';
export type CycleReadingFilter = 'all' | 'unrecorded' | 'changed';

export interface CycleListState {
  tab: CycleTab;
  warehouseCode?: string;
  inventoryLayer?: CycleLayer;
  cycleType?: CycleType;
  dateFrom?: string;
  dateTo?: string;
  keyword?: string;
  filter: CycleReadingFilter;
  filtered: boolean;
  page: number;
  pageSize: number;
}

function statusValue(value: string | null): CycleTab {
  return cycleCountStatusSchema.safeParse(value).success ? (value as CycleTab) : 'all';
}

function layerValue(value: string | null): CycleLayer | undefined {
  return cycleCountLayerSchema.safeParse(value).success ? (value as CycleLayer) : undefined;
}

function cycleTypeValue(value: string | null): CycleType | undefined {
  return cycleTypeSchema.safeParse(value).success ? (value as CycleType) : undefined;
}

function dateValue(value: string | null): string | undefined {
  return businessDateSchema.safeParse(value).success ? (value as string) : undefined;
}

function keywordValue(value: string | null): string | undefined {
  const keyword = value?.trim();
  return keyword && keyword.length <= 80 ? keyword : undefined;
}

function readingFilterValue(value: string | null): CycleReadingFilter {
  return cycleCountReadingFilterSchema.safeParse(value).success ? (value as CycleReadingFilter) : 'all';
}

function warehouseValue(value: string | null): string | undefined {
  const code = value?.trim();
  return code && code.length <= 80 ? code : undefined;
}

function pageValue(value: string | null): number {
  const page = Number(value);
  return Number.isInteger(page) && page >= 1 ? page : 1;
}

function pageSizeValue(value: string | null): number {
  const size = Number(value);
  return (CYCLE_PAGE_SIZES as readonly number[]).includes(size) ? size : CYCLE_DEFAULT_PAGE_SIZE;
}

/** 从 URL 还原 tabs/快捷/高级条件；非法值按默认处理，不传给 API。 */
export function readCycleList(search: URLSearchParams): CycleListState {
  const warehouseCode = warehouseValue(search.get('warehouseCode'));
  const inventoryLayer = layerValue(search.get('inventoryLayer'));
  const cycleType = cycleTypeValue(search.get('cycleType'));
  const dateFrom = dateValue(search.get('dateFrom'));
  const dateTo = dateValue(search.get('dateTo'));
  const keyword = keywordValue(search.get('keyword'));
  const filter = readingFilterValue(search.get('filter'));
  return {
    tab: statusValue(search.get('status')),
    warehouseCode,
    inventoryLayer,
    cycleType,
    dateFrom,
    dateTo,
    keyword,
    filter,
    filtered: Boolean(
      warehouseCode || inventoryLayer || cycleType || dateFrom || dateTo || keyword || filter !== 'all',
    ),
    page: pageValue(search.get('page')),
    pageSize: pageSizeValue(search.get('pageSize')),
  };
}

/** 只发送列表接口认识的参数；空值不进入查询串。 */
export function cycleQuery(state: CycleListState): Record<string, string> {
  const params: Record<string, string> = {
    page: String(state.page),
    pageSize: String(state.pageSize),
  };
  if (state.tab !== 'all') params.status = state.tab;
  if (state.warehouseCode) params.warehouseCode = state.warehouseCode;
  if (state.inventoryLayer) params.inventoryLayer = state.inventoryLayer;
  if (state.cycleType) params.cycleType = state.cycleType;
  if (state.dateFrom) params.dateFrom = state.dateFrom;
  if (state.dateTo) params.dateTo = state.dateTo;
  if (state.keyword) params.keyword = state.keyword;
  if (state.filter !== 'all') params.filter = state.filter;
  return params;
}

export function patchCycleSearch(
  search: URLSearchParams,
  values: Record<string, string | undefined>,
): URLSearchParams {
  const next = new URLSearchParams(search);
  for (const [key, value] of Object.entries(values)) {
    if (value === undefined) next.delete(key);
    else next.set(key, value);
  }
  return next;
}

/** 清空快捷 + 高级条件，保留当前 tab 与 pageSize。 */
export function clearCycleFilters(search: URLSearchParams): URLSearchParams {
  const next = new URLSearchParams(search);
  for (const key of CYCLE_FILTER_KEYS) next.delete(key);
  next.set('page', '1');
  return next;
}
