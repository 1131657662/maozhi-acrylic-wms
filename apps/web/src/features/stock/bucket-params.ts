import { kilogramsToGrams } from '../document-lines/measure-format';
import type { StockRowScope } from '@wms/contracts';
import type { ListParams } from '../web-lists/keys';

export const BUCKET_SORT_FIELDS = [
  'warehouseCode',
  'ownerCode',
  'productCode',
  'batchNo',
  'grade',
  'pieceWeightGrams',
  'pieces',
] as const;

export type BucketSortField = (typeof BUCKET_SORT_FIELDS)[number];

const DEFAULT_BUCKET_SORT: BucketSortField = 'warehouseCode';

/** 桶查询排序口径（全量桶层与行范围抽屉共用）：只接受 `/stock/buckets` 契约键。 */
export function bucketSortParams(params: { sortBy?: string; direction?: string }): {
  sortBy: BucketSortField;
  direction: 'asc' | 'desc';
} {
  return {
    sortBy: BUCKET_SORT_FIELDS.includes(params.sortBy as BucketSortField)
      ? (params.sortBy as BucketSortField)
      : DEFAULT_BUCKET_SORT,
    direction: params.direction === 'desc' ? 'desc' : 'asc',
  };
}

/** P25 §3.5.4：行范围抽屉只发送 rowScope + 分页/排序，不重复旧 owner/warehouse/product/batch 等过滤参数。 */
export function rowBucketQueryParams(input: {
  scope: StockRowScope;
  page: number | string;
  pageSize: number | string;
  sortBy?: string;
  direction?: string;
}): ListParams {
  const sort = bucketSortParams(input);
  return {
    page: String(input.page),
    pageSize: String(input.pageSize),
    sortBy: sort.sortBy,
    direction: sort.direction,
    rowScope: JSON.stringify(input.scope),
  };
}

/** 列表 URL 是字符串；件重按 kg 录入，接口只接受整数克（100 克精度）。 */
export function bucketPieceWeightGrams(value?: string): number | undefined {
  if (!value) return undefined;
  const grams = kilogramsToGrams(Number(value));
  return grams ?? undefined;
}

/**
 * 库存页件重桶查询参数：沿用聚合列表的货主/仓库/商品筛选与分页，
 * 新增只属于桶层的批号/等级/具体件重；排序字段只接受 `/stock/buckets` 契约里的键。
 */
export function bucketQueryParams(params: ListParams): ListParams {
  const { sortBy, direction } = bucketSortParams(params);
  const grams = bucketPieceWeightGrams(params.pieceWeight);
  return {
    page: params.page ?? '1',
    pageSize: params.pageSize ?? '50',
    sortBy,
    direction,
    ...(params.owner ? { owner: params.owner } : {}),
    ...(params.warehouse ? { warehouse: params.warehouse } : {}),
    ...(params.warehouseCodes ? { warehouseCodes: params.warehouseCodes } : {}),
    ...(params.product ? { product: params.product } : {}),
    ...(params.productCode ? { productCode: params.productCode } : {}),
    ...(params.batchNo ? { batchNo: params.batchNo } : {}),
    ...(params.grade ? { grade: params.grade } : {}),
    ...(grams ? { pieceWeightGrams: String(grams) } : {}),
  };
}

export function hasBucketFilters(params: ListParams): boolean {
  return ['owner', 'warehouse', 'warehouseCodes', 'product', 'productCode', 'batchNo', 'grade', 'pieceWeight'].some(
    (key) => Boolean(params[key]),
  );
}
