import { z } from 'zod';
import { plateSchema } from './vehicles.ts';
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
});
export type TripStartInput = z.infer<typeof tripStartInputSchema>;

export const tripSaveInputSchema = z.strictObject({
  revision: z.number().int().nonnegative(),
  digest: z.string().regex(/^[a-f0-9]{64}$/),
  /** weight_pending = 整趟保存待补重量；loading = 继续编辑。 */
  status: z.enum(['loading', 'weight_pending']).optional(),
  lines: z.array(tripLineInputSchema).min(1).max(OUTBOUND_MAX_LINES),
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
  vehicleId: z.uuid().nullable(),
  businessDate: z.string().nullable(),
  openedBy: z.string(),
  openedAt: z.string(),
  closedBy: z.string().nullable(),
  closedAt: z.string().nullable(),
  cancelReason: z.string().nullable(),
  shipmentId: z.uuid().nullable(),
  packages: z.number().int().nonnegative(),
  weightGrams: z.number().int().nonnegative(),
  pendingItemCount: z.number().int().nonnegative().default(0),
});
export type Trip = z.infer<typeof tripSchema>;

export const tripListSchema = z.object({
  items: z.array(tripSchema),
  current: tripSchema.nullable(),
  nextTripNo: z.number().int().positive(),
  revision: z.number().int(),
  digest: z.string(),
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
export const tripDetailSchema = tripSchema.extend({ lines: z.array(tripLineSchema) });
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
