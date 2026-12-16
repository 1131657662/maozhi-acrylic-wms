import { z } from 'zod';
import { inventoryScopeResult } from './inventory-scope.ts';
import { inboundReceiptSchema } from './inbound.ts';
import { auditRowSchema, auditDetailSchema, auditStatisticsSchema } from './audit.ts';
import { stockAgingSchema } from './stock-aging.ts';
import { outboundTripBriefSchema } from './outbound-trips.ts';

const integer = z.number().int().safe();
export const webMatchedLineSchema = z.strictObject({
  lineId: z.string(),
  productCode: z.string(),
  productName: z.string(),
  packages: integer.nonnegative(),
  weightGrams: integer.nonnegative(),
});
export type WebMatchedLine = z.infer<typeof webMatchedLineSchema>;
export const webMatchedTotalsSchema = z.strictObject({
  documentCount: integer.nonnegative(),
  lineCount: integer.nonnegative(),
  packages: integer.nonnegative(),
  weightGrams: integer.nonnegative(),
});
export type WebMatchedTotals = z.infer<typeof webMatchedTotalsSchema>;
export const webInboundRowSchema = inboundReceiptSchema
  // 列表行与 rowTokens 必须按同一份数据算 hash：inboundReceiptSchema 会给 customFields 补默认 `{}`，
  // 而列表 rowTokens 在解析前生成，留着这个默认值会让“导出选中记录”恒判 EXPORT_VIEW_CHANGED（P2-4 回归）。
  // 字段值只在详情/编辑接口返回，列表不返回也不参与选中校验。
  .omit({ lines: true, corrections: true, customFields: true })
  .extend({
    products: z.array(z.string()),
    productModels: z.array(z.string()),
    matchedLineCount: integer.nonnegative().optional(),
    matchedLines: z.array(webMatchedLineSchema).optional(),
  })
  .strict();
export const webOutboundRowSchema = z.strictObject({
  businessDate: z.string().nullable().default(null),
  effectiveBusinessDate: z.string().nullable().default(null),
  id: z.string(),
  orderNo: z.string(),
  billType: z.enum(['sales', 'sample', 'return', 'other']).nullable(),
  /** 计划柜号（表头 outbound_orders.container_no；兼容旧消费者，非趟次汇总）。 */
  containerNo: z.string().nullable(),
  /** P21：该单全部趟次（含取消/当前），按 tripNo 升序逐趟对象配对；旧库未 053 为空数组。 */
  trips: z.array(outboundTripBriefSchema).default([]),
  /** P21：有效趟次（非取消）车号摘要：`首值 等N辆`；无有效趟 null（调用方回退表头车号）；有效趟均无值 `—`。 */
  tripVehicleSummary: z.string().nullable().default(null),
  /** P21：有效趟次（非取消）柜号摘要：`首值 等N个`；无有效趟 null（回退计划柜号）；有效趟均无柜号 `—`。 */
  tripContainerSummary: z.string().nullable().default(null),
  products: z.array(z.string()),
  productModels: z.array(z.string()),
  customerName: z.string(),
  ownerCode: z.string(),
  ownerName: z.string(),
  shipToName: z.string().nullable().optional(),
  shipToPhone: z.string().nullable().optional(),
  shipToAddress: z.string().nullable().optional(),
  warehouseCode: z.string(),
  warehouseName: z.string(),
  vehicleNo: z.string(),
  status: z.string(),
  createdAt: z.string(),
  createdBy: z.string().nullable(),
  historyReadOnly: z.boolean(),
  remainingPackages: integer.nonnegative(),
  remainingWeightGrams: integer.nonnegative(),
  plannedPackages: integer,
  plannedWeightGrams: integer,
  actualPackages: integer,
  actualWeightGrams: integer,
  matchedLineCount: integer.nonnegative().optional(),
  matchedLines: z.array(webMatchedLineSchema).optional(),
});
export const webStockQuantitySchema = z.strictObject({ packages: integer, weightGrams: integer });
/** P3-3b2b-2：件重桶层数量（件 / 折吨）；与聚合层不混列，页面按层标注。 */
export const webStockBucketQuantitySchema = z.strictObject({ pieces: integer, weightGrams: integer });
const stockLayerBalanceSchema = z.strictObject({
  onHand: webStockQuantitySchema,
  pending: webStockQuantitySchema,
  available: webStockQuantitySchema,
});
const bucketLayerBalanceSchema = z.strictObject({
  onHand: webStockBucketQuantitySchema,
  pending: webStockBucketQuantitySchema,
  available: webStockBucketQuantitySchema,
});
export const webStockRowSchema = z.strictObject({
  ...stockAgingSchema.shape,
  id: z.string(),
  source: inventoryScopeResult,
  sourceKind: z.string(),
  warehouseCode: z.string(),
  warehouseName: z.string(),
  ownerCode: z.string(),
  ownerName: z.string(),
  productCode: z.string(),
  productName: z.string(),
  /** P6-1：规格取 master_products.model，历史 source_model 兜底。 */
  productModel: z.string().max(200).nullable(),
  /** P6-1：该仓库×货主×商品最近一条库存流水的记录时间；无流水为 null。 */
  lastMovementAt: z.iso.datetime().nullable(),
  /** 合计（聚合层 + 实桶，1 件 = 1 包、件数×件重折吨）；聚合层视图下等于聚合层值。 */
  packages: integer,
  weightGrams: integer,
  onHand: webStockQuantitySchema,
  /** 件重桶层实桶（影子桶不计）。 */
  bucket: webStockBucketQuantitySchema,
  total: webStockQuantitySchema,
  pending: z.strictObject({ packages: integer.nonnegative(), weightGrams: integer.nonnegative() }),
  available: webStockQuantitySchema,
  /** 分层值：页面按层标注展示，不得只显示合计。 */
  layers: z.strictObject({
    aggregate: stockLayerBalanceSchema,
    bucket: bucketLayerBalanceSchema,
  }),
  /** P3-0e 粗位置/包装特征：库存行信息字段，不进库存键；全部层合并行取聚合行值，页面默认不展示。 */
  roughArea: z.string().max(64).nullable().optional(),
  packagingTrait: z.string().max(64).nullable().optional(),
});
export const webAuditRowSchema = auditRowSchema;
export const webAuditDetailSchema = auditDetailSchema;
/** P8-L：当前查询全量（不是当前页）的入库合计。 */
export const webInboundSummarySchema = z.strictObject({
  documents: integer.nonnegative(),
  packages: integer.nonnegative(),
  weightGrams: integer.nonnegative(),
});
/** P8-L：当前查询全量出库计划/已发/待发；已短关/撤销/作废的待发为 0。 */
export const webOutboundSummarySchema = z.strictObject({
  documents: integer.nonnegative(),
  plannedPackages: integer.nonnegative(),
  plannedWeightGrams: integer.nonnegative(),
  actualPackages: integer.nonnegative(),
  actualWeightGrams: integer.nonnegative(),
  remainingPackages: integer.nonnegative(),
  remainingWeightGrams: integer.nonnegative(),
});
/** P8-L：排除 status/quickStatus/statusMissing facet 后按原始 status 分组计数。 */
export const webStatusCountsSchema = z.record(z.string(), integer.nonnegative());
export type WebInboundSummary = z.infer<typeof webInboundSummarySchema>;
export type WebOutboundSummary = z.infer<typeof webOutboundSummarySchema>;
export type WebStatusCounts = z.infer<typeof webStatusCountsSchema>;
const envelope = {
  total: integer.nonnegative(),
  page: integer.positive(),
  pageSize: integer.positive(),
  viewToken: z.string(),
  rowTokens: z.record(z.string(), z.string()).optional(),
};
export const webInboundListSchema = z.strictObject({
  ...envelope,
  summary: webInboundSummarySchema.nullable(),
  statusCounts: webStatusCountsSchema.nullable(),
  summaryReason: z.string().max(120).nullable().optional(),
  matchedTotals: webMatchedTotalsSchema.optional(),
  items: z.array(webInboundRowSchema),
});
export const webOutboundListSchema = z.strictObject({
  ...envelope,
  summary: webOutboundSummarySchema.nullable(),
  statusCounts: webStatusCountsSchema.nullable(),
  /** 仅出库：同一 facet 基线下 status IS NULL 的单数；statusMissing=1 是唯一入口。 */
  unknownStatusCount: integer.nonnegative().optional(),
  summaryReason: z.string().max(120).nullable().optional(),
  matchedTotals: webMatchedTotalsSchema.optional(),
  items: z.array(webOutboundRowSchema),
});
/** P6-1：全部筛选结果（不是当前页）同快照汇总；onHand 为聚合层 + 实桶合计。 */
export const webStockSummarySchema = z.strictObject({
  onHand: webStockQuantitySchema,
  pending: webStockQuantitySchema,
  available: webStockQuantitySchema,
  productCount: integer.nonnegative(),
});
/** P6-1 仓库条：按当前 layer + 除 warehouse/warehouseCodes 外的其余筛选聚合。 */
export const webStockWarehouseFacetSchema = z.strictObject({
  warehouseCode: z.string(),
  warehouseName: z.string(),
  packages: integer,
  weightGrams: integer,
  productCount: integer.nonnegative(),
});
export const webStockListSchema = z.strictObject({
  ...envelope,
  source: inventoryScopeResult,
  items: z.array(webStockRowSchema),
  subtotal: z.strictObject({ packages: integer, weightGrams: integer }),
  // 聚合层（stock）小计；件重桶单独汇总，页面按层展示，不得把两层混成一列。
  bucketSubtotal: webStockQuantitySchema,
  summary: webStockSummarySchema,
  warehouseFacets: z.array(webStockWarehouseFacetSchema),
  asOf: z.iso.datetime(),
  watermark: z.string().regex(/^[a-f0-9]{64}$/),
});
export const webAuditListSchema = z.strictObject({
  ...envelope,
  items: z.array(webAuditRowSchema),
  statistics: auditStatisticsSchema.optional(),
});
export type WebInboundRow = z.infer<typeof webInboundRowSchema>;
export type WebOutboundRow = z.infer<typeof webOutboundRowSchema>;
export type WebStockRow = z.infer<typeof webStockRowSchema>;
export type WebStockSummary = z.infer<typeof webStockSummarySchema>;
export type WebStockWarehouseFacet = z.infer<typeof webStockWarehouseFacetSchema>;
export type WebAuditRow = z.infer<typeof webAuditRowSchema>;
export type WebAuditDetail = z.infer<typeof webAuditDetailSchema>;
