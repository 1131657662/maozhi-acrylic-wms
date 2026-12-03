import { z } from 'zod';
import { lineGradeSchema, pieceWeightGramsSchema } from './line-measure.ts';

export const OUTBOUND_MAX_LINES = 50;
export const OUTBOUND_ACTUAL_MAX_PACKAGES = 2_147_483_647;
export const OUTBOUND_ACTUAL_MAX_GRAMS = 99_999_999_999_900;
export const OUTBOUND_ACTUAL_PRECISION_GRAMS = 100;
/** 一行最多可选的桶数：与单行件重明细上限不同，桶按具体克重归组，通常很少。 */
export const OUTBOUND_MAX_BUCKETS_PER_LINE = 200;
/**
 * P3-3b2a 出库按桶实发：件重行提交所选具体桶与件数。
 * 桶键的仓/货主/商品由单据派生，客户端只提交可空的批次/等级与具体克重、件数。
 */
export const bucketAllocationSchema = z.strictObject({
  batchId: z.uuid().nullable(),
  grade: lineGradeSchema.nullable(),
  pieceWeightGrams: pieceWeightGramsSchema,
  pieces: z.number().int().positive().max(OUTBOUND_ACTUAL_MAX_PACKAGES),
});
export const actualQuantitySchema = z.strictObject({
  lineId: z.string().min(1).max(80),
  actualPackages: z.number().int().nonnegative().max(OUTBOUND_ACTUAL_MAX_PACKAGES),
  actualWeightGrams: z
    .number()
    .int()
    .nonnegative()
    .max(OUTBOUND_ACTUAL_MAX_GRAMS)
    .multipleOf(OUTBOUND_ACTUAL_PRECISION_GRAMS),
  overageReason: z.string().trim().max(500).optional(),
  // 按件重行必填、按包/吨行禁止；服务端校验合计与行/桶归属。
  buckets: z.array(bucketAllocationSchema).min(1).max(OUTBOUND_MAX_BUCKETS_PER_LINE).optional(),
});
export const confirmOutboundSchema = z.strictObject({
  revision: z.number().int().nonnegative(),
  digest: z.string().regex(/^[a-f0-9]{64}$/),
  lines: z.array(actualQuantitySchema).min(1).max(OUTBOUND_MAX_LINES),
});
export const outboundPrefillSchema = z.object({
  id: z.string(),
  revision: z.number().int(),
  digest: z.string(),
  lines: z.array(
    z.object({
      lineId: z.string(),
      scanPackages: z.number().int().nonnegative(),
      scanWeightGrams: z.number().int().nonnegative(),
    }),
  ),
});
export type ActualQuantity = z.infer<typeof actualQuantitySchema>;
export type BucketAllocation = z.infer<typeof bucketAllocationSchema>;
export type ConfirmOutbound = z.infer<typeof confirmOutboundSchema>;
