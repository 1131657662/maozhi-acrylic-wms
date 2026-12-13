import { createQueryKeys } from '@lukemorales/query-key-factory';
import {
  STOCK_AS_OF_DEFAULT_PAGE_SIZE,
  STOCK_AS_OF_PAGE_SIZES,
  STOCK_AS_OF_SORT_FIELDS,
  stockAsOfExportPreviewSchema,
  stockAsOfSchema,
} from '@wms/contracts';
import { request } from '../../api/client';

/** 截止库存页签：明细结果与两类待确认清单（待确认不计入合计、不导出）。 */
export type AsOfTab = 'result' | 'pending-inbound' | 'pending-outbound';
export type AsOfLayer = 'all' | 'aggregate' | 'bucket';
export type AsOfSummaryBy = 'owner' | 'warehouse' | 'product' | 'none';
export type AsOfBasis = 'auto' | 'recalc' | 'close';
export type AsOfSort = (typeof STOCK_AS_OF_SORT_FIELDS)[number];
export type AsOfFormat = 'xlsx' | 'csv';
export type AsOfLayout = 'reconciliation' | 'legacy';

const TABS: AsOfTab[] = ['result', 'pending-inbound', 'pending-outbound'];
const LAYERS: AsOfLayer[] = ['all', 'aggregate', 'bucket'];
const SUMMARY_BY: AsOfSummaryBy[] = ['owner', 'warehouse', 'product', 'none'];
const BASIS: AsOfBasis[] = ['auto', 'recalc', 'close'];
const SORTS: AsOfSort[] = [...STOCK_AS_OF_SORT_FIELDS];
const PAGE_SIZES: number[] = [...STOCK_AS_OF_PAGE_SIZES];

/**
 * 截止库存的完整查询条件（P17 STOCK_GROUP_V2_SPEC §5.4）。
 * 全部写进页面 URL：刷新、浏览器返回、分享都恢复同一范围，不会回退成全量。
 */
export interface AsOfParams {
  date: string;
  owner: string[];
  warehouseCodes: string[];
  productModel: string[];
  /** 旧参数：仓库名称/编码文本筛选，链接里可能带，保留原样提交。 */
  warehouse?: string;
  product?: string;
  keyword?: string;
  layer: AsOfLayer;
  basis: AsOfBasis;
  summaryBy: AsOfSummaryBy;
  tab: AsOfTab;
  packagesMin?: number;
  packagesMax?: number;
  weightGramsMin?: number;
  weightGramsMax?: number;
  negativeOnly: boolean;
  page: number;
  pageSize: number;
  sortBy: AsOfSort;
  direction: 'asc' | 'desc';
}

/** 范围类条件失效的原因码；界面按码给出中文说明，绝不静默退回默认范围。 */
export type AsOfInvalid = 'date' | 'layer' | 'basis' | 'summaryBy' | 'tab' | 'range';

/** F-06：失效重查时只移除不可用的条件，其余筛选原样保留（绝不重置为全量）。 */
export function asOfInvalidKeys(invalid: AsOfInvalid): string[] {
  if (invalid === 'date') return ['date'];
  if (invalid === 'range') return ['packagesMin', 'packagesMax', 'weightGramsMin', 'weightGramsMax'];
  return [invalid];
}

export interface AsOfParsed {
  params: AsOfParams;
  invalid: AsOfInvalid | null;
  /** 带入了按批/等级/桶/清单的条件：截止只按商品全部层，需要先提示范围变化。 */
  droppedScope: boolean;
}

export function defaultAsOfParams(date: string): AsOfParams {
  return {
    date,
    owner: [],
    warehouseCodes: [],
    productModel: [],
    layer: 'all',
    basis: 'auto',
    summaryBy: 'owner',
    tab: 'result',
    negativeOnly: false,
    page: 1,
    pageSize: STOCK_AS_OF_DEFAULT_PAGE_SIZE,
    sortBy: 'warehouseCode',
    direction: 'asc',
  };
}

/** 逗号/换行分隔的多值（兼容旧链接里重复参数）。 */
function multi(search: URLSearchParams, ...keys: string[]): string[] {
  const values = keys.flatMap((key) => search.getAll(key)).flatMap((value) => value.split(/[,\n]/));
  return [...new Set(values.map((value) => value.trim()).filter(Boolean))];
}

function optionalNumber(search: URLSearchParams, key: string): number | undefined | null {
  const raw = search.get(key);
  if (raw === null || raw.trim() === '') return undefined;
  const value = Number(raw);
  return Number.isInteger(value) && value >= 0 ? value : null;
}

function isDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = Date.parse(`${value}T00:00:00Z`);
  return Number.isFinite(parsed) && new Date(parsed).toISOString().slice(0, 10) === value;
}

/**
 * 严格解析 URL：日期与范围类枚举不合法时给出失效原因，由页面显示中文并禁用导出；
 * 排序、页码这类只影响展示的值按默认值容错，不改变统计范围。
 */
export function parseAsOfSearch(search: URLSearchParams, today: string): AsOfParsed {
  const date = search.get('date')?.trim() || today;
  const params = defaultAsOfParams(isDate(date) ? date : today);
  params.owner = multi(search, 'owner', 'ownerCodes');
  params.warehouseCodes = multi(search, 'warehouseCodes');
  params.productModel = multi(search, 'productModel');
  params.warehouse = search.get('warehouse')?.trim() || undefined;
  params.product = search.get('product')?.trim() || undefined;
  params.keyword = search.get('keyword')?.trim() || undefined;
  const pageSize = Number(search.get('pageSize'));
  if (PAGE_SIZES.includes(pageSize)) params.pageSize = pageSize;
  const page = Number(search.get('page'));
  if (Number.isInteger(page) && page >= 1) params.page = page;
  const sortBy = search.get('sortBy');
  if (SORTS.includes(sortBy as AsOfSort)) params.sortBy = sortBy as AsOfSort;
  params.direction = search.get('direction') === 'desc' ? 'desc' : 'asc';
  params.negativeOnly = ['1', 'true'].includes(search.get('negativeOnly') ?? '');
  const layer = search.get('layer');
  params.layer = LAYERS.includes(layer as AsOfLayer) ? (layer as AsOfLayer) : 'all';
  const basis = search.get('basis');
  params.basis = BASIS.includes(basis as AsOfBasis) ? (basis as AsOfBasis) : 'auto';
  const summaryBy = search.get('summaryBy');
  params.summaryBy = SUMMARY_BY.includes(summaryBy as AsOfSummaryBy) ? (summaryBy as AsOfSummaryBy) : 'owner';
  const tab = search.get('tab');
  params.tab = TABS.includes(tab as AsOfTab) ? (tab as AsOfTab) : 'result';
  let invalid: AsOfInvalid | null = null;
  if (!isDate(date)) invalid = 'date';
  else if (layer && !LAYERS.includes(layer as AsOfLayer)) invalid = 'layer';
  else if (basis && !BASIS.includes(basis as AsOfBasis)) invalid = 'basis';
  else if (summaryBy && !SUMMARY_BY.includes(summaryBy as AsOfSummaryBy)) invalid = 'summaryBy';
  else if (tab && !TABS.includes(tab as AsOfTab)) invalid = 'tab';
  else {
    for (const key of ['packagesMin', 'packagesMax', 'weightGramsMin', 'weightGramsMax'] as const) {
      const value = optionalNumber(search, key);
      if (value === null) invalid = 'range';
      else if (value !== undefined) params[key] = value;
    }
    if (!invalid && params.packagesMin !== undefined && params.packagesMax !== undefined && params.packagesMin > params.packagesMax)
      invalid = 'range';
    if (
      !invalid &&
      params.weightGramsMin !== undefined &&
      params.weightGramsMax !== undefined &&
      params.weightGramsMin > params.weightGramsMax
    )
      invalid = 'range';
  }
  return { params, invalid, droppedScope: droppedScope(search) };
}

/** 查询页按批/等级/桶/清单选货后转截止：这些条件截止口径无法保留，必须提示范围变成整款全部层。 */
function droppedScope(search: URLSearchParams): boolean {
  return ['batchNo', 'grade', 'split', 'productList', 'listMode', 'exact'].some((key) => {
    const value = search.get(key)?.trim();
    return Boolean(value) && value !== '0' && value !== 'false';
  });
}

function scopeEntries(params: AsOfParams): [string, string][] {
  const entries: [string, string][] = [['date', params.date]];
  if (params.owner.length) entries.push(['owner', params.owner.join(',')]);
  if (params.warehouseCodes.length) entries.push(['warehouseCodes', params.warehouseCodes.join(',')]);
  if (params.productModel.length) entries.push(['productModel', params.productModel.join(',')]);
  if (params.warehouse) entries.push(['warehouse', params.warehouse]);
  if (params.product) entries.push(['product', params.product]);
  if (params.keyword) entries.push(['keyword', params.keyword]);
  entries.push(['layer', params.layer], ['basis', params.basis], ['summaryBy', params.summaryBy], ['tab', params.tab]);
  if (params.packagesMin !== undefined) entries.push(['packagesMin', String(params.packagesMin)]);
  if (params.packagesMax !== undefined) entries.push(['packagesMax', String(params.packagesMax)]);
  if (params.weightGramsMin !== undefined) entries.push(['weightGramsMin', String(params.weightGramsMin)]);
  if (params.weightGramsMax !== undefined) entries.push(['weightGramsMax', String(params.weightGramsMax)]);
  if (params.negativeOnly) entries.push(['negativeOnly', '1']);
  return entries;
}

/** 查询接口地址：同一套范围 + 分页排序。 */
export function asOfSearch(params: AsOfParams): URLSearchParams {
  const search = new URLSearchParams(scopeEntries(params));
  search.set('page', String(params.page));
  search.set('pageSize', String(params.pageSize));
  search.set('sortBy', params.sortBy);
  search.set('direction', params.direction);
  return search;
}

/** 导出与预览忽略分页：范围条件相同，行集为全部筛选结果（服务端快照）。 */
export function asOfExportSearch(
  params: AsOfParams,
  options: { format?: AsOfFormat; layout?: AsOfLayout; versionToken?: string } = {},
): URLSearchParams {
  const search = new URLSearchParams(scopeEntries(params));
  if (options.format) search.set('format', options.format);
  if (options.layout) search.set('layout', options.layout);
  if (options.versionToken) search.set('versionToken', options.versionToken);
  return search;
}

/**
 * 页面 URL：范围条件全部写入；只省略与默认值相同的展示类条件，保持可分享、可返回。
 * 失效的原条件不会被悄悄删除，页面据 URL 判定失效并禁导出。
 */
export function asOfHref(params: AsOfParams): string {
  const search = new URLSearchParams({ date: params.date, tab: params.tab });
  if (params.owner.length) search.set('owner', params.owner.join(','));
  if (params.warehouseCodes.length) search.set('warehouseCodes', params.warehouseCodes.join(','));
  if (params.productModel.length) search.set('productModel', params.productModel.join(','));
  if (params.warehouse) search.set('warehouse', params.warehouse);
  if (params.product) search.set('product', params.product);
  if (params.keyword) search.set('keyword', params.keyword);
  if (params.layer !== 'all') search.set('layer', params.layer);
  if (params.basis !== 'auto') search.set('basis', params.basis);
  if (params.summaryBy !== 'owner') search.set('summaryBy', params.summaryBy);
  if (params.packagesMin !== undefined) search.set('packagesMin', String(params.packagesMin));
  if (params.packagesMax !== undefined) search.set('packagesMax', String(params.packagesMax));
  if (params.weightGramsMin !== undefined) search.set('weightGramsMin', String(params.weightGramsMin));
  if (params.weightGramsMax !== undefined) search.set('weightGramsMax', String(params.weightGramsMax));
  if (params.negativeOnly) search.set('negativeOnly', '1');
  if (params.page > 1) search.set('page', String(params.page));
  if (params.pageSize !== STOCK_AS_OF_DEFAULT_PAGE_SIZE) search.set('pageSize', String(params.pageSize));
  if (params.sortBy !== 'warehouseCode') search.set('sortBy', params.sortBy);
  if (params.direction !== 'asc') search.set('direction', params.direction);
  return search.toString();
}

export interface AsOfPreviewInput {
  params: AsOfParams;
  format: AsOfFormat;
  layout: AsOfLayout;
}

export const asOfKeys = createQueryKeys('stock-as-of', {
  view: (params: AsOfParams) => ({
    queryKey: [params],
    queryFn: () => request(`/stock/as-of?${asOfSearch(params)}`, stockAsOfSchema),
  }),
  /** P17：导出前统一预览（只读，不生成文件），返回行数/货主数/文件名与同一版本令牌。 */
  preview: (input: AsOfPreviewInput) => ({
    queryKey: ['preview', input.params, input.format, input.layout],
    queryFn: () =>
      request(`/stock/as-of/export-preview?${asOfExportSearch(input.params, input)}`, stockAsOfExportPreviewSchema),
  }),
});
