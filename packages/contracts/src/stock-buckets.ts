import { z } from 'zod';
import { ownerCodesSchema } from './owner-filter.ts';
import { reportDimensionFields } from './report-interactions.ts';

const integer = z.number().int().safe();
const text = (max: number) => z.string().trim().max(max).default('');

/** P25 §3.5：`rowScope` 原始 JSON 字符串（URL 解码后）最大长度；超过即 422，不截断/不部分解析。 */
export const STOCK_ROW_SCOPE_MAX_LENGTH = 2048;

const rowScopeCode = (max: number) => z.string().trim().min(1).max(max);
const rowScopeOptionalText = (max: number) => z.string().trim().min(1).max(max).nullable().optional();

/**
 * P25 §3.5 / A07 件重桶当前行精确范围（只读）：
 * - `warehouseCode`/`ownerCode`/`productCode` 必填精确等值；`ownerCode` 作为显式货主范围（停用货主不被默认范围隐藏）。
 * - `batchNo`/`grade` 缺席=不限；显式 `null`=只空值（服务端分别按 `b.batch_id IS NULL`/`b.grade IS NULL`）；有值=精确等值。
 * - `pieceWeightGrams` 缺席=不限；整数克精确等值（与行字段同单位，不二次换算）。
 * 严格对象：未知键/类型错误/空串/越界一律拒绝（HTTP 层映射为 422），不返回部分结果。
 */
export const stockRowScopeSchema = z.strictObject({
  warehouseCode: rowScopeCode(80),
  ownerCode: rowScopeCode(80),
  productCode: rowScopeCode(80),
  batchNo: rowScopeOptionalText(64),
  grade: rowScopeOptionalText(32),
  pieceWeightGrams: z.number().int().min(100).max(9_999_999_999).optional(),
});
export type StockRowScope = z.infer<typeof stockRowScopeSchema>;

/**
 * 查询串中的 `rowScope` 是 URL 编码后的 JSON 对象字符串。
 * 非字符串（重复参数数组/嵌套对象）、空串、超长、非法 JSON、非对象 JSON 统一转成校验失败（422）；
 * 合法对象的字段校验交给 `stockRowScopeSchema`；OpenAPI 文档另见 API 层仅供文档的字符串声明。
 */
function decodeRowScope(value: unknown): unknown {
  if (value === undefined) return undefined;
  if (typeof value !== 'string' || value.length === 0 || value.length > STOCK_ROW_SCOPE_MAX_LENGTH) return null;
  try {
    const parsed: unknown = JSON.parse(value);
    return parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}
export const stockRowScopeQuerySchema = z
  .preprocess(decodeRowScope, stockRowScopeSchema.optional())
  .meta({
    description:
      'URL 编码后的 JSON 对象字符串（整段原始 JSON ≤2048 字符），非嵌套查询对象；属性见对象 schema，批号/等级 null 表示仅空值。',
  });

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
  /** P25：当前行件重明细精确范围（JSON 对象字符串）；未传时与历史行为完全一致。 */
  rowScope: stockRowScopeQuerySchema,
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
