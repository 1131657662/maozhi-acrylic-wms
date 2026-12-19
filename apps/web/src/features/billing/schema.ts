import { z } from 'zod';

/**
 * 计费 Web 侧数据边界。字段名与 bill-api 冻结的 `/api/v1/billing` 合同保持一致（camelCase）。
 * 所有金额/数量/单价为十进制字符串；这里只负责解析与展示，不在前端重算业务金额。
 */
export const algorithmSchema = z.enum(['tonnage', 'model']);
export type BillingAlgorithm = z.infer<typeof algorithmSchema>;
export const roundingScopeSchema = z.enum(['split', 'merge']);
export type BillingRoundingScope = z.infer<typeof roundingScopeSchema>;
export const precisionSchema = z.union([z.literal(0), z.literal(1), z.literal(2)]);
export type BillingPrecision = z.infer<typeof precisionSchema>;
export const containerPricingModeSchema = z.enum(['uniform', 'follow_warehouse']);
export type ContainerPricingMode = z.infer<typeof containerPricingModeSchema>;

const optionalText = z.string().nullable().optional();
const optionalNumber = z.number().nullable().optional();

export const ownerBillingSettingsSchema = z.object({
  ownerCode: z.string(),
  defaultAlgorithm: algorithmSchema,
  precision: precisionSchema,
  roundingScope: roundingScopeSchema,
  containerPricingMode: containerPricingModeSchema,
  revision: z.number(),
  updatedBy: optionalText,
  updatedAt: optionalText,
});
export type OwnerBillingSettings = z.infer<typeof ownerBillingSettingsSchema>;

export const warehousePrioritySchema = z.object({
  warehouseCode: z.string(),
  warehouseName: optionalText,
  priorityNo: z.number(),
});
export type WarehousePriority = z.infer<typeof warehousePrioritySchema>;

export const packageAgreementSchema = z.object({
  id: z.string(),
  ownerCode: z.string(),
  warehouseCode: z.string(),
  warehouseName: optionalText,
  startMonth: z.string(),
  endMonth: z.string(),
  rentMethod: z.enum(['fixed_monthly', 'area_unit_price']),
  monthlyRent: optionalText,
  area: optionalText,
  unitPrice: optionalText,
  rentDisposition: z.enum(['on_statement', 'separate']),
  checkDate: optionalText,
  enabled: z.boolean(),
  revision: z.number(),
  createdBy: optionalText,
  createdAt: optionalText,
  updatedBy: optionalText,
  updatedAt: optionalText,
});
export type PackageAgreement = z.infer<typeof packageAgreementSchema>;

export const priceVersionSchema = z.object({
  id: z.string(),
  ownerCode: z.string(),
  warehouseCode: optionalText,
  warehouseName: optionalText,
  feeType: z.enum([
    'storage_ton_day',
    'inbound_handling',
    'outbound_handling',
    'container_large',
    'container_small',
  ]),
  appliesCategory: optionalText,
  appliesModel: optionalText,
  unit: z.string(),
  unitPrice: z.string(),
  effectiveFrom: z.string(),
  effectiveTo: optionalText,
  zeroPriceReason: optionalText,
  enabled: z.boolean(),
  revision: z.number(),
  createdBy: optionalText,
  createdAt: optionalText,
  updatedBy: optionalText,
  updatedAt: optionalText,
});
export type PriceVersion = z.infer<typeof priceVersionSchema>;

export const warehouseMonthRuleSchema = z.object({
  id: z.string(),
  ownerCode: z.string(),
  warehouseCode: z.string(),
  warehouseName: optionalText,
  month: z.string(),
  mode: z.enum(['ton_day', 'package']),
  packageAgreementId: optionalText,
  revision: z.number(),
  updatedBy: optionalText,
  updatedAt: optionalText,
});
export type WarehouseMonthRule = z.infer<typeof warehouseMonthRuleSchema>;

export const surchargePriceSchema = z.object({
  id: z.string().nullable().optional(),
  itemId: z.string().nullable().optional(),
  warehouseCode: optionalText,
  unitPrice: optionalText,
  fixedAmount: optionalText,
  effectiveFrom: z.string(),
  effectiveTo: optionalText,
  enabled: z.boolean().optional(),
  revision: optionalNumber,
});
export type SurchargePrice = z.infer<typeof surchargePriceSchema>;

export const surchargeItemSchema = z.object({
  id: z.string(),
  ownerCode: z.string(),
  name: z.string(),
  method: z.enum(['fixed_amount', 'quantity_times_unit_price']),
  unit: optionalText,
  enabled: z.boolean(),
  revision: z.number(),
  prices: z.array(surchargePriceSchema).default([]),
  createdAt: optionalText,
  updatedAt: optionalText,
});
export type SurchargeItem = z.infer<typeof surchargeItemSchema>;

const baselineLineSchema = z.object({
  productCode: z.string(),
  productName: optionalText,
  model: optionalText,
  packages: z.number(),
  weightTonnes: z.string(),
});
export type BaselineLine = z.infer<typeof baselineLineSchema>;

const baselineReferenceItemSchema = z.object({
  productCode: z.string(),
  productName: optionalText,
  model: optionalText,
  baselinePackages: z.number(),
  referencePackages: optionalNumber,
  baselineWeightTonnes: z.string(),
  referenceWeightTonnes: optionalText,
  packageDiff: optionalNumber,
  weightDiffTonnes: optionalText,
});
export type BaselineReferenceItem = z.infer<typeof baselineReferenceItemSchema>;

export const baselineReferenceSchema = z.object({
  available: z.boolean(),
  hasDifference: z.boolean().default(false),
  reasonUnavailable: optionalText,
  items: z.array(baselineReferenceItemSchema).default([]),
});
export type BaselineReference = z.infer<typeof baselineReferenceSchema>;

export const openingBaselineSchema = z.object({
  id: z.string(),
  ownerCode: z.string(),
  warehouseCode: z.string(),
  warehouseName: optionalText,
  effectiveFrom: z.string(),
  versionNo: z.number(),
  status: z.enum(['draft', 'confirmed', 'superseded']),
  supersedesId: optionalText,
  sourceDescription: optionalText,
  differenceReason: optionalText,
  confirmedHash: optionalText,
  revision: z.number(),
  createdBy: optionalText,
  createdAt: optionalText,
  updatedBy: optionalText,
  updatedAt: optionalText,
  confirmedBy: optionalText,
  confirmedAt: optionalText,
  inUse: z.boolean().default(false),
  lines: z.array(baselineLineSchema).default([]),
  reference: baselineReferenceSchema.optional(),
});
export type OpeningBaseline = z.infer<typeof openingBaselineSchema>;

export const openingBaselineListSchema = z.object({ items: z.array(openingBaselineSchema) });
export type OpeningBaselineList = z.infer<typeof openingBaselineListSchema>;

export const baselineReferenceResponseSchema = z.object({
  ownerCode: z.string(),
  warehouseCode: z.string(),
  effectiveFrom: z.string(),
  available: z.boolean(),
  reasonUnavailable: optionalText,
  items: z.array(
    z.object({
      productCode: z.string(),
      productName: optionalText,
      model: optionalText,
      packages: z.number(),
      weightTonnes: z.string(),
    }),
  ),
});
export type BaselineReferenceResponse = z.infer<typeof baselineReferenceResponseSchema>;

export const billingSettingsResponseSchema = z.object({
  ownerCode: z.string(),
  ownerName: optionalText,
  settings: ownerBillingSettingsSchema,
  warehousePriorities: z.array(warehousePrioritySchema).default([]),
  packageAgreements: z.array(packageAgreementSchema).default([]),
  priceVersions: z.array(priceVersionSchema).default([]),
  warehouseMonthRules: z.array(warehouseMonthRuleSchema).default([]),
  surchargeItems: z.array(surchargeItemSchema).default([]),
  baselines: z.array(openingBaselineSchema).default([]),
});
export type BillingSettingsResponse = z.infer<typeof billingSettingsResponseSchema>;

export const changeLogEntrySchema = z.object({
  id: z.string(),
  action: z.string(),
  actionLabel: z.string(),
  actor: z.string(),
  createdAt: z.string(),
  targetNo: optionalText,
  summary: optionalText,
  reason: optionalText,
});
export type ChangeLogEntry = z.infer<typeof changeLogEntrySchema>;
export const changeLogResponseSchema = z.object({
  items: z.array(changeLogEntrySchema),
  total: z.number(),
  page: z.number(),
  pageSize: z.number(),
});
export type ChangeLogResponse = z.infer<typeof changeLogResponseSchema>;

export const feeEventTransferSchema = z.object({
  seq: z.number(),
  fromMonth: z.string(),
  toMonth: z.string(),
  reason: z.string(),
  actor: z.string(),
  createdAt: z.string(),
});
export type FeeEventTransfer = z.infer<typeof feeEventTransferSchema>;

export const billedInvoiceRefSchema = z.object({
  id: z.string(),
  invoiceId: z.string().nullable().optional(),
  invoiceNo: z.string(),
  versionNo: z.number(),
});
export type BilledInvoiceRef = z.infer<typeof billedInvoiceRefSchema>;

export const feeEventStatusSchema = z.enum(['pending_price', 'pending_billing', 'transferred', 'billed']);
export type FeeEventStatus = z.infer<typeof feeEventStatusSchema>;
export const feeEventSchema = z.object({
  id: z.string(),
  eventNo: z.string(),
  kind: z.enum(['normal', 'adjustment']),
  ownerCode: z.string(),
  warehouseCode: z.string(),
  occurredOn: z.string(),
  allocationMonth: z.string(),
  name: z.string(),
  reason: z.string(),
  method: z.enum(['fixed_amount', 'quantity_times_unit_price']),
  quantity: optionalText,
  unit: optionalText,
  unitPrice: optionalText,
  receivable: optionalText,
  pricingState: z.enum(['pending_price', 'priced']),
  status: feeEventStatusSchema,
  transferred: z.boolean().default(false),
  externalNote: optionalText,
  internalNote: optionalText,
  sourceType: optionalText,
  sourceDocumentId: optionalText,
  sourceTripId: optionalText,
  surchargeItemId: optionalText,
  surchargePriceId: optionalText,
  referenceInvoiceId: optionalText,
  referenceEventId: optionalText,
  version: z.number(),
  createdBy: optionalText,
  createdAt: optionalText,
  updatedBy: optionalText,
  updatedAt: optionalText,
  pricedBy: optionalText,
  pricedAt: optionalText,
  transfers: z.array(feeEventTransferSchema).default([]),
  billedInvoice: billedInvoiceRefSchema.nullable().optional(),
});
export type FeeEvent = z.infer<typeof feeEventSchema>;
export const feeEventListSchema = z.object({
  items: z.array(feeEventSchema),
  total: z.number(),
  page: z.number(),
  pageSize: z.number(),
});
export type FeeEventList = z.infer<typeof feeEventListSchema>;

export const containerChargeTripSchema = z.object({
  tripId: z.string(),
  tripNo: optionalNumber,
  orderNo: optionalText,
  warehouseCode: z.string(),
  warehouseName: optionalText,
  containerNo: optionalText,
  containerType: z.enum(['large', 'small']).nullable().optional(),
  weightGrams: z.number(),
});
export type ContainerChargeTrip = z.infer<typeof containerChargeTripSchema>;

export const containerChargeSchema = z.object({
  id: z.string(),
  ownerCode: z.string(),
  businessDate: z.string(),
  normalizedContainerNo: z.string(),
  containerNos: z.array(z.string()).default([]),
  containerType: z.enum(['large', 'small']).nullable().optional(),
  typeIssue: z.enum(['missing', 'conflict']).nullable().optional(),
  trips: z.array(containerChargeTripSchema).default([]),
  warehouses: z.array(z.object({ warehouseCode: z.string(), warehouseName: optionalText, weightGrams: z.number() })).default([]),
  chargedWarehouseCode: optionalText,
  designationSource: z.enum(['priority', 'manual']).nullable().optional(),
  designatedBy: optionalText,
  designatedAt: optionalText,
  reason: optionalText,
  pricingMode: optionalText,
  appliedPrice: optionalText,
  unitPrice: optionalText,
  amount: optionalText,
  status: z.enum(['pending_designation', 'invalid_type', 'pending_price', 'priced', 'billed']),
  invoice: billedInvoiceRefSchema.nullable().optional(),
  revision: z.number(),
});
export type ContainerCharge = z.infer<typeof containerChargeSchema>;
export const containerChargeListSchema = z.object({
  items: z.array(containerChargeSchema),
  total: z.number(),
  page: z.number(),
  pageSize: z.number(),
});
export type ContainerChargeList = z.infer<typeof containerChargeListSchema>;

export const anomalySchema = z.object({
  code: z.string(),
  message: z.string(),
  severity: z.enum(['blocking', 'warning']),
  warehouseCode: optionalText,
  warehouseName: optionalText,
  month: optionalText,
  productCode: optionalText,
  productModel: optionalText,
  containerNo: optionalText,
  tripId: optionalText,
  eventId: optionalText,
  invoiceId: optionalText,
  invoiceNo: optionalText,
  action: optionalText,
});
export type BillingAnomaly = z.infer<typeof anomalySchema>;

export const billingSummaryRowSchema = z.object({
  warehouseCode: z.string(),
  warehouseName: optionalText,
  month: z.string(),
  feeItem: z.string(),
  label: z.string(),
  quantity: z.string(),
  unit: z.string(),
  unitPrice: optionalText,
  rawAmount: z.string(),
  displayAmount: z.string(),
});
export type BillingSummaryRow = z.infer<typeof billingSummaryRowSchema>;

export const billingLineSchema = z.object({
  lineNo: z.number(),
  lineKind: z.string(),
  warehouseCode: z.string(),
  warehouseName: optionalText,
  month: z.string(),
  productCode: optionalText,
  productModel: optionalText,
  feeItem: z.string(),
  label: z.string(),
  description: optionalText,
  quantity: z.string(),
  unit: z.string(),
  unitPrice: optionalText,
  rawAmount: z.string(),
  displayAmount: z.string(),
});
export type BillingLine = z.infer<typeof billingLineSchema>;

export const baselineStatusSchema = z.object({
  warehouseCode: z.string(),
  warehouseName: optionalText,
  month: z.string(),
  status: z.enum(['covered', 'missing', 'not_covering', 'draft_only', 'before_opening']),
  effectiveFrom: optionalText,
  baselineId: optionalText,
  message: optionalText,
});
export type BaselineStatus = z.infer<typeof baselineStatusSchema>;

export const publicSnapshotSchema = z.object({
  documentKind: z.string().optional(),
  publicVersion: z.string().optional(),
  statusLabel: optionalText,
  invoiceNo: optionalText,
  versionNo: z.number(),
  versionStatusLabel: optionalText,
  ownerName: z.string(),
  warehouseNames: z.array(z.string()).default([]),
  fromMonth: z.string(),
  toMonth: z.string(),
  algorithm: z.string(),
  algorithmLabel: z.string(),
  precision: z.number(),
  precisionLabel: z.string(),
  roundingScope: z.string(),
  roundingScopeLabel: z.string(),
  displaySubtotal: z.string(),
  roundingAdjustment: z.string(),
  finalReceivable: z.string(),
  summary: z.array(
    z.object({
      warehouseName: optionalText,
      month: z.string(),
      feeItem: z.string(),
      label: z.string(),
      quantity: z.string(),
      unit: z.string(),
      unitPrice: optionalText,
      amount: z.string(),
    }),
  ),
  extras: z.array(
    z.object({
      occurredOn: z.string(),
      allocationMonth: optionalText,
      name: z.string(),
      description: optionalText,
      amount: z.string(),
    }),
  ),
  warehouseSubtotals: z.array(z.object({ warehouseName: z.string(), amount: z.string() })).default([]),
  previousFinalReceivable: optionalText,
  deltaAmount: optionalText,
  correctionReason: optionalText,
  confirmedAt: optionalText,
});
export type PublicSnapshot = z.infer<typeof publicSnapshotSchema>;

const totalsSchema = z.object({
  displaySubtotal: z.string(),
  finalReceivable: z.string(),
  roundingAdjustment: z.string(),
});

export const draftInvoiceSchema = z.object({
  warehouseCodes: z.array(z.string()),
  warehouseNames: z.array(z.string()),
  fromMonth: z.string(),
  toMonth: z.string(),
  rawTotalInternal: z.string(),
  displaySubtotal: z.string(),
  roundingAdjustment: z.string(),
  finalReceivable: z.string(),
  summary: z.array(billingSummaryRowSchema),
  lines: z.array(billingLineSchema),
  publicPreview: publicSnapshotSchema,
});
export type DraftInvoice = z.infer<typeof draftInvoiceSchema>;

export const variantResultSchema = z.object({
  algorithm: z.string(),
  precision: z.number(),
  roundingScope: z.string(),
  canConfirm: z.boolean(),
  totals: totalsSchema,
  summary: z.array(billingSummaryRowSchema),
  lines: z.array(billingLineSchema),
  invoices: z.array(draftInvoiceSchema),
  anomalies: z.array(anomalySchema),
});
export type VariantResult = z.infer<typeof variantResultSchema>;

export const settlementPreviewSchema = z.object({
  ownerCode: z.string(),
  ownerName: optionalText,
  fromMonth: z.string(),
  toMonth: z.string(),
  algorithm: z.string(),
  precision: z.number(),
  roundingScope: z.string(),
  canConfirm: z.boolean(),
  previewDigest: z.string(),
  generatedAt: z.string(),
  anomalies: z.array(anomalySchema),
  baselineStatus: z.array(baselineStatusSchema).default([]),
  summary: z.array(billingSummaryRowSchema),
  lines: z.array(billingLineSchema),
  invoices: z.array(draftInvoiceSchema),
  totals: totalsSchema,
  selected: variantResultSchema,
  variants: z.object({ tonnage: variantResultSchema, model: variantResultSchema }),
});
export type SettlementPreview = z.infer<typeof settlementPreviewSchema>;

export const settlementConfirmResultSchema = z.object({
  invoices: z.array(
    z.object({
      id: z.string(),
      invoiceNo: z.string(),
      versionNo: z.number(),
      finalReceivable: z.string(),
      warehouseCodes: z.array(z.string()),
      warehouseNames: z.array(z.string()),
    }),
  ),
  totalReceivable: z.string(),
  confirmedAt: z.string(),
  previewDigest: z.string(),
});
export type SettlementConfirmResult = z.infer<typeof settlementConfirmResultSchema>;

export const invoiceListItemSchema = z.object({
  id: z.string(),
  invoiceNo: z.string(),
  versionNo: z.number(),
  previousInvoiceId: optionalText,
  chainRootId: optionalText,
  ownerCode: z.string(),
  ownerName: optionalText,
  fromMonth: z.string(),
  toMonth: z.string(),
  algorithm: z.string(),
  precision: z.number(),
  roundingScope: z.string(),
  warehouseCodes: z.array(z.string()).default([]),
  warehouseNames: z.array(z.string()).default([]),
  status: z.enum(['confirmed', 'superseded']),
  statusLabel: optionalText,
  isOriginal: z.boolean().default(false),
  isCurrent: z.boolean().default(false),
  finalReceivable: z.string(),
  previousFinalReceivable: optionalText,
  deltaAmount: optionalText,
  roundingAdjustment: z.string(),
  rawTotalInternal: optionalText,
  confirmedBy: optionalText,
  confirmedAt: optionalText,
  reason: optionalText,
  hasExcelTemplate: z.boolean().default(false),
  sourceChanged: z.boolean().default(false),
});
export type InvoiceListItem = z.infer<typeof invoiceListItemSchema>;
export const invoiceListSchema = z.object({
  items: z.array(invoiceListItemSchema),
  total: z.number(),
  page: z.number(),
  pageSize: z.number(),
});
export type InvoiceList = z.infer<typeof invoiceListSchema>;

export const invoiceVersionRefSchema = z.object({
  id: z.string(),
  invoiceNo: z.string().optional(),
  versionNo: z.number(),
  status: z.enum(['confirmed', 'superseded']).optional(),
  statusLabel: optionalText,
  confirmedAt: optionalText,
  finalReceivable: optionalText,
  isCurrent: z.boolean().optional(),
});
export type InvoiceVersionRef = z.infer<typeof invoiceVersionRefSchema>;

export const invoiceAuditEntrySchema = z.object({
  action: z.string(),
  actionLabel: z.string(),
  actor: z.string(),
  createdAt: z.string(),
  summary: optionalText,
});
export type InvoiceAuditEntry = z.infer<typeof invoiceAuditEntrySchema>;

export const invoiceDetailSchema = invoiceListItemSchema.extend({
  lines: z.array(billingLineSchema).default([]),
  summary: z.array(billingSummaryRowSchema).default([]),
  publicPreview: publicSnapshotSchema,
  versionChain: z.array(invoiceVersionRefSchema).default([]),
  sources: z
    .object({
      warehouseMonths: z.array(z.object({ warehouseCode: z.string(), warehouseName: optionalText, month: z.string() })).default([]),
      events: z
        .array(
          z.object({
            eventId: z.string(),
            eventNo: optionalText,
            occurredOn: optionalText,
            name: optionalText,
            amount: optionalText,
          }),
        )
        .default([]),
      containerCharges: z
        .array(
          z.object({
            containerChargeId: z.string(),
            normalizedContainerNo: optionalText,
            warehouseCode: optionalText,
            amount: optionalText,
          }),
        )
        .default([]),
    })
    .default({ warehouseMonths: [], events: [], containerCharges: [] }),
  templateExcel: z.object({ key: z.string().optional(), version: z.number().nullable().optional() }).nullable().optional(),
  auditSummary: z.array(invoiceAuditEntrySchema).default([]),
});
export type InvoiceDetail = z.infer<typeof invoiceDetailSchema>;

export interface ApiList<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

// 导出公开预览类型别名，供只读公开视图复用。
export const publicSnapshotOnlySchema = publicSnapshotSchema;
