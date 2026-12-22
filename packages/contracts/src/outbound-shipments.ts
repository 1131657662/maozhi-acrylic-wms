import { z } from 'zod';
import { confirmOutboundSchema, OUTBOUND_MAX_LINES, OUTBOUND_ACTUAL_PRECISION_GRAMS } from './outbound-actual.ts';
import { businessDateFields } from './business-date.ts';
import { plateSchema } from './vehicles.ts';
import { outboundBillTypeSchema } from './document-types.ts';
import { shipmentLineIdSchema } from './corrections.ts';
import { lineMeasureModeSchema } from './line-measure.ts';
import { containerNoInputSchema } from './outbound-trips.ts';

export const shipmentInputSchema = confirmOutboundSchema.extend({
  vehicleNo: plateSchema.optional(),
  /** P5-1：本次所确认的趟次；省略时解析当前活动趟或自动建立。 */
  tripId: z.uuid().optional(),
  /** P21：本趟实际柜号；未传保持当前趟值，null/空清空，非空覆盖。 */
  containerNo: containerNoInputSchema,
  /** 064：本趟有实际柜号时，确认出库前必须显式选择实际柜型（不默认大柜）。 */
  containerType: z.enum(['large', 'small']).nullable().optional(),
  ...businessDateFields,
});
export const completeShipmentSchema = confirmOutboundSchema.omit({ lines: true });
export const shortCloseSchema = completeShipmentSchema.extend({ reason: z.string().trim().min(1).max(500) });
const quantity = {
  plannedPackages: z.number().int().positive().max(1_000_000),
  plannedWeightGrams: z.number().int().positive().max(1_000_000_000).multipleOf(OUTBOUND_ACTUAL_PRECISION_GRAMS),
};
const extras = {
  contractNo: z.string().trim().max(80).nullable().optional(),
  memo: z.string().trim().max(500).nullable().optional(),
};
export const shipmentPlanLineSchema = z.strictObject({ id: z.string().min(1).max(80), ...quantity, ...extras });
export const shipmentPlanSchema = completeShipmentSchema.extend({
  plan: z.strictObject({
    vehicleNo: plateSchema.optional(),
    memo: extras.memo,
    containerNo: z.string().trim().max(64).nullable().optional(),
    billType: outboundBillTypeSchema.optional(),
    lines: z.array(shipmentPlanLineSchema).max(OUTBOUND_MAX_LINES).optional(),
  }),
});
export const shipmentSchema = z.object({
  id: z.string(),
  seq: z.number().int().positive(),
  /** P5-1：每条发货记录对应一趟；旧库/历史可为空。 */
  tripId: z.uuid().nullable().default(null),
  tripNo: z.number().int().positive().nullable().default(null),
  tripStatus: z.enum(['loading', 'weight_pending', 'confirmed', 'cancelled']).nullable().default(null),
  vehicleNo: z.string(),
  /** P21：该趟实际柜号（来自 outbound_trips join；历史/旧库 null）。 */
  containerNo: z.string().nullable().default(null),
  containerType: z.enum(['large', 'small']).nullable().default(null),
  shippedAt: z.string(),
  /** 原始业务日期（永不因趟级/整单日期更正回写）。 */
  businessDate: z.string(),
  /** R1 F10：有效业务日期=该趟最新趟级更正 > 仅当时已确认趟的历史整单兼容 > 发货/趟原始业务日；无更正=原值。 */
  effectiveBusinessDate: z.string(),
  operator: z.string(),
  packages: z.number().int(),
  weightGrams: z.number().int(),
  effectivePackages: z.number().int(),
  effectiveWeightGrams: z.number().int(),
  lines: z.array(
    z.object({
      lineId: z.string(),
      shipmentLineId: shipmentLineIdSchema,
      productCode: z.string(),
      productName: z.string(),
      /** P5-0：本趟该行是否实际发货；not_shipped 行 packages/weightGrams 必为 0。 */
      lineDisposition: z.enum(['shipped', 'not_shipped']).default('shipped'),
      notShippedReason: z.string().nullable().default(null),
      measureMode: lineMeasureModeSchema.default('package_tonne'),
      packages: z.number().int(),
      weightGrams: z.number().int(),
      effectivePackages: z.number().int(),
      effectiveWeightGrams: z.number().int(),
      /** 件重行的有效件数（1 件 = 1 包）；聚合行为 0，便于按层读取发货记录。 */
      effectivePieces: z.number().int().nonnegative().default(0),
      correctionPackages: z.number().int(),
      correctionWeightGrams: z.number().int(),
      overageReason: z.string().nullable(),
      // P3-3b2a：桶明细由同事务桶流水派生，聚合行为空数组。
      buckets: z
        .array(
          z.strictObject({
            batchId: z.string().nullable(),
            batchNo: z.string().nullable(),
            grade: z.string().nullable(),
            pieceWeightGrams: z.number().int().positive(),
            pieces: z.number().int().nonnegative(),
            weightGrams: z.number().int().nonnegative(),
            effectivePieces: z.number().int().nonnegative(),
            effectiveWeightGrams: z.number().int().nonnegative(),
          }),
        )
        .default([]),
    }),
  ),
});
export const shipmentQuantitySchema = z.object({
  lineId: z.string(),
  productCode: z.string(),
  productName: z.string(),
  contractNo: z.string().nullable(),
  memo: z.string().nullable(),
  plannedPackages: z.number().int(),
  plannedWeightGrams: z.number().int(),
  effectivePackages: z.number().int(),
  effectiveWeightGrams: z.number().int(),
  remainingPackages: z.number().int().nonnegative(),
  remainingWeightGrams: z.number().int().nonnegative(),
  prefillPackages: z.number().int().nonnegative().nullable(),
  prefillWeightGrams: z.number().int().nonnegative().nullable(),
});
export const shipmentListSchema = z.object({
  items: z.array(shipmentSchema),
  revision: z.number().int(),
  digest: z.string(),
  /** P21：当前库是否已应用 061（趟次柜号可写）；旧库/旧响应为 false（确认弹窗首趟不预填计划柜号）。 */
  containerReady: z.boolean().default(false),
  status: z.string(),
  vehicleNo: z.string(),
  nextSeq: z.number().int().positive(),
  plannedPackages: z.number().int(),
  plannedWeightGrams: z.number().int(),
  effectivePackages: z.number().int(),
  effectiveWeightGrams: z.number().int(),
  lines: z.array(shipmentQuantitySchema),
  remainingPackages: z.number().int(),
  remainingWeightGrams: z.number().int(),
  completedAt: z.string().nullable(),
  shortClosure: z
    .object({
      at: z.string(),
      reason: z.string(),
      /** 当前有效短关量（按短关关闭行有效值汇总；更正后可变化）。 */
      packages: z.number().int(),
      weightGrams: z.number().int(),
      /** R1-F05：原始短关记录（首次短关写入的单头原值，不随更正覆盖）。 */
      originalPackages: z.number().int().nonnegative(),
      originalWeightGrams: z.number().int().nonnegative(),
    })
    .nullable(),
});
/** 确认请求输入类型（允许空白/null 由服务端归一；解析后的输出由内部 z.infer 使用）。 */
export type ShipmentInput = z.input<typeof shipmentInputSchema>;
export type ShipmentPlan = z.infer<typeof shipmentPlanSchema>;
export type ShipmentList = z.infer<typeof shipmentListSchema>;
export type ShipmentQuantity = z.infer<typeof shipmentQuantitySchema>;
