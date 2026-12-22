import { z } from 'zod';
import { plateSchema } from './vehicles.ts';
import { businessDateSchema } from './business-date.ts';
import { DOCUMENT_EXTRA_LIMITS } from './document-types.ts';
import {
  OUTBOUND_ACTUAL_MAX_GRAMS,
  OUTBOUND_ACTUAL_MAX_PACKAGES,
  OUTBOUND_ACTUAL_PRECISION_GRAMS,
  OUTBOUND_MAX_LINES,
  lineDispositionSchema,
} from './outbound-actual.ts';

export const tripStatusSchema = z.enum(['loading', 'weight_pending', 'confirmed', 'cancelled']);
export type TripStatus = z.infer<typeof tripStatusSchema>;
export const tripStatusLabels: Record<TripStatus, string> = {
  loading: '装车中',
  weight_pending: '待补重量',
  confirmed: '已确认',
  cancelled: '已取消',
};

/** P21 柜号输入（选填、trim、≤64；空串由服务端归一为 null）。 */
export const containerNoInputSchema = z
  .string()
  .trim()
  .max(DOCUMENT_EXTRA_LIMITS.containerNo)
  .nullable()
  .optional();
/** 柜号归一：去首尾空格；空/纯空白/null → null（不存储空字符串）。 */
export function normalizeContainerNo(value: string | null | undefined): string | null {
  if (value == null) return null;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

const tripQuantity = {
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
};

/** 当前趟逐行草稿：四态；待补重量允许单边空白，确认时仍由 P5-0 四态校验。 */
export const tripLineInputSchema = z.strictObject({
  lineId: z.string().min(1).max(80),
  disposition: lineDispositionSchema,
  ...tripQuantity,
});
export type TripLineInput = z.input<typeof tripLineInputSchema>;

export const tripStartInputSchema = z.strictObject({
  revision: z.number().int().nonnegative(),
  digest: z.string().regex(/^[a-f0-9]{64}$/),
  vehicleNo: plateSchema.optional(),
  /** P21：显式 null/空表示不带入计划柜号；未传时首趟仅在 061 可用时取计划柜号。 */
  containerNo: containerNoInputSchema,
});
export type TripStartInput = z.infer<typeof tripStartInputSchema>;

export const tripSaveInputSchema = z
  .strictObject({
    revision: z.number().int().nonnegative(),
    digest: z.string().regex(/^[a-f0-9]{64}$/),
    /** weight_pending = 整趟保存待补重量；loading = 继续编辑；提交 status 时必须同时提交 lines。 */
    status: z.enum(['loading', 'weight_pending']).optional(),
    /** P21：可缺省（仅改柜号）；出现时仍至少 1 行。 */
    lines: z.array(tripLineInputSchema).min(1).max(OUTBOUND_MAX_LINES).optional(),
    /** P21：未传保持；null/空清空；非空 trim 后保存。 */
    containerNo: containerNoInputSchema,
  })
  .refine((value) => value.lines !== undefined || value.containerNo !== undefined, {
    message: '至少提交 lines 或 containerNo 之一',
    path: ['lines'],
  })
  .refine((value) => value.status === undefined || value.lines !== undefined, {
    message: '提交 status 时必须同时提交 lines',
    path: ['status'],
  });
export type TripSaveInput = z.infer<typeof tripSaveInputSchema>;

export const tripCancelInputSchema = z.strictObject({
  revision: z.number().int().nonnegative(),
  digest: z.string().regex(/^[a-f0-9]{64}$/),
  reason: z.string().trim().min(1).max(500),
});
export const tripVehicleInputSchema = z.strictObject({
  revision: z.number().int().nonnegative(),
  digest: z.string().regex(/^[a-f0-9]{64}$/),
  vehicleNo: plateSchema,
  reason: z.string().trim().max(500).nullable().optional(),
  /** P21：换车后的新趟柜号；未传/空 → null，不继承旧趟/计划。 */
  containerNo: containerNoInputSchema,
});
export const tripParamsSchema = z.object({
  id: z.string().min(1).max(80),
  tripId: z.uuid(),
});

export const tripSchema = z.object({
  id: z.uuid(),
  orderId: z.string(),
  tripNo: z.number().int().positive(),
  status: tripStatusSchema,
  vehicleNo: z.string(),
  containerNo: z.string().nullable().default(null),
  vehicleId: z.uuid().nullable(),
  /** R1 F10：原始业务日期（永不因更正回写）。 */
  businessDate: z.string().nullable(),
  /** R1 F10：有效业务日期（最新趟级更正 > 仅当时已确认趟的历史整单兼容 > 原业务日；无更正=原值；未 054 旧库=原值）。 */
  effectiveBusinessDate: z.string().nullable().default(null),
  openedBy: z.string(),
  openedAt: z.string(),
  closedBy: z.string().nullable(),
  closedAt: z.string().nullable(),
  cancelReason: z.string().nullable(),
  shipmentId: z.uuid().nullable(),
  packages: z.number().int().nonnegative(),
  weightGrams: z.number().int().nonnegative(),
  pendingItemCount: z.number().int().nonnegative().default(0),
  /** P24：待核对（目录纠错/改单等）单列，不计入有效装车 packages/weightGrams/pendingItemCount。 */
  pendingReviewPackages: z.number().int().nonnegative().default(0),
  pendingReviewWeightGrams: z.number().int().nonnegative().default(0),
  pendingReviewItemCount: z.number().int().nonnegative().default(0),
});
export type Trip = z.infer<typeof tripSchema>;

export const tripListSchema = z.object({
  items: z.array(tripSchema),
  current: tripSchema.nullable(),
  nextTripNo: z.number().int().positive(),
  revision: z.number().int(),
  digest: z.string(),
  /** P21：当前库是否已应用 061（trip container_no 可写）；旧库/旧响应为 false，Web 据此避免旧库预填计划柜号。 */
  containerReady: z.boolean().default(false),
});
export type TripList = z.infer<typeof tripListSchema>;

export const tripLineSchema = z.object({
  lineId: z.string(),
  lineNo: z.number().int().positive(),
  disposition: lineDispositionSchema,
  actualPackages: z.number().int().nullable(),
  actualWeightGrams: z.number().int().nullable(),
  notShippedReason: z.string().nullable(),
  version: z.number().int().nonnegative(),
  updatedBy: z.string(),
  updatedAt: z.string(),
});
export const tripPendingReviewItemSchema = z.object({
  kind: z.enum(['job_item', 'pending_item']),
  id: z.string(),
  barcode: z.string().nullable(),
  lineId: z.string().nullable(),
  lineNo: z.number().int().positive().nullable(),
  packages: z.number().int().nonnegative(),
  weightGrams: z.number().int().nonnegative(),
  reasons: z.array(z.string()),
  note: z.string().nullable(),
});
export type TripPendingReviewItem = z.infer<typeof tripPendingReviewItemSchema>;
export const tripDetailSchema = tripSchema.extend({
  lines: z.array(tripLineSchema),
  /** P24：待核对装车项/待归行单列并保留原因；不计入有效装车统计。 */
  pendingReviewItems: z.array(tripPendingReviewItemSchema).default([]),
});
export type TripDetail = z.infer<typeof tripDetailSchema>;

export const tripVehicleChangeSchema = z.object({
  id: z.uuid(),
  orderId: z.string(),
  oldTripId: z.uuid(),
  oldTripNo: z.number().int().positive(),
  oldVehicleNo: z.string(),
  newVehicleNo: z.string(),
  reason: z.string().nullable(),
  changedBy: z.string(),
  changedAt: z.string(),
});
export type TripVehicleChange = z.infer<typeof tripVehicleChangeSchema>;
export const tripVehicleChangeListSchema = z.object({ items: z.array(tripVehicleChangeSchema) });
export const TRIP_DATE_CORRECTION_REASON_MIN = 2;
export const TRIP_DATE_CORRECTION_REASON_MAX = 500;
export const tripDateCorrectionText = {
  notMigrated: '当前数据库未应用 054，趟级业务日期更正暂不可用；请先完成迁移',
  notCorrectable: '仅已确认趟次可更正业务日期',
  dateUnchanged: '新业务日期与当前有效业务日期相同，未新增更正记录',
  documentLevelRequired: '该出库单有多个趟次，请按趟更正业务日期',
  missingDate: '该趟缺少有效业务日期，不能更正',
  orderClosed: '出库单已撤销或作废，不能更正趟次业务日期',
} as const;
export const tripDateCorrectionInputSchema = z.strictObject({
  businessDate: businessDateSchema,
  reason: z.string().trim().min(TRIP_DATE_CORRECTION_REASON_MIN).max(TRIP_DATE_CORRECTION_REASON_MAX),
  backdateConfirmed: z.boolean().optional(),
});
export type TripDateCorrectionInput = z.infer<typeof tripDateCorrectionInputSchema>;
export const tripDateCorrectionSchema = z.strictObject({
  id: z.uuid(),
  orderId: z.string(),
  tripId: z.uuid(),
  tripNo: z.number().int().positive(),
  seq: z.number().int().positive(),
  beforeDate: businessDateSchema,
  afterDate: businessDateSchema,
  reason: z.string(),
  actor: z.string(),
  createdAt: z.string(),
});
export type TripDateCorrection = z.infer<typeof tripDateCorrectionSchema>;
export const tripDateCorrectionHistorySchema = z.strictObject({
  tripId: z.uuid(),
  tripNo: z.number().int().positive(),
  businessDate: businessDateSchema.nullable(),
  effectiveBusinessDate: businessDateSchema.nullable(),
  revision: z.number().int().nonnegative(),
  allowed: z.boolean(),
  blockedReason: z.string().nullable(),
  records: z.array(tripDateCorrectionSchema),
});
export type TripDateCorrectionHistory = z.infer<typeof tripDateCorrectionHistorySchema>;

export const TRIP_SUMMARY_MAX_IDS = 100;
const tripSummaryTripSchema = z.object({
  id: z.uuid(),
  tripNo: z.number().int().positive(),
  status: tripStatusSchema,
});
export const tripSummarySchema = z.object({
  orderId: z.string(),
  found: z.boolean(),
  tripStatus: tripStatusSchema.nullable(),
  tripNo: z.number().int().positive().nullable(),
  currentTrip: tripSummaryTripSchema.nullable(),
  lastTrip: tripSummaryTripSchema.nullable(),
  nextTripNo: z.number().int().positive(),
  tripCount: z.number().int().nonnegative(),
});
export type TripSummary = z.infer<typeof tripSummarySchema>;
export const tripSummaryListSchema = z.object({ items: z.array(tripSummarySchema) });
export const tripSummaryQuerySchema = z.strictObject({ ids: z.string().trim().min(1).max(8000) });

/** P21：出库列表行 `trips[]` 的逐趟对象（含取消/当前趟；按 tripNo 升序返回）。 */
export const outboundTripBriefSchema = z.strictObject({
  tripNo: z.number().int().positive(),
  status: tripStatusSchema,
  vehicleNo: z.string(),
  containerNo: z.string().nullable(),
});
export type OutboundTripBrief = z.infer<typeof outboundTripBriefSchema>;

export interface OutboundTripSummary {
  hasEffectiveTrips: boolean;
  vehicleSummary: string | null;
  containerSummary: string | null;
}

/**
 * P21 D1 摘要（API 行、Web 列/Popover/预览/详情共用的唯一算法）：
 * 有效趟次 = 非取消（loading/weight_pending/confirmed）；按 tripNo 升序、仅统计去重后的非空不同值；
 * 无有效趟 → 两个摘要均 null（调用方回退表头值）；有有效趟但无某字段值 → `—`。
 */
export function summarizeOutboundTrips(trips: readonly OutboundTripBrief[]): OutboundTripSummary {
  const effective = [...trips].filter((trip) => trip.status !== 'cancelled').sort((a, b) => a.tripNo - b.tripNo);
  if (!effective.length) return { hasEffectiveTrips: false, vehicleSummary: null, containerSummary: null };
  const distinct = (values: Array<string | null | undefined>): string[] => {
    const result: string[] = [];
    for (const value of values) {
      const text = value == null ? '' : String(value);
      if (!text.trim() || result.includes(text)) continue;
      result.push(text);
    }
    return result;
  };
  const summary = (values: string[], unit: '辆' | '个'): string =>
    values.length === 0 ? '—' : values.length === 1 ? values[0]! : `${values[0]} 等${values.length}${unit}`;
  return {
    hasEffectiveTrips: true,
    vehicleSummary: summary(distinct(effective.map((trip) => trip.vehicleNo)), '辆'),
    containerSummary: summary(distinct(effective.map((trip) => trip.containerNo)), '个'),
  };
}

/**
 * P21 出库车号/柜号完整对应文本（导出/单元格共用）：
 * 无有效趟 → 表头回退值（空 `—`）；1 个有效趟 → 该趟值（无前缀）；>1 → 按 tripNo 逐趟 `第N趟 值` 以 `；` 连接，
 * 即使同值/全空也逐趟列出；取消趟不进入该文本；空值统一 `—`。
 */
export function outboundTripFieldText(
  trips: readonly OutboundTripBrief[] | null | undefined,
  fallback: string | null | undefined,
  field: 'vehicleNo' | 'containerNo',
): string {
  const value = (raw: string | null | undefined): string => {
    if (raw == null) return '—';
    const text = String(raw);
    return text.trim() ? text : '—';
  };
  const effective = [...(trips ?? [])]
    .filter((trip) => trip.status !== 'cancelled')
    .sort((a, b) => a.tripNo - b.tripNo);
  if (!effective.length) return value(fallback);
  if (effective.length === 1) return value(effective[0]![field]);
  return effective.map((trip) => `第${trip.tripNo}趟 ${value(trip[field])}`).join('；');
}
