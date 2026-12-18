import { z } from 'zod';
import { lineGradeSchema, lineMeasureModeSchema, pieceWeightGramsSchema } from './line-measure.ts';

const code = z
  .string()
  .trim()
  .min(1)
  .max(64)
  .regex(/^[a-zA-Z0-9_-]+$/);
const barcode = z
  .string()
  .min(1)
  .max(80)
  .refine((value) => value.trim().length > 0 && !/\s/.test(value), '条码不能为空白或包含空白');

export const pendingItemInputSchema = z.strictObject({
  productCode: code,
  barcode: barcode.nullable().default(null),
  unitWeightGrams: pieceWeightGramsSchema.nullable().default(null),
  pieces: z.number().int().min(1).max(10_000).default(1),
  measureMode: lineMeasureModeSchema.default('package_tonne'),
  batchNo: z.string().trim().max(64).nullable().default(null),
  grade: lineGradeSchema.nullable().default(null),
  clientKey: z.string().min(1).max(80).nullable().default(null),
  entryMethod: z.enum(['scan', 'manual', 'select']).optional(),
});
export type PendingItemInput = z.infer<typeof pendingItemInputSchema>;

export const pendingItemAssignSchema = z.strictObject({ lineId: z.string().min(1).max(80) });
export const pendingItemRevokeSchema = z.strictObject({
  reason: z.string().trim().max(200).nullable().default(null),
});

export const pendingItemStatusSchema = z.enum(['pending', 'assigned', 'revoked']);
export type PendingItemStatus = z.infer<typeof pendingItemStatusSchema>;
export const pendingItemStatusLabels: Record<PendingItemStatus, string> = {
  pending: '待归行',
  assigned: '已归行',
  revoked: '已撤回',
};

export const pendingItemSchema = z.object({
  id: z.uuid(),
  orderId: z.string(),
  tripId: z.uuid(),
  ownerCode: z.string(),
  productCode: z.string(),
  productId: z.uuid(),
  productName: z.string(),
  productModel: z.string().nullable(),
  measureMode: z.enum(['package_tonne', 'piece_weight']),
  batchId: z.uuid().nullable(),
  batchNo: z.string().nullable(),
  grade: z.string().nullable(),
  barcode: z.string().nullable(),
  unitWeightGrams: z.number().int(),
  pieces: z.number().int(),
  weightGrams: z.number().int(),
  status: pendingItemStatusSchema,
  assignedLineId: z.string().nullable(),
  assignedBy: z.string().nullable(),
  assignedAt: z.string().nullable(),
  clientKey: z.string().nullable(),
  source: z.enum(['web', 'pda', 'miniapp']),
  entryMethod: z.enum(['scan', 'manual', 'select']),
  createdBy: z.string(),
  createdAt: z.string(),
  revokedBy: z.string().nullable(),
  revokedAt: z.string().nullable(),
  revokeReason: z.string().nullable(),
  /** P24：目录纠错/改单影响后的待核对（保留原项，不计入有效汇总）。 */
  reviewStatus: z.literal('pending').nullable().optional(),
  reviewReasons: z.array(z.string()).optional(),
});
export type PendingItem = z.infer<typeof pendingItemSchema>;

export const pendingItemListSchema = z.object({
  items: z.array(pendingItemSchema),
  totals: z.array(
    z.object({
      productCode: z.string(),
      productName: z.string(),
      pendingPieces: z.number().int(),
      pendingWeightGrams: z.number().int(),
      assignedPieces: z.number().int(),
      assignedWeightGrams: z.number().int(),
    }),
  ),
});
export type PendingItemList = z.infer<typeof pendingItemListSchema>;
