import { z } from 'zod';
import { businessDateSchema, effectiveDateBasisSchema } from './business-date.ts';

export const documentKindLifecycleSchema = z.enum(['inbound', 'outbound']);
export type LifecycleKind = z.infer<typeof documentKindLifecycleSchema>;
export const lifecycleActionSchema = z.enum(['reverse', 'void']);
export const lifecycleCommandSchema = z.strictObject({
  reason: z.string().trim().min(1, '必须填写原因').max(500),
  expectedToken: z.string().regex(/^[a-f0-9]{64}$/),
  // P3-0c：可选业务日期；缺省按原单据/原流水业务日，用于反向流水的归属日。
  effectiveBusinessDate: businessDateSchema.optional(),
});
export const MAX_BATCH_REVERSE_ITEMS = 50;
export const BATCH_CONFIRM_DISPLAY_LIMIT = 20;
export const batchReverseItemSchema = z.strictObject({
  id: z
    .string()
    .min(1)
    .max(64)
    .regex(/^[a-zA-Z0-9_-]+$/),
  expectedToken: z.string().regex(/^[a-f0-9]{64}$/),
  key: z.uuid(),
});
export const batchReverseCommandSchema = z.strictObject({
  kind: documentKindLifecycleSchema,
  reason: z.string().trim().min(1, '必须填写原因').max(500),
  // P3-0c：批量撤销共用同一个可选业务日期；缺省逐单回退原单据/原流水业务日。
  effectiveBusinessDate: businessDateSchema.optional(),
  items: z.array(batchReverseItemSchema).min(1).max(MAX_BATCH_REVERSE_ITEMS),
});
/** P8-L：批量撤销前一次只读预览；1–50 单，去重后校验。 */
export const batchPreviewCommandSchema = z.strictObject({
  kind: documentKindLifecycleSchema,
  ids: z.preprocess(
    (value) => (Array.isArray(value) ? [...new Set(value)] : value),
    z
      .array(
        z
          .string()
          .min(1)
          .max(64)
          .regex(/^[a-zA-Z0-9_-]+$/),
      )
      .min(1)
      .max(MAX_BATCH_REVERSE_ITEMS),
  ),
});
export const lifecycleBlockerSchema = z.object({ code: z.string(), message: z.string() });
export const compensationLineSchema = z.object({
  journalId: z.number().int(),
  productCode: z.string(),
  warehouseCode: z.string(),
  packagesDelta: z.number().int(),
  weightDeltaGrams: z.number().int(),
  packagesBefore: z.number().int(),
  weightBeforeGrams: z.number().int(),
  packagesAfter: z.number().int(),
  weightAfterGrams: z.number().int(),
  // P3-3b2a：按层撤销；聚合行保持默认值，桶行聚合 delta 为 0、件数/桶键非空。
  layer: z.enum(['aggregate', 'bucket']).default('aggregate'),
  productId: z.string().nullable().default(null),
  batchId: z.string().nullable().default(null),
  batchNo: z.string().nullable().default(null),
  grade: z.string().nullable().default(null),
  pieceWeightGrams: z.number().int().positive().nullable().default(null),
  piecesDelta: z.number().int().nullable().default(null),
  piecesBefore: z.number().int().nonnegative().nullable().default(null),
  piecesAfter: z.number().int().nonnegative().nullable().default(null),
});
export const closureSchema = z.object({
  id: z.uuid(),
  action: lifecycleActionSchema,
  reason: z.string(),
  actor: z.string(),
  createdAt: z.string(),
  originalOperationId: z.uuid().nullable(),
  compensationOperationId: z.uuid().nullable(),
});
export const lifecyclePreviewSchema = z.object({
  kind: documentKindLifecycleSchema,
  id: z.string(),
  number: z.string(),
  status: z.string().nullable(),
  action: lifecycleActionSchema.nullable(),
  allowed: z.boolean(),
  token: z.string(),
  originalOperationId: z.uuid().nullable(),
  lines: z.array(compensationLineSchema),
  blockers: z.array(lifecycleBlockerSchema),
  closure: closureSchema.nullable(),
  // P3-0c：撤销预览给出缺省归属日（原确认流水业务日，多批次取最晚），作废/终态为 null。
  effectiveBusinessDate: businessDateSchema.nullable().default(null),
  effectiveBusinessDateBasis: effectiveDateBasisSchema.nullable().default(null),
  originalEffectiveDates: z.array(businessDateSchema).default([]),
});
export const batchReverseResultSchema = z.strictObject({
  id: z.string(),
  number: z.string(),
  success: z.boolean(),
  code: z.string().nullable(),
  message: z.string().nullable(),
});
export const batchReverseResponseSchema = z.strictObject({
  kind: documentKindLifecycleSchema,
  total: z.number().int().nonnegative(),
  succeeded: z.number().int().nonnegative(),
  failed: z.number().int().nonnegative(),
  results: z.array(batchReverseResultSchema),
});
export const batchPreviewItemSchema = z.strictObject({
  id: z.string(),
  number: z.string(),
  status: z.string().nullable(),
  allowed: z.boolean(),
  token: z.string(),
  packages: z.number().int().nonnegative(),
  weightGrams: z.number().int().nonnegative(),
  originalEffectiveDates: z.array(businessDateSchema),
  blockers: z.array(lifecycleBlockerSchema),
});
export const batchPreviewResponseSchema = z.strictObject({
  kind: documentKindLifecycleSchema,
  total: z.number().int().nonnegative(),
  items: z.array(batchPreviewItemSchema),
});
export type LifecyclePreview = z.infer<typeof lifecyclePreviewSchema>;
export type LifecycleCommand = z.infer<typeof lifecycleCommandSchema>;
export type LifecycleAction = z.infer<typeof lifecycleActionSchema>;
export type LifecycleBlocker = z.infer<typeof lifecycleBlockerSchema>;
export type BatchReverseCommand = z.infer<typeof batchReverseCommandSchema>;
export type BatchReverseResponse = z.infer<typeof batchReverseResponseSchema>;
export type BatchPreviewCommand = z.infer<typeof batchPreviewCommandSchema>;
export type BatchPreviewResponse = z.infer<typeof batchPreviewResponseSchema>;
