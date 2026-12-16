import { createQueryKeys } from '@lukemorales/query-key-factory';
import {
  STOCK_AS_OF_DEFAULT_PAGE_SIZE,
  STOCK_AS_OF_PAGE_SIZES,
  STOCK_AS_OF_SORT_FIELDS,
  STOCK_AS_OF_SOURCES,
  stockAsOfExportPreviewSchema,
  stockAsOfModelOptionsSchema,
  stockAsOfSchema,
  stockSearchFieldValid,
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

/**
 * F03-03：antd 排序回调的 field 取列 dataIndex（商品/仓库列为名称），真实排序键在 columnKey；
 * 以允许列表归一为 URL 的 sortBy，避免商品/仓库表头点击或 Enter/Space 被忽略。
 */
export function asOfSortField(columnKey: unknown, field: unknown): AsOfSort | undefined {
  for (const candidate of [columnKey, field]) {
    if (typeof candidate === 'string' && (STOCK_AS_OF_SORT_FIELDS as readonly string[]).includes(candidate))
      return candidate as AsOfSort;
  }
  return undefined;
}
/** P19：截止来源（只影响范围提示/来源条，不参与版本令牌）。 */
export type AsOfSource = (typeof STOCK_AS_OF_SOURCES)[number];
/** P19：精确组合 `[货主, 仓库, 商品]`（稳定身份，不在界面展示）。 */
export type AsOfCell = [owner: string, warehouse: string, product: string];
/** P19（T26/T28）：精确「货主+商品」成对身份（型号候选多选后应用；不得由货主×商品笛卡尔生成）。 */
export type AsOfOwnerProduct = [owner: string, product: string];

/** 与后端一致：精确组合/精确商品单次上限；超过按条件失效处理，不静默截断。 */
export const AS_OF_CELLS_MAX = 200;
export const AS_OF_PRODUCT_CODES_MAX = 200;
export const AS_OF_OWNER_PRODUCTS_MAX = 200;
/** 型号候选单页数量（服务端上限 200；默认 50 足够首屏与连续勾选）。 */
export const AS_OF_MODEL_PAGE_SIZE = 50;

const TABS: AsOfTab[] = ['result', 'pending-inbound', 'pending-outbound'];
const LAYERS: AsOfLayer[] = ['all', 'aggregate', 'bucket'];
const SUMMARY_BY: AsOfSummaryBy[] = ['owner', 'warehouse', 'product', 'none'];
const BASIS: AsOfBasis[] = ['auto', 'recalc', 'close'];
const SORTS: AsOfSort[] = [...STOCK_AS_OF_SORT_FIELDS];
const PAGE_SIZES: number[] = [...STOCK_AS_OF_PAGE_SIZES];
const SOURCES: AsOfSource[] = [...STOCK_AS_OF_SOURCES];
/** 转入截止时按整款全部层统计的来源（批次/等级/实桶/单层）。 */
const CONVERSION_SOURCES: AsOfSource[] = ['batch', 'grade', 'bucket', 'layer'];
/** 旧链接里查询页专有、截止无法承接的条件；保留在 URL 用于范围变化提示，不发给服务端。 */
export const AS_OF_LEGACY_SCOPE_KEYS = ['batchNo', 'grade', 'split', 'productList', 'listMode', 'exact'] as const;

/**
 * 截止库存的完整查询条件（P17 STOCK_GROUP_V2_SPEC §5.4；P19 增加 cells/productCodes/from/search*）。
 * 全部写进页面 URL：刷新、浏览器返回、分享都恢复同一范围，不会回退成全量。
 */
export interface AsOfParams {
  date: string;
  owner: string[];
  warehouseCodes: string[];
  productModel: string[];
  /** P19：精确商品身份多选（稳定商品 code，≤200）；`003` 不命中 `1003`。 */
  productCodes: string[];
  /** P19：精确「货主+商品」成对条件（≤200）；型号候选按货主+商品身份应用，SQL 成对匹配。 */
  ownerProducts: AsOfOwnerProduct[];
  /** P19：精确组合（仓库+货主+商品，≤200），全部层；不与其他条件做交叉组合。 */
  cells: AsOfCell[];
  /** P19：来源（查询/已选/批次/等级/实桶/单层/型号候选），用于范围提示。 */
  from?: AsOfSource;
  /** P19：综合搜索（旧 keyword 模糊保留）；只透传，页面不重算。 */
  searchText?: string;
  searchField?: string;
  searchExact?: boolean;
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
export type AsOfInvalid =
  | 'date'
  | 'future'
  | 'layer'
  | 'basis'
  | 'summaryBy'
  | 'tab'
  | 'from'
  | 'cells'
  | 'productCodes'
  | 'ownerProducts'
  | 'search'
  | 'range';

/** F-06：失效重查时只移除不可用的条件，其余筛选原样保留（绝不重置为全量）。 */
export function asOfInvalidKeys(invalid: AsOfInvalid): string[] {
  if (invalid === 'date' || invalid === 'future') return ['date'];
  if (invalid === 'cells') return ['cells', 'from'];
  if (invalid === 'productCodes') return ['productCodes'];
  if (invalid === 'ownerProducts') return ['ownerProducts'];
  if (invalid === 'from') return ['from'];
  if (invalid === 'search') return ['searchText', 'searchField', 'searchExact'];
  if (invalid === 'range') return ['packagesMin', 'packagesMax', 'weightGramsMin', 'weightGramsMax'];
  return [invalid];
}

export interface AsOfParsed {
  params: AsOfParams;
  invalid: AsOfInvalid | null;
  /** 来源带入了批次/等级/实桶/单层或查询页不可映射条件：截止按整款全部层，必须先提示范围变化。 */
  droppedScope: boolean;
}

export function defaultAsOfParams(date: string): AsOfParams {
  return {
    date,
    owner: [],
    warehouseCodes: [],
    productModel: [],
    productCodes: [],
    ownerProducts: [],
    cells: [],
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

/** 「货主+商品」成对身份的表单/标签稳定键（不含界面展示值）。 */
export function ownerProductKey(pair: AsOfOwnerProduct): string {
  return JSON.stringify([pair[0], pair[1]]);
}

export function parseOwnerProductKey(key: string): AsOfOwnerProduct | null {
  try {
    const value: unknown = JSON.parse(key);
    if (Array.isArray(value) && value.length === 2 && value.every((entry) => typeof entry === 'string' && entry.trim()))
      return [value[0].trim(), value[1].trim()];
  } catch {
    // 非法键按无效处理，不显示内部值。
  }
  return null;
}

/**
 * 解析精确「货主+商品」成对条件：接受单个 JSON 二维数组、单个二元数组或重复参数（每项为 JSON 二元数组）。
 * 去重保序（按货主+商品，不按 productCode）；格式错误或超过 200 项判为条件失效。
 */
function parseOwnerProducts(search: URLSearchParams): { ownerProducts: AsOfOwnerProduct[]; invalid: boolean } {
  const raw = search.getAll('ownerProducts').map((value) => value.trim()).filter(Boolean);
  const pairs: AsOfOwnerProduct[] = [];
  const push = (value: unknown): void => {
    if (Array.isArray(value) && value.length === 2 && value.every((entry) => typeof entry === 'string' && entry.trim())) {
      pairs.push([value[0].trim(), value[1].trim()]);
      return;
    }
    if (Array.isArray(value)) {
      for (const entry of value) push(entry);
      return;
    }
    throw new Error('invalid owner product');
  };
  try {
    for (const text of raw) {
      const parsed: unknown = JSON.parse(text);
      if (!Array.isArray(parsed)) throw new Error('invalid owner products');
      if (parsed.length === 2 && parsed.every((entry) => typeof entry === 'string')) push(parsed);
      else for (const entry of parsed) push(entry);
    }
  } catch {
    return { ownerProducts: [], invalid: true };
  }
  const seen = new Set<string>();
  const unique: AsOfOwnerProduct[] = [];
  for (const pair of pairs) {
    const key = ownerProductKey(pair);
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(pair);
  }
  if (unique.length > AS_OF_OWNER_PRODUCTS_MAX) return { ownerProducts: [], invalid: true };
  return { ownerProducts: unique, invalid: false };
}

/**
 * 解析精确组合 cells：接受单个 JSON 二维数组、单个三元组或重复参数（每项为 JSON 三元组）。
 * 去重保序；格式错误或超过 200 项判为条件失效（不发请求、不扩大范围）。
 */
function parseCells(search: URLSearchParams): { cells: AsOfCell[]; invalid: boolean } {
  const raw = search.getAll('cells').map((value) => value.trim()).filter(Boolean);
  const cells: AsOfCell[] = [];
  const push = (value: unknown): void => {
    if (Array.isArray(value) && value.length === 3 && value.every((entry) => typeof entry === 'string' && entry.trim())) {
      cells.push([value[0].trim(), value[1].trim(), value[2].trim()]);
      return;
    }
    if (Array.isArray(value)) {
      for (const entry of value) push(entry);
      return;
    }
    throw new Error('invalid cell');
  };
  try {
    for (const text of raw) {
      const parsed: unknown = JSON.parse(text);
      if (Array.isArray(parsed)) push(parsed);
      else throw new Error('invalid cells');
    }
  } catch {
    return { cells: [], invalid: true };
  }
  const seen = new Set<string>();
  const unique: AsOfCell[] = [];
  for (const cell of cells) {
    const key = JSON.stringify(cell);
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(cell);
  }
  if (unique.length > AS_OF_CELLS_MAX) return { cells: [], invalid: true };
  return { cells: unique, invalid: false };
}

/** 查询页按批/等级/桶/清单选货后转截止：这些条件截止口径无法保留，必须提示范围变成整款全部层。 */
function legacyDroppedScope(search: URLSearchParams): boolean {
  return AS_OF_LEGACY_SCOPE_KEYS.some((key) => {
    const value = search.get(key)?.trim();
    return Boolean(value) && value !== '0' && value !== 'false';
  });
}

/** 旧链接里带 batchNo/grade 时补出来源，保证范围提示与请求同口径、刷新/提交后不丢。 */
function legacySource(search: URLSearchParams): AsOfSource | undefined {
  if (search.get('batchNo')?.trim()) return 'batch';
  if (search.get('grade')?.trim()) return 'grade';
  return undefined;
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
  params.productCodes = multi(search, 'productCodes');
  params.warehouse = search.get('warehouse')?.trim() || undefined;
  params.product = search.get('product')?.trim() || undefined;
  params.keyword = search.get('keyword')?.trim() || undefined;
  const searchText = search.get('searchText')?.trim();
  if (searchText) params.searchText = searchText;
  const searchField = search.get('searchField')?.trim();
  if (searchField) params.searchField = searchField;
  params.searchExact = ['1', 'true'].includes(search.get('searchExact') ?? '');
  const pageSize = Number(search.get('pageSize'));
  if (PAGE_SIZES.includes(pageSize)) params.pageSize = pageSize;
  const page = Number(search.get('page'));
  if (Number.isInteger(page) && page >= 1) params.page = page;
  const sortBy = search.get('sortBy');
  if (SORTS.includes(sortBy as AsOfSort)) params.sortBy = sortBy as AsOfSort;
  params.direction = search.get('direction') === 'desc' ? 'desc' : 'asc';
  params.negativeOnly = ['1', 'true'].includes(search.get('negativeOnly') ?? '');
  let invalid: AsOfInvalid | null = null;
  const rawLayer = search.get('layer');
  const layerInvalid = Boolean(rawLayer) && !LAYERS.includes(rawLayer as AsOfLayer);
  const basis = search.get('basis');
  params.basis = BASIS.includes(basis as AsOfBasis) ? (basis as AsOfBasis) : 'auto';
  const summaryBy = search.get('summaryBy');
  params.summaryBy = SUMMARY_BY.includes(summaryBy as AsOfSummaryBy) ? (summaryBy as AsOfSummaryBy) : 'owner';
  const tab = search.get('tab');
  params.tab = TABS.includes(tab as AsOfTab) ? (tab as AsOfTab) : 'result';
  const rawFrom = search.get('from')?.trim();
  const fromInvalid = Boolean(rawFrom) && !SOURCES.includes(rawFrom as AsOfSource);
  const parsedCells = parseCells(search);
  const parsedOwnerProducts = parseOwnerProducts(search);
  if (!isDate(date)) invalid = 'date';
  else if (date > today) invalid = 'future';
  else if (layerInvalid) invalid = 'layer';
  else if (basis && !BASIS.includes(basis as AsOfBasis)) invalid = 'basis';
  else if (summaryBy && !SUMMARY_BY.includes(summaryBy as AsOfSummaryBy)) invalid = 'summaryBy';
  else if (tab && !TABS.includes(tab as AsOfTab)) invalid = 'tab';
  else if (fromInvalid) invalid = 'from';
  else if (parsedCells.invalid) invalid = 'cells';
  else if (params.productCodes.length > AS_OF_PRODUCT_CODES_MAX) invalid = 'productCodes';
  else if (parsedOwnerProducts.invalid) invalid = 'ownerProducts';
  else if (searchText && searchText.length > 200) invalid = 'search';
  else if (searchField && !stockSearchFieldValid(searchField)) invalid = 'search';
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
  params.layer = LAYERS.includes(rawLayer as AsOfLayer) ? (rawLayer as AsOfLayer) : 'all';
  params.cells = parsedCells.cells;
  params.ownerProducts = parsedOwnerProducts.ownerProducts;
  params.from = !fromInvalid && rawFrom ? (rawFrom as AsOfSource) : rawFrom ? undefined : legacySource(search);
  // 「按已选查截止」必须携带精确组合；空的 selection 会退化成全量，按条件失效处理。
  if (!invalid && params.from === 'selection' && params.cells.length === 0) invalid = 'cells';
  // 批次/等级/实桶/单层转入截止时按整款全部层统计：层条件归一到全部层，提示由 from/batchWarning 给出。
  if (params.from && CONVERSION_SOURCES.includes(params.from)) params.layer = 'all';
  return {
    params,
    invalid,
    droppedScope: Boolean(params.from && CONVERSION_SOURCES.includes(params.from)) || legacyDroppedScope(search),
  };
}

function scopeEntries(params: AsOfParams): [string, string][] {
  const entries: [string, string][] = [['date', params.date]];
  if (params.owner.length) entries.push(['owner', params.owner.join(',')]);
  if (params.warehouseCodes.length) entries.push(['warehouseCodes', params.warehouseCodes.join(',')]);
  if (params.productModel.length) entries.push(['productModel', params.productModel.join(',')]);
  if (params.productCodes.length) entries.push(['productCodes', params.productCodes.join(',')]);
  if (params.ownerProducts.length)
    entries.push([
      'ownerProducts',
      JSON.stringify(params.ownerProducts.map(([ownerCode, productCode]) => [ownerCode, productCode])),
    ]);
  if (params.cells.length)
    entries.push(['cells', JSON.stringify(params.cells.map(([owner, warehouse, product]) => [owner, warehouse, product]))]);
  if (params.from) entries.push(['from', params.from]);
  if (params.searchText) entries.push(['searchText', params.searchText]);
  if (params.searchField) entries.push(['searchField', params.searchField]);
  if (params.searchExact) entries.push(['searchExact', '1']);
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
  if (params.productCodes.length) search.set('productCodes', params.productCodes.join(','));
  if (params.ownerProducts.length)
    search.set(
      'ownerProducts',
      JSON.stringify(params.ownerProducts.map(([ownerCode, productCode]) => [ownerCode, productCode])),
    );
  if (params.cells.length)
    search.set('cells', JSON.stringify(params.cells.map(([owner, warehouse, product]) => [owner, warehouse, product])));
  if (params.from) search.set('from', params.from);
  if (params.searchText) search.set('searchText', params.searchText);
  if (params.searchField) search.set('searchField', params.searchField);
  if (params.searchExact) search.set('searchExact', '1');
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

/** P19：截止型号候选查询参数（按截止日/货主/仓库/层/口径联动；只读）。 */
export interface AsOfModelOptionsInput {
  date: string;
  owner: string[];
  warehouseCodes: string[];
  layer: AsOfLayer;
  basis: AsOfBasis;
  keyword?: string;
  page?: number;
  pageSize?: number;
}

export function asOfModelOptionsSearch(input: AsOfModelOptionsInput): URLSearchParams {
  const search = new URLSearchParams({
    date: input.date,
    layer: input.layer,
    basis: input.basis,
    page: String(input.page ?? 1),
    pageSize: String(input.pageSize ?? AS_OF_MODEL_PAGE_SIZE),
  });
  if (input.owner.length) search.set('owner', input.owner.join(','));
  if (input.warehouseCodes.length) search.set('warehouseCodes', input.warehouseCodes.join(','));
  const keyword = input.keyword?.trim().slice(0, 120);
  if (keyword) search.set('keyword', keyword);
  return search;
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
  /** P19：真实型号候选（只读；返回业务编码/品名/型号/包吨/仓库数/仅待确认），选择后按精确商品过滤。 */
  modelOptions: (input: AsOfModelOptionsInput) => ({
    queryKey: ['model-options', input],
    queryFn: () =>
      request(`/stock/as-of/model-options?${asOfModelOptionsSearch(input)}`, stockAsOfModelOptionsSchema),
  }),
});
