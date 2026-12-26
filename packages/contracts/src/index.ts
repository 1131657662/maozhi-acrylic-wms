import { z } from 'zod';
import { scanContextInputSchema } from './scan-context.ts';
import { plannedWeightGramsSchema } from './outbound-plan.ts';
import { correctionSummarySchema } from './corrections.ts';
import { scanSourceSchema, scanAttributionSchema, scanBarcodeSchema } from './scan-workbench.ts';
import { customFieldsValueSchema } from './custom-fields.ts';
import { accountRoleSchema } from './identity.ts';
import { lineMeasureResponseShape } from './line-measure.ts';
import { ownerCodesSchema } from './owner-filter.ts';
import {
  miniappMatchedFieldSchema,
  miniappOwnerFieldsByObjectSchema,
  miniappRawFieldValuesSchema,
  miniappSearchNoticeSchema,
} from './miniapp-custom-fields.ts';
export * from './scan-workbench.ts';
export * from './request-limits.ts';
export * from './bucket-groups.ts';
export * from './api-errors.ts';
export * from './outbound-shipments.ts';
export * from './business-date.ts';
export * from './date-corrections.ts';
export * from './document-types.ts';
export * from './corrections.ts';
export * from './catalog.ts';
export * from './catalog-query.ts';
export * from './catalog-owner.ts';
export * from './owner-capability.ts';
export * from './scan-context.ts';
export * from './scan-review.ts';
export * from './handoff.ts';
export * from './inventory-posting.ts';
export * from './document-numbering.ts';
export * from './stock-journal.ts';
export * from './stock-movements.ts';
export * from './stock-as-of.ts';
export * from './stock-overview.ts';
export * from './stock-buckets.ts';
export * from './stock-details.ts';
export * from './stock-bucket-switch.ts';
export * from './stock-rough-location.ts';
export * from './inventory-layer.ts';
export * from './accounting-periods.ts';
export * from './owner-statements.ts';
export * from './stock-source.ts';
export * from './master-data.ts';
export * from './master-import.ts';
export * from './master-options.ts';
export * from './master-insights.ts';
export * from './batches.ts';
export * from './custom-fields.ts';
export * from './custom-field-index.ts';
export * from './product-code.ts';
export * from './party-contacts.ts';
export * from './vehicles.ts';
export * from './snapshots.ts';
export * from './owner-filter.ts';
export * from './inbound.ts';
export * from './outbound-plan.ts';
export * from './outbound-actual.ts';
export * from './outbound-trips.ts';
export * from './outbound-settle.ts';
export * from './outbound-plan-changes.ts';
export * from './outbound-pending-items.ts';
export * from './outbound-buckets.ts';
export * from './line-measure.ts';
export * from './work-list.ts';
export * from './billing.ts';
export * from './billing-models.ts';
export * from './miniapp.ts';
export * from './miniapp-custom-fields.ts';

export const idSchema = z
  .string()
  .min(1)
  .max(64)
  .regex(/^[a-zA-Z0-9_-]+$/);
export const gramsSchema = z.number().int().positive().max(1_000_000_000).multipleOf(100);
export const statusSchema = z.string().max(32);
export const channelSchema = z.enum(['web', 'pda', 'miniapp']);
export const loginSchema = z.strictObject({
  username: z.string().min(1).max(64),
  password: z.string().min(1).max(128),
  channel: channelSchema,
});
/**
 * P13-WX R5 §11.3：发货列表任务状态（服务端只读派生，不落库）。
 * pending=待开始，working=记录中，confirmed=已确认，other=已短关/已作废/已撤销/历史只读等保留类。
 */
export const outboundTaskStateSchema = z.enum(['pending', 'working', 'confirmed', 'other']);
/** P13-WX R5 §11.3：taskState 查询只允许四类；other 仅由业务状态/全部展示，不新增第五 tab。 */
export const outboundTaskStateFilterSchema = z.enum(['all', 'pending', 'working', 'confirmed']);
/** P13-WX R5 §11.3：完整服务端 facet 统计；all = pending + working + confirmed + other。 */
export const outboundListCountsSchema = z.object({
  all: z.number().int().nonnegative(),
  pending: z.number().int().nonnegative(),
  working: z.number().int().nonnegative(),
  confirmed: z.number().int().nonnegative(),
  other: z.number().int().nonnegative(),
});
export const listQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(10000).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(10),
  status: statusSchema.optional(),
  keyword: z.string().max(50).default(''),
  /** P13-WX R5 §11.3：小程序单框综合搜索（单号/车号/收货方名称或编码/货主名称包含 OR，与 keyword/其他筛选 AND）。 */
  search: z.string().trim().max(80).default(''),
  /** P13-WX R5 §11.3：all 或省略不加任务状态限制；业务 status 筛选语义保持不变。 */
  taskState: outboundTaskStateFilterSchema.default('all'),
  /** P13-WX R5 §11.3：仅 withFacets=1 时响应加性返回 counts 与每条 taskState/sameVehicleCount。 */
  withFacets: z.enum(['0', '1']).optional(),
  /** P13-WX：与 Web 列表同口径的可选组合筛选（全部可选、AND 组合；旧 keyword/status 保持）。 */
  vehicle: z.string().trim().max(50).default(''),
  customer: z.string().trim().max(50).default(''),
  owner: ownerCodesSchema,
  warehouse: z.string().trim().max(50).default(''),
});
export const lineSchema = z.object({
  id: idSchema,
  productCode: idSchema,
  productName: z.string(),
  productModel: z.string().nullable().optional(),
  packageType: z.string().nullable().optional(),
  contractNo: z.string().nullable().default(null),
  memo: z.string().nullable().default(null),
  // P3-3a：行批次/等级/计量模式（批次 UUID 内部键 + 批号快照）。
  ...lineMeasureResponseShape,
  customFields: customFieldsValueSchema,
  plannedPackages: z.number().int(),
  plannedWeightGrams: plannedWeightGramsSchema,
  scanPackages: z.number().int().nullable().default(null),
  scanWeightGrams: z.number().int().nullable().default(null),
  actualPackages: z.number().int(),
  actualWeightGrams: z.number().int(),
  // P5-1: planned - effective shipped - closed pending; legacy/no closure = 0.
  remainingPackages: z.number().int().nonnegative().default(0),
  remainingWeightGrams: z.number().int().nonnegative().default(0),
  cancelledPackages: z.number().int().nonnegative().default(0),
  cancelledWeightGrams: z.number().int().nonnegative().default(0),
  pendingClosed: z.boolean().default(false),
  /**
   * R1-F05：结束待发/短关的只读证据（原始结束量、当前有效结束量、原因/操作人/时间与修订链）。
   * 旧库/未结束行为 null 或省略；pendingClosed 以关闭行存在为准（有效结束量可为 0/0）。
   */
  closure: z
    .object({
      closureId: z.string(),
      kind: z.enum(['end_pending', 'short_close']),
      original: z.object({ packages: z.number().int().nonnegative(), weightGrams: z.number().int().nonnegative() }),
      effective: z.object({ packages: z.number().int().nonnegative(), weightGrams: z.number().int().nonnegative() }),
      reason: z.string(),
      closedBy: z.string(),
      closedAt: z.string(),
      revisions: z.array(
        z.object({
          seq: z.number().int().positive(),
          packages: z.number().int().nonnegative(),
          weightGrams: z.number().int().nonnegative(),
          beforePackages: z.number().int().nonnegative(),
          beforeWeightGrams: z.number().int().nonnegative(),
          reason: z.string(),
          actor: z.string(),
          createdAt: z.string(),
          correctionId: z.string().nullable(),
        }),
      ),
    })
    .nullable()
    .optional(),
  origin: z.enum(['plan', 'added']).default('plan'),
});
export const factInputSchema = z.strictObject({
  id: z.uuid(),
  barcode: scanBarcodeSchema,
  weightGrams: gramsSchema,
  catalogVersion: z.number().int().positive().max(2_147_483_647),
  weightSource: z.literal('catalog'),
  deviceId: idSchema,
  scannedAt: z.iso.datetime(),
  planVersion: z.literal(1),
});
export const factSchema = factInputSchema.extend({
  source: scanSourceSchema.nullable().optional(),
  attribution: scanAttributionSchema.nullable().optional(),
  planId: idSchema,
  recordedBy: z.string(),
  receivedAt: z.string(),
  productCode: z.string().optional(),
  productName: z.string().optional(),
  /** P24：待核对事实仍保留原记录；pending 时从有效扫码/装车统计排除，详情可见原因。 */
  reviewStatus: z.literal('pending').nullable().optional(),
  reviewReasons: z.array(z.string()).optional(),
  reviewNote: z.string().nullable().optional(),
});
export const scanRequestSchema = z.union([
  factInputSchema.extend({ catalogVersion: z.literal(1) }),
  z.strictObject({
    schemaVersion: z.literal(2),
    fact: factInputSchema,
    /** P24：无可靠原行/未选行时允许省略或 null；服务端保存 fact 并标待核对，不自动挂行。 */
    context: scanContextInputSchema.nullable().optional(),
  }),
]);
// P12-1：离线队列按创建账号归属；同一事实 UUID 不能由其他账号补传。
export const SCAN_FACT_TEXT = {
  ownerMismatch: '该扫码记录属于其他账号，不能由当前账号补传',
} as const;
export const orderSchema = z.object({
  id: idSchema,
  orderNo: z.string(),
  customerName: z.string(),
  customerCode: idSchema,
  ownerCode: idSchema.nullable().optional(),
  ownerName: z.string().nullable().optional(),
  warehouseCode: z.string(),
  warehouseName: z.string().nullable().optional(),
  contactId: z.uuid().nullable().optional(),
  shipToName: z.string().nullable().optional(),
  shipToPhone: z.string().nullable().optional(),
  shipToAddress: z.string().nullable().optional(),
  billType: z.enum(['sales', 'sample', 'return', 'other']).nullable().default(null),
  containerNo: z.string().nullable().default(null),
  vehicleId: z.uuid().nullable().optional(),
  vehicleNo: z.string(),
  memo: z.string().max(500).nullable().default(null),
  customFields: customFieldsValueSchema,
  status: statusSchema,
  scanClosedAt: z.string().nullable().default(null),
  revision: z.number().int(),
  planVersion: z.literal(1),
  createdAt: z.string(),
  businessDate: z.string().nullable().default(null),
  effectiveBusinessDate: z.string().nullable().default(null),
  plannedPackages: z.number().int(),
  plannedWeightGrams: z.number().int(),
  scanPackages: z.number().int().nullable().default(null),
  scanWeightGrams: z.number().int().nullable().default(null),
  actualPackages: z.number().int(),
  actualWeightGrams: z.number().int(),
  remainingPackages: z.number().int().nonnegative().default(0),
  remainingWeightGrams: z.number().int().nonnegative().default(0),
});
export const detailSchema = orderSchema.extend({
  corrections: correctionSummarySchema.nullable().default(null),
  lines: z.array(lineSchema),
  facts: z.array(factSchema),
  digest: z.string(),
});
export const webOutboundDetailSchema = detailSchema.extend({
  historyReadOnly: z.boolean(),
  createdBy: z.string().nullable(),
});
export const planChangeResultSchema = z.object({
  changeId: z.uuid(),
  changeNo: z.number().int().positive(),
  order: detailSchema,
});
export const endPendingResultSchema = z.object({
  closureId: z.uuid(),
  cancelledPackages: z.number().int().nonnegative(),
  cancelledWeightGrams: z.number().int().nonnegative(),
  order: detailSchema,
});
/** P13-WX R5 §11.3：列表条目加性字段仅 withFacets=1 时出现；旧调用不出现这些键。 */
export const outboundListItemSchema = orderSchema.extend({
  taskState: outboundTaskStateSchema.optional(),
  sameVehicleCount: z.number().int().positive().optional(),
});
export const listSchema = z.object({
  items: z.array(outboundListItemSchema),
  total: z.number().int(),
  page: z.number().int(),
  pageSize: z.number().int(),
  /** 仅 withFacets=1 时出现；应用当前全部其他筛选、排除当前 taskState、不含分页统计。 */
  counts: outboundListCountsSchema.optional(),
});
/** v1.5：小程序出库列表命中表头自定义字段（仅 outbound_header；raw fieldKey）。 */
export const miniappOutboundMatchedFieldSchema = miniappMatchedFieldSchema
  .extend({ objectType: z.literal('outbound_header') })
  .strict();
/** v1.5：miniapp 专属列表项；在 legacy 全部字段上新增三字段并 strict；legacy schema 不改。 */
export const miniappOutboundListItemSchema = outboundListItemSchema
  .extend({
    customFields: miniappRawFieldValuesSchema,
    customFieldsByObject: miniappOwnerFieldsByObjectSchema,
    matchedHeaderFields: z.array(miniappOutboundMatchedFieldSchema),
  })
  .strict();
export const miniappOutboundListSchema = z.strictObject({
  items: z.array(miniappOutboundListItemSchema),
  total: z.number().int(),
  page: z.number().int(),
  pageSize: z.number().int(),
  counts: outboundListCountsSchema.optional(),
  searchNotice: miniappSearchNoticeSchema.optional(),
});
export const revisionSchema = z.strictObject({
  revision: z.number().int().nonnegative(),
  digest: z.string().regex(/^[a-f0-9]{64}$/),
});
export const catalogItemSchema = z.object({
  barcode: idSchema,
  productCode: idSchema,
  weightGrams: gramsSchema,
  catalogVersion: z.literal(1),
});
export const catalogSchema = z.array(catalogItemSchema);
export const stockSchema = z.array(
  z.object({
    warehouseCode: z.string(),
    productCode: z.string(),
    packages: z.number().int(),
    weightGrams: z.number().int(),
  }),
);
export const sessionSchema = z.object({
  username: z.string(),
  channel: channelSchema,
  // 基础多用户（041）：登录态始终带角色，端侧与 Web 都按此判断可见性。
  role: accountRoleSchema,
});
export const loginResultSchema = sessionSchema.extend({
  token: z.string().optional(),
  passwordChangeRecommended: z.boolean().optional(),
});
export { auditRowSchema } from './audit.ts';
import { auditRowSchema } from './audit.ts';
export const auditSchema = z.array(auditRowSchema);
export * from './audit.ts';
export * from './audit-registry.ts';
export type Order = z.infer<typeof orderSchema>;
export type Detail = z.infer<typeof detailSchema>;
export type FactInput = z.infer<typeof factInputSchema>;
export type ListQuery = z.infer<typeof listQuerySchema>;
export type OutboundTaskState = z.infer<typeof outboundTaskStateSchema>;
export type OutboundTaskStateFilter = z.infer<typeof outboundTaskStateFilterSchema>;
export type OutboundListCounts = z.infer<typeof outboundListCountsSchema>;
export type Session = z.infer<typeof sessionSchema>;
export type Revision = z.infer<typeof revisionSchema>;

export function tonnes(grams: number): string {
  return (grams / 1_000_000).toFixed(4);
}
export * from './web-list-query.ts';
export * from './web-list.ts';
export * from './stock-aging.ts';
export * from './list-display.ts';
export * from './web-export.ts';
export * from './document-lifecycle.ts';
export * from './stocktake.ts';
export * from './stocktake-discovery.ts';
export * from './stocktake-public.ts';
export * from './stocktake-copy.ts';
export * from './exception-packages.ts';
export * from './cycle-count.ts';
export * from './reports.ts';
export * from './report-reconciliation.ts';
export * from './export-kind.ts';
export * from './list-preferences.ts';
export * from './numbering-policy.ts';
export * from './business-labels.ts';
export * from './catalog-exports.ts';
export * from './catalog-candidates.ts';
export * from './catalog-p24-common.ts';
export * from './catalog-p24.ts';
export * from './workbench.ts';
export * from './workbench-copy.ts';
export * from './analysis.ts';
export * from './maintenance.ts';
export * from './maintenance-health.ts';
export * from './maintenance-baseline.ts';
export * from './maintenance-restore.ts';
export * from './identity.ts';
export * from './messages.ts';
export * from './message-copy.ts';
export * from './print.ts';
