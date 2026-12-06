import { z } from 'zod';
import { plannedWeightGramsSchema } from './outbound-plan.ts';
import { lineBatchIdSchema, lineGradeSchema, lineMeasureModeSchema } from './line-measure.ts';
import { DOCUMENT_EXTRA_LIMITS } from './document-types.ts';

const code = z
  .string()
  .trim()
  .min(1)
  .max(64)
  .regex(/^[a-zA-Z0-9_-]+$/);
const version = {
  revision: z.number().int().nonnegative(),
  digest: z.string().regex(/^[a-f0-9]{64}$/),
};
const planned = {
  plannedPackages: z.number().int().positive().max(1_000_000),
  plannedWeightGrams: plannedWeightGramsSchema,
};

export const planChangeLineSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('add_line'),
    productCode: code,
    ...planned,
    contractNo: z.string().trim().max(DOCUMENT_EXTRA_LIMITS.contractNo).nullable().optional(),
    memo: z.string().trim().max(DOCUMENT_EXTRA_LIMITS.memo).nullable().optional(),
    measureMode: lineMeasureModeSchema.optional(),
    batchId: lineBatchIdSchema.nullable().optional(),
    grade: lineGradeSchema.nullable().optional(),
  }),
  z.strictObject({ kind: z.literal('increase_line'), lineId: z.string().min(1).max(80), ...planned }),
  z.strictObject({ kind: z.literal('decrease_line'), lineId: z.string().min(1).max(80), ...planned }),
  z.strictObject({ kind: z.literal('end_pending'), lineId: z.string().min(1).max(80) }),
]);
export type PlanChangeLine = z.infer<typeof planChangeLineSchema>;

export const planChangeInputSchema = z.strictObject({
  ...version,
  reason: z.string().trim().min(1).max(500),
  changes: z.array(planChangeLineSchema).min(1).max(50),
});
export type PlanChangeInput = z.infer<typeof planChangeInputSchema>;

export const endPendingInputSchema = z.strictObject({
  ...version,
  reason: z.string().trim().min(1).max(500),
});
export type EndPendingInput = z.infer<typeof endPendingInputSchema>;

export const planChangeHeaderSchema = z.object({
  id: z.uuid(),
  orderId: z.string(),
  changeNo: z.number().int().positive(),
  reason: z.string(),
  baseRevision: z.number().int().nonnegative(),
  actor: z.string(),
  createdAt: z.string(),
});
