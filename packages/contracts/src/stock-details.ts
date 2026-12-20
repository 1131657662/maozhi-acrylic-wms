import { z } from 'zod';
import { ownerCodesSchema } from './owner-filter.ts';
import { WEB_LIST_PAGE_SIZES } from './list-display.ts';
import { stockAgingBucketsSchema, stockOverviewMovementSchema } from './stock-overview.ts';
import { webStockQuantitySchema } from './web-list.ts';
import { webStockQueryRowSchema } from './web-list-query.ts';

/**
 * P6-5 仓库/商品库存详情（只读）：两个接口均返回同一只读快照的 asOf/watermark，
 * 合计由服务端计算，页面不得重算；复用现有聚合层 + 实桶、待发、库龄与流水读模型。
 * 无迁移、无写链、无新权限点。
 */
const integer = z.number().int().safe();
const count = integer.nonnegative();
/** P17（§5.8/§2-24）：计数可失败，失败时 `total=null` 且不得用本页行数伪装总数。 */
const countStatus = z.enum(['ok', 'unavailable']);
const gapQuantity = z.strictObject({ packages: count, weightGrams: count });
const paging = {
  page: z.coerce.number().int().min(1).max(100000).default(1),
  pageSize: z.coerce
    .number()
    .int()
    .refine((value) => WEB_LIST_PAGE_SIZES.includes(value as (typeof WEB_LIST_PAGE_SIZES)[number]))
    .default(20),
};

export const stockWarehouseDetailQuerySchema = z.strictObject({
  owner: ownerCodesSchema,
  product: z.string().trim().max(200).default(''),
  /** P20（S10/N05）：精确商品身份过滤（与模糊 `product` 并存，供详情→最近流水精确保留）。 */
  productCode: z.string().trim().min(1).max(80).optional(),
  ...paging,
  sortBy: z.enum(['productName', 'packages', 'weightGrams', 'lastMovementAt']).default('weightGrams'),
  direction: z.enum(['asc', 'desc']).default('desc'),
});
export type StockWarehouseDetailQuery = z.infer<typeof stockWarehouseDetailQuerySchema>;

/** 仓库详情：KPI/store totals 为全仓 + 当前筛选；pageSubtotal/layerSubtotal 只含当前页。 */
export const stockWarehouseDetailSchema = z.strictObject({
  warehouse: z.strictObject({ code: z.string(), name: z.string(), active: z.boolean() }),
  /**
   * P17：行数计数状态。`total=null` 表示计数失败（`status='unavailable'`），
   * 页面显示「总数暂不可用」+ 重试，仍保留本页 items/pageSubtotal。
   */
  counts: z.strictObject({
    status: countStatus,
    total: count.nullable(),
    retryable: z.boolean(),
  }),
  totals: z.strictObject({
    onHand: webStockQuantitySchema,
    pending: webStockQuantitySchema,
    available: webStockQuantitySchema,
    productCount: count,
    ownerCount: count,
    aging: stockAgingBucketsSchema,
  }),
  /** P17：仓库详情行与查询行同口径（含业务编码与行级缺口字段）。 */
  items: z.array(webStockQueryRowSchema),
  pageSubtotal: webStockQuantitySchema,
  layerSubtotal: z.strictObject({
    aggregate: webStockQuantitySchema,
    bucket: webStockQuantitySchema,
  }),
  recentMovements: z.array(stockOverviewMovementSchema).max(6),
  asOf: z.iso.datetime(),
  watermark: z.string().regex(/^[a-f0-9]{64}$/),
});
export type StockWarehouseDetail = z.infer<typeof stockWarehouseDetailSchema>;

export const stockProductDetailQuerySchema = z.strictObject({
  warehouse: z.string().trim().min(1).max(80).optional(),
  owner: ownerCodesSchema,
  ...paging,
});
export type StockProductDetailQuery = z.infer<typeof stockProductDetailQuerySchema>;

export const stockProductWarehouseRowSchema = z.strictObject({
  warehouseCode: z.string(),
  warehouseName: z.string(),
  active: z.boolean(),
  onHand: webStockQuantitySchema,
  pending: webStockQuantitySchema,
  available: webStockQuantitySchema,
  aging: stockAgingBucketsSchema,
  lastMovementAt: z.iso.datetime().nullable(),
  /** P17：单仓缺口（本仓待发超过本仓在库的包/吨），净可发为正也要提示。 */
  hasGap: z.boolean(),
  gap: gapQuantity,
});
/** 件重桶明细只含实桶（is_shadow=0）；不返回 batchId/UUID。 */
export const stockProductBucketRowSchema = z.strictObject({
  warehouseCode: z.string(),
  warehouseName: z.string(),
  ownerCode: z.string(),
  ownerName: z.string(),
  batchNo: z.string().nullable(),
  grade: z.string().nullable(),
  pieceWeightGrams: integer.positive(),
  pieces: count,
  weightGrams: integer.nonnegative(),
});
/** 待发明细只计 open/partially_shipped；shipped 为有效已发（不是扫码数量）。 */
export const stockProductPendingRowSchema = z.strictObject({
  id: z.string(),
  number: z.string(),
  customerName: z.string(),
  status: z.string(),
  businessDate: z.string().nullable(),
  /** R1 F10：订单级有效业务日显示口径（有已确认趟取最新已确认趟统一有效日，否则单据级投影；原始 businessDate 保留）。 */
  effectiveBusinessDate: z.string().nullable(),
  planned: webStockQuantitySchema,
  shipped: webStockQuantitySchema,
  pending: webStockQuantitySchema,
  href: z.string().startsWith('/outbound/'),
});
export const stockProductDetailSchema = z.strictObject({
  product: z.strictObject({
    code: z.string(),
    name: z.string(),
    model: z.string().max(200).nullable(),
    ownerCode: z.string(),
    ownerName: z.string(),
    active: z.boolean(),
    sourceKind: z.string(),
  }),
  totals: z.strictObject({
    onHand: webStockQuantitySchema,
    pending: webStockQuantitySchema,
    available: webStockQuantitySchema,
    warehouseCount: count,
    aging: stockAgingBucketsSchema,
    /** P17：有缺口的仓库数（跨仓净额为正也照实提示）。 */
    gapWarehouseCount: count,
    gap: gapQuantity,
  }),
  warehouses: z.array(stockProductWarehouseRowSchema),
  buckets: z.array(stockProductBucketRowSchema),
  /** P17：`bucketCountStatus='unavailable'` 时 `bucketTotal=null`、`bucketTruncated=false`。 */
  bucketTotal: count.nullable(),
  bucketCountStatus: countStatus,
  bucketTruncated: z.boolean(),
  pendingOutbound: z.array(stockProductPendingRowSchema),
  pendingTotal: count.nullable(),
  pendingCountStatus: countStatus,
  pendingTruncated: z.boolean(),
  /** 仓库分布当前页合计（全商品合计见 totals）。 */
  pageSubtotal: webStockQuantitySchema,
  recentMovements: z.array(stockOverviewMovementSchema).max(6),
  asOf: z.iso.datetime(),
  watermark: z.string().regex(/^[a-f0-9]{64}$/),
});
export type StockProductDetail = z.infer<typeof stockProductDetailSchema>;
export const STOCK_DETAIL_BUCKET_LIMIT = 200;
export const STOCK_DETAIL_PENDING_LIMIT = 200;
