import { z } from 'zod';
import { printJobAcceptedSchema, printTemplateListSchema, type PrintJobAccepted } from '@wms/contracts';
import { ApiError, diagnosticPath } from '../../api/errors';
import { request } from '../../api/client';
import { triggerBlobDownload } from '../print/api';
import { billingPrintInput, excelFileName, type BillingPrintInput } from './model';
import {
  billingSettingsResponseSchema,
  changeLogResponseSchema,
  containerChargeListSchema,
  containerChargeSchema,
  feeEventSchema,
  feeEventListSchema,
  invoiceDetailSchema,
  invoiceListSchema,
  openingBaselineListSchema,
  openingBaselineSchema,
  publicSnapshotSchema,
  settlementConfirmResultSchema,
  settlementPreviewSchema,
  type BillingAlgorithm,
  type BillingPrecision,
  type BillingRoundingScope,
  type BillingSettingsResponse,
  type ChangeLogResponse,
  type ContainerCharge,
  type ContainerChargeList,
  type FeeEvent,
  type FeeEventList,
  type InvoiceDetail,
  type InvoiceList,
  type OpeningBaseline,
  type OpeningBaselineList,
  type OwnerBillingSettings,
  type PackageAgreement,
  type PriceVersion,
  type PublicSnapshot,
  type SettlementConfirmResult,
  type SettlementPreview,
  type SurchargeItem,
} from './schema';

export type QueryValue = string | number | boolean | undefined | null;

export function queryString(query: Record<string, QueryValue>): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === '') continue;
    params.set(key, String(value));
  }
  return params.toString();
}

function authHeaders(idempotencyKey?: string): Record<string, string> {
  return {
    'Content-Type': 'application/json',
    ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}),
  };
}

const envelopeSchema = z.object({
  code: z.string(),
  message: z.string(),
  data: z.unknown(),
  traceId: z.string().default(''),
});

async function failFromResponse(response: Response, path: string): Promise<never> {
  const parsed = envelopeSchema.safeParse(await response.json().catch(() => null));
  throw new ApiError(
    parsed.success ? parsed.data.message : '',
    response.status,
    parsed.success ? parsed.data.traceId : (response.headers.get('x-request-id') ?? ''),
    parsed.success ? parsed.data.data : undefined,
    undefined,
    diagnosticPath(path),
  );
}

function fileNameFromDisposition(value: string | null): string | null {
  if (!value) return null;
  const encoded = /filename\*=UTF-8''([^;]+)/i.exec(value);
  if (encoded?.[1]) {
    try {
      return decodeURIComponent(encoded[1].replace(/['"]/g, ''));
    } catch {
      return encoded[1];
    }
  }
  const plain = /filename="?([^";]+)"?/i.exec(value);
  return plain?.[1] ?? null;
}

export interface Idempotent {
  idempotencyKey?: string;
}

// ---------- 设置 / 档案 ----------
export function getBillingSettings(ownerCode: string, signal?: AbortSignal): Promise<BillingSettingsResponse> {
  return request(`/billing/settings?${queryString({ ownerCode })}`, billingSettingsResponseSchema, { signal });
}

export interface OwnerSettingsInput {
  revision: number;
  defaultAlgorithm?: BillingAlgorithm;
  precision?: BillingPrecision;
  roundingScope?: BillingRoundingScope;
  containerPricingMode?: OwnerBillingSettings['containerPricingMode'];
  warehousePriorities?: { warehouseCode: string; priorityNo: number }[];
}
export function saveOwnerSettings(ownerCode: string, input: OwnerSettingsInput): Promise<unknown> {
  return request(`/billing/settings/owners/${encodeURIComponent(ownerCode)}`, z.unknown(), {
    method: 'PUT',
    body: JSON.stringify(input),
  });
}

export interface WarehouseMonthRuleInput {
  revision: number;
  mode: 'ton_day' | 'package';
  packageAgreementId?: string;
  reason?: string;
}
export function saveWarehouseMonthRule(
  ownerCode: string,
  warehouseCode: string,
  month: string,
  input: WarehouseMonthRuleInput,
): Promise<unknown> {
  return request(
    `/billing/settings/owners/${encodeURIComponent(ownerCode)}/warehouses/${encodeURIComponent(warehouseCode)}/months/${encodeURIComponent(month)}`,
    z.unknown(),
    { method: 'PUT', body: JSON.stringify(input) },
  );
}

export interface PriceVersionInput {
  ownerCode: string;
  warehouseCode?: string | null;
  feeType: PriceVersion['feeType'];
  appliesCategory?: string | null;
  appliesModel?: string | null;
  unit: string;
  unitPrice: string;
  effectiveFrom: string;
  effectiveTo?: string | null;
  zeroPriceReason?: string | null;
  enabled?: boolean;
}
export function createPriceVersion(input: PriceVersionInput, key?: string): Promise<unknown> {
  return request('/billing/price-versions', z.unknown(), {
    method: 'POST',
    headers: authHeaders(key),
    body: JSON.stringify(input),
  });
}
export function updatePriceVersion(id: string, input: { revision: number; enabled?: boolean }): Promise<unknown> {
  return request(`/billing/price-versions/${encodeURIComponent(id)}`, z.unknown(), {
    method: 'PUT',
    body: JSON.stringify(input),
  });
}

export interface PackageAgreementInput {
  ownerCode: string;
  warehouseCode: string;
  startMonth: string;
  endMonth: string;
  rentMethod: PackageAgreement['rentMethod'];
  monthlyRent?: string | null;
  area?: string | null;
  unitPrice?: string | null;
  rentDisposition: PackageAgreement['rentDisposition'];
  checkDate?: string | null;
  enabled?: boolean;
}
export function createPackageAgreement(input: PackageAgreementInput, key?: string): Promise<unknown> {
  return request('/billing/package-agreements', z.unknown(), {
    method: 'POST',
    headers: authHeaders(key),
    body: JSON.stringify(input),
  });
}
export function updatePackageAgreement(
  id: string,
  input: { revision: number; enabled?: boolean; checkDate?: string | null },
): Promise<unknown> {
  return request(`/billing/package-agreements/${encodeURIComponent(id)}`, z.unknown(), {
    method: 'PUT',
    body: JSON.stringify(input),
  });
}

export interface SurchargePriceInput {
  warehouseCode?: string | null;
  unitPrice?: string | null;
  fixedAmount?: string | null;
  effectiveFrom: string;
  effectiveTo?: string | null;
  enabled?: boolean;
}
export interface SurchargeItemInput {
  ownerCode: string;
  name: string;
  method: SurchargeItem['method'];
  unit?: string | null;
  prices?: SurchargePriceInput[];
  enabled?: boolean;
}
export function createSurchargeItem(input: SurchargeItemInput, key?: string): Promise<unknown> {
  return request('/billing/surcharge-items', z.unknown(), {
    method: 'POST',
    headers: authHeaders(key),
    body: JSON.stringify(input),
  });
}
export function updateSurchargeItem(
  id: string,
  input: { revision: number; enabled?: boolean; name?: string; unit?: string | null; prices?: SurchargePriceInput[] },
  key?: string,
): Promise<unknown> {
  return request(`/billing/surcharge-items/${encodeURIComponent(id)}`, z.unknown(), {
    method: 'PUT',
    headers: authHeaders(key),
    body: JSON.stringify(input),
  });
}

export interface ChangeLogQuery {
  ownerCode: string;
  page?: number;
  pageSize?: number;
}
export function getChangeLog(query: ChangeLogQuery, signal?: AbortSignal): Promise<ChangeLogResponse> {
  return request(`/billing/change-log?${queryString(query as unknown as Record<string, QueryValue>)}`, changeLogResponseSchema, { signal });
}

// ---------- 开账基线 ----------
export function getOpeningBaselines(
  ownerCode: string,
  warehouseCode: string,
  signal?: AbortSignal,
): Promise<OpeningBaselineList> {
  return request(
    `/billing/opening-baselines?${queryString({ ownerCode, warehouseCode })}`,
    openingBaselineListSchema,
    { signal },
  );
}

export interface BaselineReferenceResult {
  ownerCode: string;
  warehouseCode: string;
  effectiveFrom: string;
  available: boolean;
  reasonUnavailable?: string | null;
  items: { productCode: string; productName?: string | null; model?: string | null; packages: number; weightTonnes: string }[];
}
export function getBaselineReference(
  ownerCode: string,
  warehouseCode: string,
  effectiveFrom: string,
): Promise<BaselineReferenceResult> {
  return request(
    `/billing/opening-baselines/reference?${queryString({ ownerCode, warehouseCode, effectiveFrom })}`,
    baselineReferenceResultSchema,
  );
}

export interface BaselineLineInput {
  productCode: string;
  packages: number;
  weightTonnes: string;
}
export interface BaselineCreateInput {
  ownerCode: string;
  warehouseCode: string;
  effectiveFrom: string;
  sourceDescription: string;
  lines: BaselineLineInput[];
  supersedesId?: string;
}
export function createOpeningBaseline(input: BaselineCreateInput, key?: string): Promise<OpeningBaseline> {
  return request('/billing/opening-baselines', openingBaselineSchema, {
    method: 'POST',
    headers: authHeaders(key),
    body: JSON.stringify(input),
  });
}
export function updateOpeningBaseline(
  id: string,
  input: { revision: number; effectiveFrom?: string; sourceDescription?: string; lines?: BaselineLineInput[] },
  key?: string,
): Promise<OpeningBaseline> {
  return request(`/billing/opening-baselines/${encodeURIComponent(id)}`, openingBaselineSchema, {
    method: 'PUT',
    headers: authHeaders(key),
    body: JSON.stringify(input),
  });
}
export function confirmOpeningBaseline(
  id: string,
  input: { revision: number; differenceReason?: string },
  key: string,
): Promise<OpeningBaseline> {
  return request(`/billing/opening-baselines/${encodeURIComponent(id)}/confirm`, openingBaselineSchema, {
    method: 'POST',
    headers: authHeaders(key),
    body: JSON.stringify(input),
  });
}
export function replaceOpeningBaseline(
  id: string,
  input: {
    reason: string;
    effectiveFrom?: string;
    sourceDescription?: string;
    lines?: BaselineLineInput[];
    differenceReason?: string;
  },
  key: string,
): Promise<OpeningBaseline> {
  return request(`/billing/opening-baselines/${encodeURIComponent(id)}/replace`, openingBaselineSchema, {
    method: 'POST',
    headers: authHeaders(key),
    body: JSON.stringify(input),
  });
}

// ---------- 费用事件 ----------
export interface FeeEventQuery {
  page?: number;
  pageSize?: number;
  ownerCode?: string;
  status?: string;
  from?: string;
  to?: string;
  q?: string;
  warehouseCode?: string;
  allocationMonth?: string;
}
export function listFeeEvents(query: FeeEventQuery, signal?: AbortSignal): Promise<FeeEventList> {
  return request(`/billing/fee-events?${queryString(query as Record<string, QueryValue>)}`, feeEventListSchema, {
    signal,
  });
}
export interface FeeEventInput {
  kind?: 'normal' | 'adjustment';
  ownerCode: string;
  warehouseCode: string;
  occurredOn: string;
  allocationMonth?: string;
  name: string;
  reason: string;
  method: 'fixed_amount' | 'quantity_times_unit_price';
  quantity?: string | null;
  unit?: string | null;
  unitPrice?: string | null;
  receivable?: string | null;
  externalNote?: string | null;
  internalNote?: string | null;
  sourceType?: string | null;
  sourceDocumentId?: string | null;
  sourceTripId?: string | null;
  surchargeItemId?: string | null;
  surchargePriceId?: string | null;
  referenceInvoiceId?: string | null;
  referenceEventId?: string | null;
}
export function createFeeEvent(input: FeeEventInput, key: string): Promise<FeeEvent> {
  return request('/billing/fee-events', feeEventSchema, {
    method: 'POST',
    headers: authHeaders(key),
    body: JSON.stringify(input),
  });
}
export function updateFeeEvent(
  id: string,
  input: Partial<FeeEventInput> & { version: number },
  key?: string,
): Promise<FeeEvent> {
  return request(`/billing/fee-events/${encodeURIComponent(id)}`, feeEventSchema, {
    method: 'PATCH',
    headers: authHeaders(key),
    body: JSON.stringify(input),
  });
}
export function priceFeeEvent(
  id: string,
  input: {
    version: number;
    method?: 'fixed_amount' | 'quantity_times_unit_price';
    quantity?: string;
    unit?: string;
    unitPrice?: string;
    receivable?: string;
    reason?: string;
  },
  key: string,
): Promise<FeeEvent> {
  return request(`/billing/fee-events/${encodeURIComponent(id)}/price`, feeEventSchema, {
    method: 'POST',
    headers: authHeaders(key),
    body: JSON.stringify(input),
  });
}
export function transferFeeEvent(
  id: string,
  input: { version: number; targetMonth: string; reason: string },
  key: string,
): Promise<FeeEvent> {
  return request(`/billing/fee-events/${encodeURIComponent(id)}/transfer`, feeEventSchema, {
    method: 'POST',
    headers: authHeaders(key),
    body: JSON.stringify(input),
  });
}

// ---------- 柜费归集 ----------
export interface ContainerChargeQuery {
  ownerCode: string;
  fromDate?: string;
  toDate?: string;
  status?: string;
  page?: number;
  pageSize?: number;
}
export function listContainerCharges(query: ContainerChargeQuery, signal?: AbortSignal): Promise<ContainerChargeList> {
  return request(`/billing/container-charges?${queryString(query as unknown as Record<string, QueryValue>)}`, containerChargeListSchema, {
    signal,
  });
}
export function assignContainerWarehouse(
  id: string,
  input: { warehouseCode: string; reason: string; revision: number },
  key: string,
): Promise<ContainerCharge> {
  return request(`/billing/container-charges/${encodeURIComponent(id)}/assign-warehouse`, containerChargeSchema, {
    method: 'POST',
    headers: authHeaders(key),
    body: JSON.stringify(input),
  });
}

// ---------- 试算 / 确认 / 费用单 ----------
export interface SettlementCriteria {
  ownerCode: string;
  fromMonth: string;
  toMonth: string;
  algorithm?: string;
  precision?: number;
  roundingScope?: string;
}
export function previewSettlement(input: SettlementCriteria, signal?: AbortSignal): Promise<SettlementPreview> {
  return request('/billing/settlement/preview', settlementPreviewSchema, {
    method: 'POST',
    body: JSON.stringify(input),
    signal,
  });
}
export function confirmSettlement(
  input: SettlementCriteria & { algorithm: string; precision: number; roundingScope: string; previewDigest: string },
  key: string,
): Promise<SettlementConfirmResult> {
  return request('/billing/invoices/confirm', settlementConfirmResultSchema, {
    method: 'POST',
    headers: authHeaders(key),
    body: JSON.stringify(input),
  });
}

export interface InvoiceQuery {
  ownerCode?: string;
  fromMonth?: string;
  toMonth?: string;
  warehouseCode?: string;
  status?: string;
  version?: string;
  page?: number;
  pageSize?: number;
}
export function listInvoices(query: InvoiceQuery, signal?: AbortSignal): Promise<InvoiceList> {
  return request(`/billing/invoices?${queryString(query as Record<string, QueryValue>)}`, invoiceListSchema, {
    signal,
  });
}
export function getInvoice(id: string, signal?: AbortSignal): Promise<InvoiceDetail> {
  return request(`/billing/invoices/${encodeURIComponent(id)}`, invoiceDetailSchema, { signal });
}
export function getInvoicePreview(id: string, signal?: AbortSignal): Promise<PublicSnapshot> {
  return request(`/billing/invoices/${encodeURIComponent(id)}/preview`, publicSnapshotSchema, { signal });
}
export function correctInvoice(
  id: string,
  input: { reason: string; expectedCurrentVersionId: string; addEventIds?: string[] },
  key: string,
): Promise<InvoiceDetail> {
  return request(`/billing/invoices/${encodeURIComponent(id)}/correct`, invoiceDetailSchema, {
    method: 'POST',
    headers: authHeaders(key),
    body: JSON.stringify(input),
  });
}
export async function downloadBillingExcel(id: string, invoiceNo: string, versionNo: number): Promise<string> {
  const path = `/billing/invoices/${encodeURIComponent(id)}/export.xlsx`;
  const response = await fetch(`/api/v1${path}`, { credentials: 'include' });
  if (!response.ok) return failFromResponse(response, path);
  const blob = await response.blob();
  const fileName = fileNameFromDisposition(response.headers.get('content-disposition')) ?? excelFileName(invoiceNo, versionNo);
  triggerBlobDownload(blob, fileName);
  return fileName;
}

// ---------- B9 计费账单打印 ----------
export interface BillingPrintTemplateQuery {
  buttonKey: 'billing.statement.print';
  ownerCode?: string;
  scope: 'business';
}
export function listBillingPrintTemplates(ownerCode: string) {
  const query = queryString({ buttonKey: 'billing.statement.print', ownerCode, scope: 'business' });
  return request(`/print/templates?${query}`, printTemplateListSchema);
}
export async function submitBillingPrint(job: BillingPrintInput, key: string): Promise<PrintJobAccepted> {
  const response = await fetch('/api/v1/print/jobs', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key },
    body: JSON.stringify(job),
  });
  if (!response.ok) return failFromResponse(response, '/print/jobs');
  const body = await response.json().catch(() => null);
  const envelope = z.object({ data: z.unknown() }).safeParse(body);
  const parsed = envelope.success ? printJobAcceptedSchema.safeParse(envelope.data.data) : undefined;
  if (!parsed?.success) return failFromResponse(response, '/print/jobs');
  return parsed.data;
}
export function buildBillingPrintJob(invoiceId: string, templateId: string, copies?: number): BillingPrintInput {
  return billingPrintInput(invoiceId, templateId, copies ? { copies } : undefined);
}

const baselineReferenceResultSchema = z.object({
  ownerCode: z.string(),
  warehouseCode: z.string(),
  effectiveFrom: z.string(),
  available: z.boolean(),
  reasonUnavailable: z.string().nullable().optional(),
  items: z.array(
    z.object({
      productCode: z.string(),
      productName: z.string().nullable().optional(),
      model: z.string().nullable().optional(),
      packages: z.number(),
      weightTonnes: z.string(),
    }),
  ),
});
