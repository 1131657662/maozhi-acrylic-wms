import { z } from 'zod';
import { reportBalanceSchema, reportMetaSchema } from './report-metadata.ts';
export * from './report-metadata.ts';
export * from './report-derived.ts';
export * from './report-envelope.ts';
import { reportViewFields, restatedBalanceSchema } from './report-view.ts';
import { reportMonthlyChartSchema } from './report-charts.ts';
import { reportFacetsSchema } from './report-interactions.ts';
import { reportEnvelopeFields, reportNoneChartSchema } from './report-envelope.ts';
export * from './report-interactions.ts';
export * from './report-charts.ts';

export * from './report-query.ts';
export * from './report-view.ts';
const integer = z.number().int().safe();
/**
 * 平衡行形状：P9 起由收发存汇总复用（仓库+商品+期间），历史名称保留以兼容既有导入；
 * 月度汇总 kind/接口已下线，本 schema 不再对应任何 API kind。
 */
export const reportMonthlyRowSchema = z.strictObject({
  id: z.string(),
  period: z.string(),
  warehouseCode: z.string(),
  warehouseName: z.string(),
  productCode: z.string(),
  productName: z.string(),
  timeStatus: z.string(),
  openingPackages: integer.nullable(),
  openingGrams: integer.nullable(),
  inboundPackages: integer,
  inboundGrams: integer,
  outboundPackages: integer,
  outboundGrams: integer,
  adjustmentPackages: integer,
  adjustmentGrams: integer,
  otherMovementPackages: integer.default(0),
  otherMovementGrams: integer.default(0),
  closingPackages: integer.nullable(),
  closingGrams: integer.nullable(),
  differencePackages: integer.nullable(),
  differenceGrams: integer.nullable(),
  checkState: z.enum(['可验证', '不可验证']),
  reasons: z.array(z.string()),
  postedBalance: reportBalanceSchema.optional(),
  restatedBalance: restatedBalanceSchema.optional(),
  inboundConfirmedPackages: integer,
  inboundConfirmedGrams: integer,
  inboundReversedPackages: integer,
  inboundReversedGrams: integer,
  outboundConfirmedPackages: integer,
  outboundConfirmedGrams: integer,
  outboundReversedPackages: integer,
  outboundReversedGrams: integer,
  manualPackages: integer,
  manualGrams: integer,
  correctionPackages: integer.default(0),
  correctionGrams: integer.default(0),
  countPackages: integer,
  countGrams: integer,
  importPackages: integer,
  importGrams: integer,
  unknownPackages: integer,
  unknownGrams: integer,
  netPackages: integer,
  netGrams: integer,
  inboundDocuments: integer.nullable(),
  outboundDocuments: integer.nullable(),
  inboundReversals: integer.nullable(),
  outboundReversals: integer.nullable(),
});
export type ReportMonthlyRow = z.infer<typeof reportMonthlyRowSchema>;
export const reportDetailRowSchema = z.strictObject({
  id: z.string(),
  postedAt: z.string().nullable(),
  businessDate: z.string().nullable(),
  effectiveBusinessDate: z.string().nullable().optional(),
  reportingDate: z.string().nullable().optional(),
  dateReason: z.string().optional(),
  createdAt: z.string().nullable(),
  confirmedAt: z.string().nullable(),
  warehouseCode: z.string(),
  warehouseName: z.string(),
  ownerName: z.string(),
  productCode: z.string(),
  productName: z.string(),
  productModel: z.string(),
  nameBasis: z.string(),
  orderNo: z.string(),
  documentId: z.string().nullable(),
  operationId: z.string().nullable(),
  originalOperationId: z.string().nullable(),
  operationType: z.string(),
  operationLabel: z.string(),
  directionLabel: z.string(),
  /** P3-3b2b-2：库存层（内部键）与中文层名；桶行数量为层内件数/折吨。 */
  inventoryLayer: z.enum(['aggregate', 'bucket']),
  inventoryLayerLabel: z.string(),
  batchNo: z.string().nullable(),
  grade: z.string().nullable(),
  pieceWeightGrams: integer.positive().nullable(),
  packages: integer,
  weightGrams: integer,
  deltaPackages: integer,
  deltaGrams: integer,
  correctionOffsetPackages: integer.default(0),
  correctionOffsetGrams: integer.default(0),
  beforePackages: integer.nullable(),
  beforeGrams: integer.nullable(),
  afterPackages: integer.nullable(),
  afterGrams: integer.nullable(),
  partner: z.string(),
  vehicleNo: z.string(),
  containerNo: z.string(),
  billType: z.string(),
  referenceNo: z.string(),
  status: z.string(),
  actor: z.string(),
  reason: z.string(),
  timeStatus: z.string(),
  checkState: z.string(),
});
export type ReportDetailRow = z.infer<typeof reportDetailRowSchema>;
const envelope = {
  totals: z.record(z.string(), integer.nullable()),
  facets: reportFacetsSchema,
  ...reportViewFields,
  total: integer,
  page: integer,
  pageSize: integer,
  viewToken: z.string(),
  rowTokens: z.record(z.string(), z.string()),
  report: reportMetaSchema,
  ...reportEnvelopeFields,
};
export const reportDetailsSchema = z.strictObject({
  ...envelope,
  items: z.array(reportDetailRowSchema),
  chart: reportNoneChartSchema,
});
export type ReportDetails = z.infer<typeof reportDetailsSchema>;
/**
 * 收发存汇总行：在月度行基础上带归属货主；分组口径由 `groupBy` 决定哪几列有值。
 * 期初/期末/差额为边界证据，未知为 null；不补 0、不画假图。
 */
export const reportStockSummaryRowSchema = reportMonthlyRowSchema.extend({
  ownerCode: z.string(),
  ownerName: z.string(),
  groupBy: z.enum(['product', 'warehouse', 'owner']),
  /** P18：来自 master_products.model；按商品分组时有值，仓库/货主分组为空串。 */
  productModel: z.string(),
});
export type ReportStockSummaryRow = z.infer<typeof reportStockSummaryRowSchema>;
export const reportStockSummarySchema = z.strictObject({
  ...envelope,
  items: z.array(reportStockSummaryRowSchema),
  totals: reportBalanceSchema,
  chart: reportMonthlyChartSchema,
});
export type ReportStockSummary = z.infer<typeof reportStockSummarySchema>;
/** 盘点差异行：账面/实盘/差异按包+吨，行关联盘点详情（documentId 仅服务端/页面跳转，导出列不含）。 */
export const reportCountVarianceRowSchema = z.strictObject({
  id: z.string(),
  countKind: z.enum(['stocktake', 'cycle-count']),
  countKindLabel: z.string(),
  documentId: z.string(),
  documentNo: z.string(),
  countDate: z.iso.date(),
  warehouseCode: z.string(),
  warehouseName: z.string(),
  ownerCode: z.string().nullable(),
  ownerName: z.string().nullable(),
  productCode: z.string(),
  productName: z.string(),
  /** P18：来自 master_products.model（按商品编码关联）。 */
  productModel: z.string(),
  inventoryLayer: z.enum(['aggregate', 'bucket']),
  inventoryLayerLabel: z.string(),
  bookPackages: integer,
  bookGrams: integer,
  actualPackages: integer.nullable(),
  actualGrams: integer.nullable(),
  differencePackages: integer.nullable(),
  differenceGrams: integer.nullable(),
  direction: z.enum(['surplus', 'shortage']).nullable(),
  directionLabel: z.string(),
  status: z.enum(['counting', 'completed']),
  statusLabel: z.string(),
  confirmedBy: z.string().nullable(),
  confirmedAt: z.string().nullable(),
  checkState: z.enum(['可验证', '不可验证']),
  reasons: z.array(z.string()),
});
export type ReportCountVarianceRow = z.infer<typeof reportCountVarianceRowSchema>;
export const reportCountVarianceTotalsSchema = z.strictObject({
  differencePackages: integer.nullable(),
  differenceGrams: integer.nullable(),
  surplusPackages: integer,
  surplusGrams: integer,
  shortagePackages: integer,
  shortageGrams: integer,
  totalLines: integer,
  differenceLines: integer,
  unreadLines: integer,
  unconfirmedDocuments: integer,
  accuracy: z.number().nullable(),
});
export type ReportCountVarianceTotals = z.infer<typeof reportCountVarianceTotalsSchema>;
export const reportCountVarianceSchema = z.strictObject({
  facets: reportFacetsSchema,
  // 与其它报表同口径字段；盘点差异没有收发存对账，故不返回 report（见 REPORTS_PAGE_SPEC §0.9）。
  ...reportViewFields,
  total: integer,
  page: integer,
  pageSize: integer,
  viewToken: z.string(),
  rowTokens: z.record(z.string(), z.string()),
  items: z.array(reportCountVarianceRowSchema),
  totals: reportCountVarianceTotalsSchema,
  chart: reportNoneChartSchema,
  ...reportEnvelopeFields,
});
export type ReportCountVariance = z.infer<typeof reportCountVarianceSchema>;
