/** 计费 API 响应合同（camelCase；金额/数量/单价为十进制字符串，时间为 UTC ISO）。 */
export type BillingAlgorithm = 'tonnage' | 'model';
export type BillingRoundingScope = 'split' | 'merge';
export type BillingContainerPricingMode = 'uniform' | 'follow_warehouse';
export type BillingFeeType =
  | 'storage_ton_day'
  | 'inbound_handling'
  | 'outbound_handling'
  | 'container_large'
  | 'container_small';

export interface BillingOwnerSettings {
  ownerCode: string;
  defaultAlgorithm: BillingAlgorithm;
  precision: number;
  roundingScope: BillingRoundingScope;
  containerPricingMode: BillingContainerPricingMode;
  revision: number;
  updatedBy: string | null;
  updatedAt: string | null;
}
export interface BillingWarehousePriority {
  warehouseCode: string;
  warehouseName: string;
  priorityNo: number;
}
export interface BillingWarehouseMonthRule {
  id: string;
  ownerCode: string;
  warehouseCode: string;
  month: string;
  mode: 'ton_day' | 'package';
  packageAgreementId: string | null;
  revision: number;
  updatedBy: string | null;
  updatedAt: string | null;
}
export interface BillingPackageAgreement {
  id: string;
  ownerCode: string;
  warehouseCode: string;
  startMonth: string;
  endMonth: string;
  rentMethod: 'fixed_monthly' | 'area_unit_price';
  monthlyRent: string | null;
  area: string | null;
  unitPrice: string | null;
  rentDisposition: 'on_statement' | 'separate';
  checkDate: string | null;
  enabled: boolean;
  revision: number;
  createdBy: string;
  createdAt: string;
  updatedBy: string;
  updatedAt: string;
}
export interface BillingPriceVersion {
  id: string;
  ownerCode: string;
  warehouseCode: string | null;
  feeType: BillingFeeType;
  appliesCategory: string | null;
  appliesModel: string | null;
  unit: string;
  unitPrice: string;
  effectiveFrom: string;
  effectiveTo: string | null;
  zeroPriceReason: string | null;
  enabled: boolean;
  revision: number;
  createdBy: string;
  createdAt: string;
  updatedBy: string;
  updatedAt: string;
}
export interface BillingSurchargePrice {
  id: string;
  itemId: string;
  warehouseCode: string | null;
  unitPrice: string | null;
  fixedAmount: string | null;
  effectiveFrom: string;
  effectiveTo: string | null;
  enabled: boolean;
  revision: number;
}
export interface BillingSurchargeItem {
  id: string;
  ownerCode: string;
  name: string;
  method: 'fixed_amount' | 'quantity_times_unit_price';
  unit: string | null;
  enabled: boolean;
  revision: number;
  prices: BillingSurchargePrice[];
  createdAt: string;
  updatedAt: string;
}

export interface BillingReferenceItem {
  productCode: string;
  productName: string;
  model: string | null;
  baselinePackages: number;
  referencePackages: number | null;
  baselineWeightTonnes: string;
  referenceWeightTonnes: string | null;
  packageDiff: number | null;
  weightDiffTonnes: string | null;
}
export interface BillingReferenceCheck {
  available: boolean;
  hasDifference: boolean;
  reasonUnavailable?: string;
  items: BillingReferenceItem[];
}
export interface BillingBaselineLine {
  productCode: string;
  productName: string;
  model: string | null;
  packages: number;
  weightTonnes: string;
}
export interface BillingOpeningBaseline {
  id: string;
  ownerCode: string;
  warehouseCode: string;
  warehouseName: string;
  effectiveFrom: string;
  versionNo: number;
  status: 'draft' | 'confirmed' | 'superseded';
  supersedesId: string | null;
  sourceDescription: string;
  differenceReason: string | null;
  confirmedHash: string | null;
  revision: number;
  createdBy: string;
  createdAt: string;
  updatedBy: string;
  updatedAt: string;
  confirmedBy: string | null;
  confirmedAt: string | null;
  inUse: boolean;
  lines: BillingBaselineLine[];
  reference: BillingReferenceCheck;
}
export interface BillingSettingsAggregate {
  ownerCode: string;
  ownerName: string;
  settings: BillingOwnerSettings;
  warehousePriorities: BillingWarehousePriority[];
  packageAgreements: BillingPackageAgreement[];
  priceVersions: BillingPriceVersion[];
  warehouseMonthRules: BillingWarehouseMonthRule[];
  surchargeItems: BillingSurchargeItem[];
  baselines: BillingOpeningBaseline[];
}

export interface BillingFeeEventTransfer {
  seq: number;
  fromMonth: string;
  toMonth: string;
  reason: string;
  actor: string;
  createdAt: string;
}
export interface BillingFeeEvent {
  id: string;
  eventNo: string;
  kind: 'normal' | 'adjustment';
  ownerCode: string;
  warehouseCode: string;
  occurredOn: string;
  allocationMonth: string;
  name: string;
  reason: string;
  method: 'fixed_amount' | 'quantity_times_unit_price';
  quantity: string | null;
  unit: string | null;
  unitPrice: string | null;
  receivable: string | null;
  pricingState: 'pending_price' | 'priced';
  status: 'pending_price' | 'pending_billing' | 'transferred' | 'billed';
  transferred: boolean;
  externalNote: string | null;
  internalNote: string | null;
  sourceType: string | null;
  sourceDocumentId: string | null;
  sourceTripId: string | null;
  surchargeItemId: string | null;
  surchargePriceId: string | null;
  referenceInvoiceId: string | null;
  referenceEventId: string | null;
  version: number;
  createdBy: string;
  createdAt: string;
  updatedBy: string;
  updatedAt: string;
  pricedBy: string | null;
  pricedAt: string | null;
  transfers: BillingFeeEventTransfer[];
  billedInvoice: { id: string; invoiceId: string; invoiceNo: string; versionNo: number } | null;
}

export interface BillingContainerTrip {
  tripId: string;
  tripNo: number;
  orderNo: string;
  warehouseCode: string;
  warehouseName: string;
  containerNo: string;
  containerType: 'large' | 'small' | null;
  weightGrams: number;
}
export interface BillingContainerWarehouse {
  warehouseCode: string;
  warehouseName: string;
  weightGrams: number;
}
export interface BillingContainerCharge {
  id: string;
  ownerCode: string;
  businessDate: string;
  normalizedContainerNo: string;
  containerNos: string[];
  containerType: 'large' | 'small' | null;
  typeIssue: 'missing' | 'conflict' | null;
  trips: BillingContainerTrip[];
  warehouses: BillingContainerWarehouse[];
  chargedWarehouseCode: string | null;
  designationSource: 'priority' | 'manual' | null;
  designatedBy: string | null;
  designatedAt: string | null;
  reason: string | null;
  pricingMode: BillingContainerPricingMode;
  appliedPrice: string | null;
  unitPrice: string | null;
  amount: string | null;
  status: 'pending_designation' | 'invalid_type' | 'pending_price' | 'priced' | 'billed';
  invoice: { id: string; invoiceId: string; invoiceNo: string; versionNo: number } | null;
  revision: number;
}

export interface BillingAnomaly {
  code: string;
  message: string;
  severity: 'blocking' | 'warning';
  warehouseCode?: string;
  warehouseName?: string;
  month?: string;
  productCode?: string;
  productModel?: string;
  containerNo?: string;
  tripId?: string;
  eventId?: string;
  invoiceId?: string;
  invoiceNo?: string;
  action?: string;
}
export interface BillingBaselineStatus {
  warehouseCode: string;
  warehouseName: string;
  month: string;
  status: 'covered' | 'missing' | 'not_covering' | 'draft_only' | 'before_opening';
  effectiveFrom: string | null;
  baselineId: string | null;
  message: string;
}
export interface BillingLine {
  lineNo: number;
  lineKind: string;
  warehouseCode: string;
  warehouseName: string;
  month: string;
  productCode: string | null;
  productModel: string | null;
  feeItem: string;
  label: string;
  description: string;
  quantity: string;
  unit: string;
  unitPrice: string | null;
  rawAmount: string;
  displayAmount: string;
}
export interface BillingSummary {
  warehouseCode: string;
  warehouseName: string;
  month: string;
  feeItem: string;
  label: string;
  quantity: string;
  unit: string;
  unitPrice: string | null;
  rawAmount: string;
  displayAmount: string;
}
export interface BillingPublicSnapshot {
  documentKind: 'billing_invoice';
  publicVersion: 'billing-public.v1';
  statusLabel: string;
  invoiceNo: string | null;
  versionNo: number;
  versionStatusLabel: string;
  ownerName: string;
  warehouseNames: string[];
  fromMonth: string;
  toMonth: string;
  algorithm: BillingAlgorithm;
  algorithmLabel: string;
  precision: number;
  precisionLabel: string;
  roundingScope: BillingRoundingScope;
  roundingScopeLabel: string;
  displaySubtotal: string;
  roundingAdjustment: string;
  finalReceivable: string;
  summary: Array<{
    warehouseName: string;
    month: string;
    feeItem: string;
    label: string;
    quantity: string;
    unit: string;
    unitPrice: string | null;
    amount: string;
  }>;
  extras: Array<{ occurredOn: string; allocationMonth: string; name: string; description: string; amount: string }>;
  warehouseSubtotals: Array<{ warehouseName: string; amount: string }>;
  previousFinalReceivable: string | null;
  deltaAmount: string | null;
  correctionReason: string | null;
  confirmedAt: string | null;
  details?: Record<string, unknown>;
}
export interface BillingDraftInvoice {
  warehouseCodes: string[];
  warehouseNames: string[];
  fromMonth: string;
  toMonth: string;
  rawTotalInternal: string;
  displaySubtotal: string;
  roundingAdjustment: string;
  finalReceivable: string;
  summary: BillingSummary[];
  lines: BillingLine[];
  publicPreview: BillingPublicSnapshot;
}
export interface BillingVariantResult {
  algorithm: BillingAlgorithm;
  precision: number;
  roundingScope: BillingRoundingScope;
  canConfirm: boolean;
  totals: { displaySubtotal: string; finalReceivable: string; roundingAdjustment: string };
  summary: BillingSummary[];
  lines: BillingLine[];
  invoices: BillingDraftInvoice[];
  anomalies: BillingAnomaly[];
}
export interface BillingSettlementPreview {
  ownerCode: string;
  ownerName: string;
  fromMonth: string;
  toMonth: string;
  algorithm: BillingAlgorithm;
  precision: number;
  roundingScope: BillingRoundingScope;
  canConfirm: boolean;
  previewDigest: string;
  generatedAt: string;
  anomalies: BillingAnomaly[];
  baselineStatus: BillingBaselineStatus[];
  summary: BillingSummary[];
  lines: BillingLine[];
  invoices: BillingDraftInvoice[];
  totals: { displaySubtotal: string; finalReceivable: string; roundingAdjustment: string };
  selected: BillingVariantResult;
  variants: { tonnage: BillingVariantResult; model: BillingVariantResult };
}

export interface BillingInvoiceListItem {
  id: string;
  invoiceNo: string;
  versionNo: number;
  previousInvoiceId: string | null;
  chainRootId: string;
  ownerCode: string;
  ownerName: string;
  fromMonth: string;
  toMonth: string;
  algorithm: BillingAlgorithm;
  precision: number;
  roundingScope: BillingRoundingScope;
  warehouseCodes: string[];
  warehouseNames: string[];
  status: 'confirmed' | 'superseded';
  statusLabel: string;
  isOriginal: boolean;
  isCurrent: boolean;
  finalReceivable: string;
  previousFinalReceivable: string | null;
  deltaAmount: string | null;
  roundingAdjustment: string;
  rawTotalInternal: string;
  confirmedBy: string;
  confirmedAt: string;
  reason: string | null;
  hasExcelTemplate: boolean;
  sourceChanged: boolean;
}
export interface BillingInvoiceDetail extends BillingInvoiceListItem {
  lines: BillingLine[];
  summary: BillingSummary[];
  publicPreview: BillingPublicSnapshot;
  internalSnapshot: Record<string, unknown>;
  versionChain: Array<{
    id: string;
    invoiceNo: string;
    versionNo: number;
    status: 'confirmed' | 'superseded';
    statusLabel: string;
    confirmedAt: string;
    finalReceivable: string;
  }>;
  sources: {
    warehouseMonths: Array<{ warehouseCode: string; warehouseName: string; month: string }>;
    events: Array<{ eventId: string; eventNo: string; occurredOn: string; name: string; amount: string }>;
    containerCharges: Array<{ containerChargeId: string; normalizedContainerNo: string; warehouseCode: string; amount: string }>;
  };
  templateExcel: { key: string; version: string } | null;
  auditSummary: Array<{ action: string; actionLabel: string; actor: string; createdAt: string; summary: string }>;
}

export interface BillingChangeLogItem {
  id: number;
  action: string;
  actionLabel: string;
  actor: string;
  createdAt: string;
  targetNo: string | null;
  summary: string | null;
  reason: string | null;
}
