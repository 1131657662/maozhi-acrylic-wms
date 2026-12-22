import { z } from 'zod';
import { lineGradeSchema, pieceWeightGramsSchema } from './line-measure.ts';
import { bucketGroupsSchema, PIECE_WEIGHT_BUCKETS_MAX_PER_LINE } from './bucket-groups.ts';

export const OUTBOUND_MAX_LINES = 50;
export const OUTBOUND_ACTUAL_MAX_PACKAGES = 2_147_483_647;
export const OUTBOUND_ACTUAL_MAX_GRAMS = 99_999_999_999_900;
export const OUTBOUND_ACTUAL_PRECISION_GRAMS = 100;
/** 一行最多可选的桶数：与单行件重明细上限不同，桶按具体克重归组，通常很少。 */
export const OUTBOUND_MAX_BUCKETS_PER_LINE = 200;
export { PIECE_WEIGHT_BUCKETS_MAX_PER_LINE };
/**
 * P5-0 实发四态：只有 shipped 写库存/流水/发货数量；not_shipped 保留本趟 0/0 记录；
 * weight_pending/unrecorded 是确认前状态，整车确认 422。省略状态时按 O2 兼容：
 * 两个显式数字（含 0）=shipped，任一空白/缺行=unrecorded。
 */
export const lineDispositionSchema = z.enum(['shipped', 'not_shipped', 'weight_pending', 'unrecorded']);
export type LineDisposition = z.infer<typeof lineDispositionSchema>;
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
  lineDisposition: lineDispositionSchema.optional(),
  actualPackages: z.number().int().nonnegative().max(OUTBOUND_ACTUAL_MAX_PACKAGES).nullable().default(null),
  actualWeightGrams: z
    .number()
    .int()
    .nonnegative()
    .max(OUTBOUND_ACTUAL_MAX_GRAMS)
    .multipleOf(OUTBOUND_ACTUAL_PRECISION_GRAMS)
    .nullable()
    .default(null),
  notShippedReason: z.string().trim().max(500).nullable().default(null),
  overageReason: z.string().trim().max(500).optional(),
  // 按件重行必填、按包/吨行禁止；服务端校验合计与行/桶归属。
  buckets: z.array(bucketAllocationSchema).min(1).max(OUTBOUND_MAX_BUCKETS_PER_LINE).optional(),
  // R1-15：完整实际库存身份分组（与旧 buckets 同键二选一，规范上限 10,000 桶/行）。
  bucketGroups: bucketGroupsSchema.optional(),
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
/** 确认请求行输入类型：null/缺字段表示空白，服务端绝不补 0；默认值由 schema 在解析时补齐。 */
export type ActualQuantity = z.input<typeof actualQuantitySchema>;
export type BucketAllocation = z.infer<typeof bucketAllocationSchema>;
export type ConfirmOutbound = z.infer<typeof confirmOutboundSchema>;
