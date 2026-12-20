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
  /** P13-WX S2：仅看有库存实桶（pieces>0）；旧调用不传时行为不变（仍含零库存行）。 */
  hasStock: z.literal('1').optional(),
  /** P13-WX S2：按标签找货单框（批号或等级包含匹配）；与 batchNo/grade/pieceWeightGrams 等 AND。 */
  label: text(64),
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
  /** P3-0e 粗位置/包装特征（实桶行自己的信息字段，不进桶键）。 */
  roughArea: z.string().max(64).nullable().optional(),
  packagingTrait: z.string().max(64).nullable().optional(),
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

/**
 * 桶级手工调整：货主是桶键必需项（不推断默认货主），只调整已有实桶件数。
 * 不支持改货主/跨货主转移、不新建桶键；批次/等级/具体件重用于定位。
 */
export const bucketAdjustmentSchema = z
  .strictObject({
    warehouseCode: z.string().min(1).max(80),
    ownerCode: z.string().min(1).max(80),
    productCode: z.string().min(1).max(80),
    batchId: z.uuid().nullable(),
    grade: z.string().trim().min(1).max(32).nullable(),
    pieceWeightGrams: z.number().int().positive().multipleOf(100),
    piecesDelta: z.number().int().min(-2_147_483_647).max(2_147_483_647),
    expectedPieces: z.number().int().min(0).max(2_147_483_647),
    reason: z.string().trim().min(1, '调整原因必填').max(500),
  })
  .refine((value) => value.piecesDelta !== 0, '调整量不能为零')
  .refine((value) => value.batchId !== null || value.grade === null, '无批次时不能填写等级');
export const bucketAdjustmentResultSchema = z.object({
  operationId: z.uuid(),
  operationType: z.literal('stock.adjust'),
  warehouseCode: z.string(),
  ownerCode: z.string(),
  productCode: z.string(),
  batchId: z.uuid().nullable(),
  batchNo: z.string().nullable(),
  grade: z.string().nullable(),
  pieceWeightGrams: integer.positive(),
  reason: z.string(),
  beforePieces: integer.nonnegative(),
  afterPieces: integer.nonnegative(),
});
export type BucketAdjustment = z.infer<typeof bucketAdjustmentSchema>;
export type BucketAdjustmentResult = z.infer<typeof bucketAdjustmentResultSchema>;
