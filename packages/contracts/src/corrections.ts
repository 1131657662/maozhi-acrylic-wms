import { z } from 'zod';
import { businessDateSchema, effectiveDateBasisSchema } from './business-date.ts';
import { lineGradeSchema, lineMeasureModeSchema, pieceWeightGramsSchema } from './line-measure.ts';

export const correctionKindSchema = z.enum(['inbound', 'outbound']);
export const correctionCopy = {
  chooseShipment: '选择发货批次',
  shipment: (seq: number, vehicle: string, date: string) => `第 ${seq} 次发货 · ${vehicle || '车号未记录'} · ${date}`,
};
// BIGINT identifiers travel as decimal strings without JS Number precision loss.
export const shipmentLineIdSchema = z
  .string()
  .regex(/^[1-9][0-9]{0,19}$/)
  .refine((value) => value.length < 20 || value <= '18446744073709551615', '发货行编号无效');
const quantity = z.object({ packages: z.number().int(), weightGrams: z.number().int() });
/** P3-3b2a：件重行更正的桶级绝对件数（after），只允许原发货桶键；未列出的原桶键视为 0。 */
export const correctionBucketSchema = z.strictObject({
  batchId: z.uuid().nullable(),
  grade: lineGradeSchema.nullable(),
  pieceWeightGrams: pieceWeightGramsSchema,
  pieces: z.number().int().nonnegative().max(2_147_483_647),
});
const bucketQuantity = z.object({
  batchId: z.string().nullable(),
  /** P13-WX R3（§9.5）：实际业务批号（product_batches.batch_no）；无批为 null，绝不回显 UUID。 */
  batchNo: z.string().nullable().default(null),
  grade: z.string().nullable(),
  pieceWeightGrams: z.number().int().positive(),
  before: quantity,
  after: quantity,
  delta: quantity,
});
export const correctionInputSchema = z.strictObject({
  expectedCorrectionRevision: z.number().int().nonnegative(),
  previousCorrectionId: z.uuid().nullable(),
  reason: z.string().trim().min(1).max(500),
  // P3-0c：可选业务日期；缺省按原单据/原确认流水业务日，写差额流水归属日。
  effectiveBusinessDate: businessDateSchema.optional(),
  lines: z
    .array(
      z.strictObject({
        originalLineId: z.string().min(1).max(80),
        shipmentLineId: shipmentLineIdSchema.optional(),
        packages: z.number().int().min(0).max(1_000_000),
        weightGrams: z.number().int().min(0).max(99_999_999_999_900).multipleOf(100),
        // 件重行必填、按包/吨行禁止；与发货确认同桶键。
        buckets: z.array(correctionBucketSchema).max(200).optional(),
      }),
    )
    .min(1)
    .max(50),
});
export const correctionLineSchema = z.object({
  originalLineId: z.string(),
  shipmentLineId: shipmentLineIdSchema.nullable().optional(),
  measureMode: lineMeasureModeSchema.default('package_tonne'),
  shipment: z
    .object({ seq: z.number().int().positive(), vehicleNo: z.string(), shippedAt: z.string() })
    .nullable()
    .optional(),
  productCode: z.string(),
  before: quantity,
  after: quantity,
  delta: quantity,
  buckets: z.array(bucketQuantity).default([]),
});
export const correctionSchema = z.object({
  id: z.uuid(),
  number: z.string(),
  kind: correctionKindSchema,
  originalId: z.string(),
  previousCorrectionId: z.uuid().nullable(),
  revision: z.number().int(),
  reason: z.string(),
  actor: z.string(),
  createdAt: z.string(),
  operationId: z.uuid(),
  offsetOperationId: z.uuid().nullable(),
  lines: z.array(correctionLineSchema),
});
export const correctionSummarySchema = z.object({
  revision: z.number().int(),
  allowed: z.boolean(),
  offset: z.boolean(),
  original: quantity,
  effective: quantity,
  delta: quantity,
  latest: z.object({ id: z.uuid(), number: z.string(), createdAt: z.string() }).nullable(),
  // P3-0c：更正缺省归属日（按当前选择的发货批次/原行取最晚原流水业务日）与可改选依据。
  effectiveBusinessDate: businessDateSchema.nullable().default(null),
  effectiveBusinessDateBasis: effectiveDateBasisSchema.nullable().default(null),
  documentEffectiveBusinessDate: businessDateSchema.nullable().default(null),
  originalEffectiveDates: z.array(businessDateSchema).default([]),
  lines: z.array(
    z.object({
      originalLineId: z.string(),
      productCode: z.string(),
      productName: z.string(),
      /** 入库：该原行确认流水的业务日（多行取最晚由前端汇总）。 */
      effectiveBusinessDate: businessDateSchema.nullable().default(null),
      shipments: z
        .array(
          z.object({
            shipmentLineId: shipmentLineIdSchema,
            seq: z.number().int(),
            vehicleNo: z.string(),
            shippedAt: z.string(),
            /** 出库：该发货批次确认流水的业务日，切换批次时用于重算缺省日期。 */
            effectiveBusinessDate: businessDateSchema.nullable().default(null),
            original: quantity,
            effective: quantity,
            buckets: z
              .array(
                z.object({
                  batchId: z.string().nullable(),
                  /** P13-WX R3（§9.5）：实际业务批号（product_batches.batch_no）；缺批号旧数据为 null，前端显示不可辨。 */
                  batchNo: z.string().nullable().default(null),
                  grade: z.string().nullable(),
                  pieceWeightGrams: z.number().int().positive(),
                  original: quantity,
                  effective: quantity,
                }),
              )
              .default([]),
          }),
        )
        .optional(),
      measureMode: lineMeasureModeSchema.default('package_tonne'),
      original: quantity,
      effective: quantity,
      delta: quantity,
      buckets: z
        .array(
          z.object({
            batchId: z.string().nullable(),
            /** P13-WX R3（§9.5）：实际业务批号（product_batches.batch_no）；缺批号旧数据为 null，前端显示不可辨。 */
            batchNo: z.string().nullable().default(null),
            grade: z.string().nullable(),
            pieceWeightGrams: z.number().int().positive(),
            original: quantity,
            effective: quantity,
          }),
        )
        .default([]),
    }),
  ),
  records: z.array(correctionSchema),
});
export type CorrectionKind = z.infer<typeof correctionKindSchema>;
export type CorrectionInput = z.infer<typeof correctionInputSchema>;
export type Correction = z.infer<typeof correctionSchema>;
export type CorrectionSummary = z.infer<typeof correctionSummarySchema>;
export interface CorrectionTarget {
  kind: CorrectionKind;
  id: string;
}
