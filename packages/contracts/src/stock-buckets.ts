import { z } from 'zod';
import { ownerCodesSchema } from './owner-filter.ts';
import { reportDimensionFields } from './report-interactions.ts';

const integer = z.number().int().safe();
const text = (max: number) => z.string().trim().max(max).default('');

/** 件重桶只读查询：实时库存（is_shadow=0），不参与出库扣减与影子切换。 */
export const stockBucketQuerySchema = z.strictObject({
  page: z.coerce.number().int().min(1).max(100000).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(50),
  owner: ownerCodesSchema,
  ...reportDimensionFields,
  warehouse: text(200),
  product: text(200),
  batchNo: text(64),
  grade: text(32),
  pieceWeightGrams: z.coerce.number().int().min(100).max(9_999_999_999).optional(),
  sortBy: z
    .enum(['warehouseCode', 'ownerCode', 'productCode', 'batchNo', 'grade', 'pieceWeightGrams', 'pieces'])
    .default('warehouseCode'),
  direction: z.enum(['asc', 'desc']).default('asc'),
});
export type StockBucketQuery = z.infer<typeof stockBucketQuerySchema>;

export const stockBucketRowSchema = z.strictObject({
  id: z.string(),
  warehouseCode: z.string(),
  warehouseName: z.string(),
  ownerCode: z.string(),
  ownerName: z.string(),
  productCode: z.string(),
  productName: z.string(),
  /** 型号来自商品主数据（P3-3b1 Web 看桶需要「商品/型号」两列）；历史商品可能为空。 */
  productModel: z.string().max(200).nullable(),
  batchId: z.string().nullable(),
  batchNo: z.string().nullable(),
  grade: z.string().nullable(),
  pieceWeightGrams: integer.positive(),
  pieces: integer.nonnegative(),
  weightGrams: integer.nonnegative(),
  lastInboundAt: z.string().nullable(),
});
export const stockBucketSummarySchema = z.strictObject({
  pieces: integer.nonnegative(),
  weightGrams: integer.nonnegative(),
});
export const stockBucketListSchema = z.strictObject({
  items: z.array(stockBucketRowSchema),
  total: integer.nonnegative(),
  page: integer.positive(),
  pageSize: integer.positive(),
  summary: stockBucketSummarySchema,
  asOf: z.iso.datetime(),
});
export type StockBucketRow = z.infer<typeof stockBucketRowSchema>;
export type StockBucketList = z.infer<typeof stockBucketListSchema>;
