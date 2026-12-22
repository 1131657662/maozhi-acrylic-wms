import { z } from 'zod';
import { stockAsOfPendingInboundSchema } from './stock-as-of.ts';
import { tripStatusSchema } from './outbound-trips.ts';

/** 会计期间 key = YYYY-MM；只接受 2000-01…2100-12，避免手滑写成 2026-13 或 202-10。 */
export const ACCOUNTING_PERIOD_MIN_YEAR = 2000;
export const ACCOUNTING_PERIOD_MAX_YEAR = 2100;
/** 关账被 pending 拦住时，每类待确认单据最多返回的单号数量（总数仍完整返回）。 */
export const ACCOUNTING_PERIOD_PENDING_LIMIT = 50;
/** 期间列表默认/最多返回的月份数。 */
export const ACCOUNTING_PERIOD_LIST_LIMIT = 120;
export const ACCOUNTING_PERIOD_DEFAULT_LIST_MONTHS = 24;
export const ACCOUNTING_PERIOD_REOPEN_REASON_MIN = 2;
export const ACCOUNTING_PERIOD_REOPEN_REASON_MAX = 500;

export const accountingPeriodText = {
  invalid: '会计期间必须为 YYYY-MM（2000-01 至 2100-12）',
  future: '只能对本月或更早的月份关账，请重新选择月份。',
  pending: '该月仍有本月已发生待入账作业，不能关账；余量待提只提示、不影响关账',
  alreadyClosed: '该期间已关账，未重复生成关账记录',
  notClosed: '该期间处于开启状态，没有可重开的关账记录',
  reason: '重开必须填写原因',
  confirm: '重开必须二次确认',
  statusOpen: '开启',
  statusClosed: '已关账',
  missingOwner: '历史未记录',
} as const;

export const accountingPeriodStatusLabels = {
  open: accountingPeriodText.statusOpen,
  closed: accountingPeriodText.statusClosed,
} as const;

const periodFormat = /^\d{4}-(0[1-9]|1[0-2])$/;
export const accountingPeriodSchema = z
  .string()
  .regex(periodFormat, accountingPeriodText.invalid)
  .refine(
    (value) => {
      const year = Number(value.slice(0, 4));
      return year >= ACCOUNTING_PERIOD_MIN_YEAR && year <= ACCOUNTING_PERIOD_MAX_YEAR;
    },
    { message: accountingPeriodText.invalid },
  );
export const accountingPeriodStatusSchema = z.enum(['open', 'closed']);

const count = z.number().int().nonnegative();
const pendingList = <T extends z.ZodType>(item: T) =>
  z.strictObject({ items: z.array(item), total: count, truncated: z.boolean() });

export const accountingPeriodUnpostedInboundSchema = stockAsOfPendingInboundSchema;
export const accountingPeriodUnpostedTripSchema = z.strictObject({
  documentNo: z.string(),
  tripNo: z.number().int().positive(),
  status: tripStatusSchema,
  /** 趟次原始业务日期；开趟草稿可为空。 */
  businessDate: z.iso.date().nullable(),
  effectiveBusinessDate: z.iso.date(),
  warehouseName: z.string(),
  ownerName: z.string(),
  packages: count,
  weightGrams: count,
});
export const accountingPeriodUnpostedPendingItemSchema = z.strictObject({
  documentNo: z.string(),
  tripNo: z.number().int().positive().nullable(),
  businessDate: z.iso.date().nullable(),
  effectiveBusinessDate: z.iso.date(),
  warehouseName: z.string(),
  ownerName: z.string(),
  productName: z.string(),
  packages: count,
  weightGrams: count,
});
export const accountingPeriodUnpostedSessionSchema = z.strictObject({
  documentNo: z.string(),
  tripNo: z.number().int().positive().nullable(),
  attemptNo: z.number().int().positive(),
  effectiveBusinessDate: z.iso.date(),
  warehouseName: z.string(),
  ownerName: z.string(),
});
export const accountingPeriodCarryoverOrderSchema = z.strictObject({
  documentNo: z.string(),
  status: z.string(),
  businessDate: z.iso.date().nullable(),
  effectiveBusinessDate: z.iso.date(),
  warehouseName: z.string(),
  ownerName: z.string(),
  packages: count,
  weightGrams: count,
});

/** 关账拦截与期间详情共用：`unposted` 阻断，`carryover` 只提示。 */
export const accountingPeriodUnpostedSchema = z.strictObject({
  inbound: pendingList(accountingPeriodUnpostedInboundSchema),
  outboundTrips: pendingList(accountingPeriodUnpostedTripSchema),
  pendingItems: pendingList(accountingPeriodUnpostedPendingItemSchema),
  openSessions: pendingList(accountingPeriodUnpostedSessionSchema),
  total: count,
});
export const accountingPeriodCarryoverSchema = z.strictObject({
  count,
  packages: z.number().int(),
  weightGrams: z.number().int(),
  items: z.array(accountingPeriodCarryoverOrderSchema),
  truncated: z.boolean(),
});
export const accountingPeriodPendingSchema = z.strictObject({
  unposted: accountingPeriodUnpostedSchema,
  carryover: accountingPeriodCarryoverSchema,
});
export const accountingPeriodPendingCountSchema = z.strictObject({
  unposted: count,
  carryover: count,
});

export const accountingPeriodSnapshotWarehouseSchema = z.strictObject({
  warehouseCode: z.string(),
  warehouseName: z.string(),
  packages: z.number().int(),
  weightGrams: z.number().int(),
  lineCount: count,
});
/** 快照摘要：关账时按仓/货主/商品冻结的包吨，仅返回合计与按仓汇总，不回传逐行明细。 */
export const accountingPeriodSnapshotSummarySchema = z.strictObject({
  version: z.number().int().positive(),
  snapshotAt: z.string(),
  closedAt: z.string(),
  closedBy: z.string(),
  lineCount: count,
  totalPackages: z.number().int(),
  totalWeightGrams: z.number().int(),
  warehouses: z.array(accountingPeriodSnapshotWarehouseSchema),
});

export const accountingPeriodViewSchema = z.strictObject({
  period: accountingPeriodSchema,
  status: accountingPeriodStatusSchema,
  isCurrent: z.boolean(),
  closedAt: z.string().nullable(),
  closedBy: z.string().nullable(),
  /** 关账快照版本 = 成功关账次数；重开不回退，再关账 +1。 */
  version: count,
  /** 本月已发生待入账（阻断关账）数量。 */
  unpostedCount: count,
  /** 余量待提单数（只提示，不阻断关账）。 */
  carryoverCount: count,
});
export const accountingPeriodDetailSchema = accountingPeriodViewSchema.extend({
  reopenedAt: z.string().nullable(),
  reopenedBy: z.string().nullable(),
  reopenReason: z.string().nullable(),
  pendingDocuments: accountingPeriodPendingSchema,
  snapshots: z.array(accountingPeriodSnapshotSummarySchema),
});
export const accountingPeriodListSchema = z.strictObject({
  current: accountingPeriodViewSchema,
  items: z.array(accountingPeriodViewSchema),
});
export const accountingPeriodListQuerySchema = z.object({
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(ACCOUNTING_PERIOD_LIST_LIMIT)
    .default(ACCOUNTING_PERIOD_DEFAULT_LIST_MONTHS),
});
export const accountingPeriodReopenInputSchema = z.strictObject({
  reason: z.string().trim().min(ACCOUNTING_PERIOD_REOPEN_REASON_MIN).max(ACCOUNTING_PERIOD_REOPEN_REASON_MAX),
  /** 二次确认：必须显式传 true，缺省/false 一律 422。 */
  confirm: z.literal(true),
});

export type AccountingPeriodStatus = z.infer<typeof accountingPeriodStatusSchema>;
export type AccountingPeriodPendingCount = z.infer<typeof accountingPeriodPendingCountSchema>;
export type AccountingPeriodPending = z.infer<typeof accountingPeriodPendingSchema>;
export type AccountingPeriodUnposted = z.infer<typeof accountingPeriodUnpostedSchema>;
export type AccountingPeriodCarryover = z.infer<typeof accountingPeriodCarryoverSchema>;
export type AccountingPeriodUnpostedTrip = z.infer<typeof accountingPeriodUnpostedTripSchema>;
export type AccountingPeriodUnpostedPendingItem = z.infer<typeof accountingPeriodUnpostedPendingItemSchema>;
export type AccountingPeriodUnpostedSession = z.infer<typeof accountingPeriodUnpostedSessionSchema>;
export type AccountingPeriodCarryoverOrder = z.infer<typeof accountingPeriodCarryoverOrderSchema>;
export type AccountingPeriodSnapshotSummary = z.infer<typeof accountingPeriodSnapshotSummarySchema>;
export type AccountingPeriodView = z.infer<typeof accountingPeriodViewSchema>;
export type AccountingPeriodDetail = z.infer<typeof accountingPeriodDetailSchema>;
export type AccountingPeriodList = z.infer<typeof accountingPeriodListSchema>;
export type AccountingPeriodListQuery = z.infer<typeof accountingPeriodListQuerySchema>;
export type AccountingPeriodReopenInput = z.infer<typeof accountingPeriodReopenInputSchema>;

/** 上海自然日的会计期间（YYYY-MM）。 */
export function periodOf(day: string): string {
  return day.slice(0, 7);
}
export function shiftPeriod(period: string, offset: number): string {
  const date = new Date(Date.parse(`${period}-01T00:00:00Z`));
  date.setUTCMonth(date.getUTCMonth() + offset);
  return date.toISOString().slice(0, 7);
}
export function periodFirstDay(period: string): string {
  return `${period}-01`;
}
export function periodLastDay(period: string): string {
  const [year, month] = period.split('-').map(Number);
  return new Date(Date.UTC(year!, month!, 0)).toISOString().slice(0, 10);
}
