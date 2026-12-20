import type { ListParams } from '../web-lists/keys';
import { STOCK_SELECTION_CELLS_MAX } from './selection-model';

export type StockLayer = 'all' | 'aggregate' | 'bucket';

const ALL_LAYER: StockLayer = 'all';
const SELECTION_CELLS_MAX = STOCK_SELECTION_CELLS_MAX;

/** 截止库存无法承接的条件：显式提示，不静默丢弃；精确商品与搜索条件可承接。 */
export const AS_OF_DROPPED_KEYS: readonly string[] = [
  'productMode',
  'productList',
  'listMode',
  'exact',
  'batchNo',
  'grade',
  'split',
  'externalCode',
  'hasPending',
  'hasStock',
  'zeroStock',
  'planGap',
  'agingBucket',
  'hasUnaging',
  'attributes',
  'categoryCodes',
  'packagingTraits',
  'packageColors',
  'units',
  'lastMovementFrom',
  'lastMovementTo',
];

export interface StockAsOfLink {
  href: string;
  dropped: string[];
  rangeChange: boolean;
}

/**
 * R1/F11 查询页 → 截止库存（P19 §4.6）：入口必须使用与列表请求同一份生效参数。
 * - 默认视图不写 URL，若只读 URL 会丢失货主/仓库/关键词等条件并静默扩大截止范围；
 * - 精确保留货主+仓库+商品（`cells` 仅在查询 URL 自带 cells 时转发，不做仓库×商品笛卡尔积）；
 * - 单选/多选商品转 `productCodes` 精确商品身份（不再转发模糊 `productCode`）；
 * - 原范围含批号/等级/逐桶/单层时带 `from` 标记整款全部层范围变化，由截止页提示；
 * - 无法承接的条件仍以 `dropped` 显式提示，不静默退化成全量；
 * - `page/pageSize/sortBy/direction/scope` 等非筛选键不写入链接。
 * `layer` 由调用方传入当前列表实际生效的层视图（与列表查询同源）。
 */
export function stockAsOfHrefFromParams(params: ListParams, layer: StockLayer): StockAsOfLink {
  const out = new URLSearchParams();
  const owner = (params.owner ?? params.ownerCodes)?.trim();
  if (owner) out.set('ownerCodes', owner);
  const warehouses = params.warehouseCodes?.trim();
  if (warehouses) out.set('warehouseCodes', warehouses);
  const warehouse = params.warehouse?.trim();
  if (warehouse) out.set('warehouse', warehouse);
  for (const key of ['productModel', 'keyword', 'searchText', 'searchField', 'searchExact'] as const) {
    const value = params[key]?.trim();
    if (value) out.set(key, value);
  }
  const rawProductCodes = params.productCodes?.trim();
  const singleProductCode = params.productCode?.trim();
  const codes = [
    ...new Set(
      [
        ...(rawProductCodes ? rawProductCodes.split(',') : []),
        ...(singleProductCode ? [singleProductCode] : []),
      ]
        .map((code) => code.trim())
        .filter(Boolean),
    ),
  ];
  let overLimit = false;
  if (codes.length) {
    if (codes.length <= SELECTION_CELLS_MAX) out.set('productCodes', codes.join(','));
    else overLimit = true;
  } else {
    const product = params.product?.trim();
    if (product) out.set('product', product);
  }
  if (layer !== ALL_LAYER) out.set('layer', layer);
  const batchNo = params.batchNo?.trim();
  const grade = params.grade?.trim();
  const split = params.split?.trim();
  let from: string | undefined;
  if (batchNo) from = 'batch';
  else if (grade) from = 'grade';
  else if (split === 'bucket') from = 'bucket';
  else if (layer !== ALL_LAYER) from = 'layer';
  if (from) out.set('from', from);
  for (const key of ['packagesMin', 'packagesMax', 'weightGramsMin', 'weightGramsMax'] as const) {
    const value = params[key]?.trim();
    if (value) out.set(key, value);
  }
  if (['1', 'true'].includes(params.negativeStock ?? '')) out.set('negativeOnly', '1');
  const dropped = AS_OF_DROPPED_KEYS.filter((key) => {
    const value = params[key]?.trim();
    return Boolean(value) && value !== '0' && value !== 'false';
  });
  if (overLimit) dropped.push('productCodes');
  return {
    href: out.size ? `/stock/as-of?${out.toString()}` : '/stock/as-of',
    dropped,
    rangeChange: Boolean(from),
  };
}

/** 显式 URL 兼容包装：按“每个键首个值”转为生效参数后走同一实现（与旧 helper 对显式 URL 等价）。 */
export function stockAsOfHref(search: URLSearchParams, layer: StockLayer): StockAsOfLink {
  const params: ListParams = {};
  for (const key of new Set(search.keys())) {
    const value = search.get(key);
    if (value !== null) params[key] = value;
  }
  return stockAsOfHrefFromParams(params, layer);
}
