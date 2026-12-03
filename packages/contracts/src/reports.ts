import { z } from 'zod';
import { reportBalanceSchema, reportMetaSchema } from './report-metadata.ts';
export * from './report-metadata.ts';
export * from './report-derived.ts';
import { reportViewFields, restatedBalanceSchema } from './report-view.ts';
import { reportMonthlyChartSchema } from './report-charts.ts';
import { reportFacetsSchema } from './report-interactions.ts';
export * from './report-interactions.ts';
export * from './report-charts.ts';

export * from './report-query.ts';
export * from './report-view.ts';
const integer = z.number().int().safe();
export const reportMonthlyRowSchema = reportBalanceSchema.extend({
  postedBalance: reportBalanceSchema.optional(),
  restatedBalance: restatedBalanceSchema.optional(),
  id: z.string(),
  period: z.string(),
  warehouseCode: z.string(),
  warehouseName: z.string(),
  productCode: z.string(),
  productName: z.string(),
  timeStatus: z.string(),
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
};
export const reportDetailsSchema = z.strictObject({ ...envelope, items: z.array(reportDetailRowSchema) });
export const reportMonthlySchema = z.strictObject({
  ...envelope,
  items: z.array(reportMonthlyRowSchema),
  chart: reportMonthlyChartSchema,
});
