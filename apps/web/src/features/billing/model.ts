import dayjs from 'dayjs';
import type {
  BillingAnomaly,
  BaselineReference,
  ContainerCharge,
  FeeEvent,
  FeeEventStatus,
  InvoiceListItem,
  PublicSnapshot,
  BillingAlgorithm,
  BillingRoundingScope,
  BillingPrecision,
  ContainerPricingMode,
} from './schema';

export const OPENING_MONTH = '2027-01';
export const OPENING_DATE = '2027-01-01';

export const algorithmLabels: Record<string, string> = { tonnage: '按吨位', model: '按型号' };
export const roundingScopeLabels: Record<string, string> = { split: '分仓', merge: '合并' };
export const precisionLabels: Record<number, string> = { 0: '0 位小数', 1: '1 位小数', 2: '2 位小数' };
export const containerPricingModeLabels: Record<string, string> = {
  uniform: '货主统一价',
  follow_warehouse: '跟随收费仓价',
};
export const feeTypeLabels: Record<string, string> = {
  storage_ton_day: '吨天仓租',
  inbound_handling: '入库装卸费',
  outbound_handling: '出库装卸费',
  container_large: '大柜装柜费',
  container_small: '小柜装柜费',
};
export const rentMethodLabels: Record<string, string> = {
  fixed_monthly: '固定月租',
  area_unit_price: '面积 × 单价',
};
export const rentDispositionLabels: Record<string, string> = {
  on_statement: '随单结算',
  separate: '另行结算',
};
export const warehouseModeLabels: Record<string, string> = { ton_day: '按吨天', package: '包库月租' };
export const feeEventStatusLabels: Record<FeeEventStatus, string> = {
  pending_price: '待定价',
  pending_billing: '待入账',
  transferred: '已转下期',
  billed: '已入账',
};
export const feeEventStatusTone: Record<FeeEventStatus, 'default' | 'processing' | 'success' | 'warning' | 'error'> = {
  pending_price: 'warning',
  pending_billing: 'processing',
  transferred: 'default',
  billed: 'success',
};
export const billingMethodLabels: Record<string, string> = {
  fixed_amount: '直接金额',
  quantity_times_unit_price: '数量 × 单价',
};
export const baselineStatusLabels: Record<string, string> = {
  draft: '草稿',
  confirmed: '已确认',
  superseded: '历史版本',
};
export const baselineCoverageLabels: Record<string, string> = {
  covered: '已覆盖',
  missing: '缺失',
  not_covering: '未覆盖当月',
  draft_only: '仅草稿未确认',
  before_opening: '早于开账基准日',
};
export const containerStatusLabels: Record<string, string> = {
  pending_designation: '待指定收费仓',
  invalid_type: '柜型缺失或冲突',
  pending_price: '待补价',
  priced: '已定价',
  billed: '已入账',
};
export const containerStatusTone: Record<string, 'default' | 'processing' | 'success' | 'warning' | 'error'> = {
  pending_designation: 'warning',
  invalid_type: 'error',
  pending_price: 'warning',
  priced: 'processing',
  billed: 'success',
};
export const containerTypeLabels: Record<string, string> = { large: '大柜', small: '小柜' };
export const invoiceStatusLabels: Record<string, string> = { confirmed: '当前有效', superseded: '已被更正' };
export const invoiceStatusTone: Record<string, 'success' | 'default'> = { confirmed: 'success', superseded: 'default' };
export const versionFilterLabels: Record<string, string> = {
  original: '原版',
  corrected: '更正版',
  current: '当前有效',
  history: '历史版本',
};
export const sourceTypeLabels: Record<string, string> = {
  inbound: '入库单',
  inbound_document: '入库单',
  outbound: '出库单',
  outbound_document: '出库单',
  outbound_trip: '出库趟次',
  trip: '出库趟次',
  manual: '独立登记',
};
export const anomalySeverityLabels: Record<string, string> = { blocking: '阻断', warning: '提醒' };

export function algorithmLabel(value: string | null | undefined): string {
  return algorithmLabels[value ?? ''] ?? '未设置';
}
export function roundingScopeLabel(value: string | null | undefined): string {
  return roundingScopeLabels[value ?? ''] ?? '未设置';
}
export function precisionLabel(value: number | null | undefined): string {
  return precisionLabels[Number(value)] ?? '未设置';
}
export function feeTypeLabel(value: string | null | undefined): string {
  return feeTypeLabels[value ?? ''] ?? '其他费用';
}
export function sourceTypeLabel(value: string | null | undefined): string {
  if (!value) return '独立登记';
  return sourceTypeLabels[value] ?? '业务单据';
}
export function invoiceStatusText(item: Pick<InvoiceListItem, 'status' | 'statusLabel'>): string {
  return item.statusLabel || invoiceStatusLabels[item.status] || '状态待确认';
}
export function invoiceVersionText(item: Pick<InvoiceListItem, 'isOriginal' | 'versionNo'>): string {
  return `${item.isOriginal ? '原版' : '更正版'} · v${item.versionNo}`;
}
export function containerTypeText(value: string | null | undefined): string {
  return value ? (containerTypeLabels[value] ?? '未知柜型') : '未选择柜型';
}

/** 只格式化为两位小数的展示文本；不参与任何业务金额计算。 */
export function formatAmount(value: string | null | undefined): string {
  if (value === null || value === undefined || value === '') return '—';
  const text = String(value).trim();
  const match = /^(-?)(\d+)(?:\.(\d+))?$/.exec(text);
  if (!match) return text;
  const [, sign, integer, fraction = ''] = match;
  const cents = fraction.padEnd(2, '0').slice(0, 2);
  return `${sign}${integer!.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}.${cents}`;
}

/** 单价等可保留至多四位小数：至少两位，去掉多余的尾随零。 */
export function formatDecimal(value: string | null | undefined, maxFraction = 4, minFraction = 2): string {
  if (value === null || value === undefined || value === '') return '—';
  const text = String(value).trim();
  const match = /^(-?)(\d+)(?:\.(\d+))?$/.exec(text);
  if (!match) return text;
  const [, sign, integer, fraction = ''] = match;
  let digits = fraction.slice(0, maxFraction).padEnd(minFraction, '0');
  if (digits.length > minFraction) digits = digits.replace(/0+$/, '').padEnd(minFraction, '0');
  return `${sign}${integer!.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}.${digits}`;
}

export function formatQuantity(value: string | null | undefined): string {
  if (value === null || value === undefined || value === '') return '—';
  return String(value);
}

function amountToCents(value: string): bigint | null {
  const match = /^(-?)(\d+)(?:\.(\d+))?$/.exec(value.trim());
  if (!match) return null;
  const [, sign, integer, fraction = ''] = match;
  const cents = BigInt(integer!) * 100n + BigInt(fraction.padEnd(2, '0').slice(0, 2));
  return sign === '-' ? -cents : cents;
}

/** 仅用于抽屉里展示「原金额 / 改后金额 / 差额」的差额文本，不参与业务金额计算。 */
export function subtractAmounts(left: string, right: string): string | null {
  const a = amountToCents(left);
  const b = amountToCents(right);
  if (a === null || b === null) return null;
  const diff = a - b;
  const negative = diff < 0n;
  const abs = negative ? -diff : diff;
  const integer = abs / 100n;
  const fraction = (abs % 100n).toString().padStart(2, '0');
  return `${negative ? '-' : ''}${integer.toString()}.${fraction}`;
}

/** 仅用于把接口返回的展示金额相加（例如附加费小计），不参与业务计费。 */
export function sumAmounts(values: readonly (string | null | undefined)[]): string {
  let total = 0n;
  for (const value of values) {
    if (value === null || value === undefined || value === '') continue;
    const cents = amountToCents(String(value));
    if (cents !== null) total += cents;
  }
  const negative = total < 0n;
  const abs = negative ? -total : total;
  return `${negative ? '-' : ''}${(abs / 100n).toString()}.${(abs % 100n).toString().padStart(2, '0')}`;
}

export function gramsToTonnes(grams: number | null | undefined): string {
  if (grams === null || grams === undefined || !Number.isFinite(grams)) return '—';
  return (grams / 1_000_000).toFixed(4);
}

export function monthRangeText(from: string, to: string): string {
  return from === to ? from : `${from} 至 ${to}`;
}

export function lastCompletedMonth(now = dayjs()): string {
  return now.subtract(1, 'month').format('YYYY-MM');
}

export function isEndedCompleteMonth(month: string, now = dayjs()): boolean {
  return month < now.format('YYYY-MM');
}

export function monthStart(month: string): string {
  return `${month}-01`;
}

export function monthEnd(month: string): string {
  return dayjs(`${month}-01`).endOf('month').format('YYYY-MM-DD');
}

export function isBeforeOpening(month: string): boolean {
  return month < OPENING_MONTH;
}

export function defaultSettingsFor(settings: {
  defaultAlgorithm: BillingAlgorithm;
  precision: BillingPrecision;
  roundingScope: BillingRoundingScope;
}): { algorithm: BillingAlgorithm; precision: BillingPrecision; roundingScope: BillingRoundingScope } {
  return {
    algorithm: settings.defaultAlgorithm,
    precision: settings.precision,
    roundingScope: settings.roundingScope,
  };
}

export function containerPricingText(value: ContainerPricingMode | string | null | undefined): string {
  return containerPricingModeLabels[value ?? ''] ?? '未设置';
}

export interface AnomalyTarget {
  label: string;
  to: string;
}

/** 把异常码映射到可执行去向（仅用于界面导航，不参与业务判断）。 */
export function anomalyTarget(anomaly: Pick<BillingAnomaly, 'code'>): AnomalyTarget | null {
  const code = anomaly.code.toUpperCase();
  if (code.includes('BASELINE')) return { label: '去开账基线', to: '/billing/settings?section=baseline' };
  if (code.includes('CONTAINER')) return null;
  if (code.includes('EVENT') || code.includes('PENDING')) return { label: '去附加费用', to: '/billing/fees' };
  if (code.includes('INVOICE') || code.includes('OCCUP') || code.includes('CONFLICT')) {
    return { label: '查看费用单据', to: '/billing/invoices' };
  }
  return { label: '去计费设置', to: '/billing/settings' };
}

export function anomalyLocation(anomaly: BillingAnomaly): string {
  return [
    anomaly.warehouseName || undefined,
    anomaly.month || undefined,
    anomaly.productModel || undefined,
    anomaly.containerNo || undefined,
    anomaly.invoiceNo ? `费用单 ${anomaly.invoiceNo}` : undefined,
  ]
    .filter(Boolean)
    .join(' · ');
}

/** 开账基线确认：参考不可得，或与系统账面参考有差异时，必须填写差异说明/依据。 */
export function baselineReasonRequired(reference: BaselineReference | undefined | null): boolean {
  if (!reference) return false;
  return !reference.available || reference.hasDifference;
}

export function baselineConfirmProblem(
  reference: BaselineReference | undefined | null,
  reason: string | undefined | null,
): string | null {
  if (baselineReasonRequired(reference) && !(reason ?? '').trim()) {
    if (reference && !reference.available) return '系统账面参考不可得，请填写期初依据或差异说明后再确认';
    return '期初数量与系统账面参考存在差异，请填写差异说明后再确认';
  }
  return null;
}

export function baselineStatusText(baseline: { status: string; lines: readonly unknown[] } | null | undefined): string {
  if (!baseline) return '缺失';
  if (baseline.status === 'confirmed') {
    return baseline.lines.length === 0 ? '已确认零期初' : '已确认';
  }
  if (baseline.status === 'draft') {
    return baseline.lines.length === 0 ? '草稿（零行未确认，不等于零期初）' : '草稿未确认';
  }
  return '历史版本';
}

export function zeroPaddedTonnes(raw: string): string | null {
  const match = /^(\d+)(?:\.(\d{1,4}))?$/.exec(raw.trim());
  if (!match) return null;
  return `${match[1]}.${(match[2] ?? '').padEnd(4, '0')}`;
}

export interface PasteProduct {
  code: string;
  name: string;
}

export interface PasteLine {
  productCode: string;
  packages: number;
  weightTonnes: string;
}

export interface PasteResult {
  lines: PasteLine[];
  errors: string[];
}

/**
 * 解析开账基线的手工粘贴内容：每行「商品（编码或名称）、参考包数、期初吨数」，支持逗号/制表符/中文逗号分隔。
 * 仅生成草稿行，不自动确认；错误逐行给出中文原因。
 */
export function parseBaselinePaste(text: string, products: readonly PasteProduct[]): PasteResult {
  const lines: PasteLine[] = [];
  const errors: string[] = [];
  const seen = new Set<string>();
  const byCode = new Map(products.map((product) => [product.code, product]));
  const byName = new Map(products.map((product) => [product.name, product]));
  const rows = text.split(/\r?\n/);
  rows.forEach((raw, index) => {
    const rowNo = index + 1;
    const trimmed = raw.trim();
    if (!trimmed) return;
    const cells = trimmed.split(/[,\t，]/).map((cell) => cell.trim());
    if (rowNo === 1 && /商品/.test(cells[0] ?? '') && /包/.test(cells[1] ?? '')) return;
    if (cells.length !== 3) {
      errors.push(`第 ${rowNo} 行：应为 3 列（商品、参考包数、期初吨数）`);
      return;
    }
    const [productText, packagesText, tonnesText] = cells as [string, string, string];
    const product = byCode.get(productText) ?? byName.get(productText);
    if (!product) {
      errors.push(`第 ${rowNo} 行：未找到商品「${productText}」`);
      return;
    }
    if (seen.has(product.code)) {
      errors.push(`第 ${rowNo} 行：商品「${product.name}」重复`);
      return;
    }
    if (!/^\d+$/.test(packagesText)) {
      errors.push(`第 ${rowNo} 行：参考包数须为非负整数`);
      return;
    }
    const weightTonnes = zeroPaddedTonnes(tonnesText);
    if (!weightTonnes) {
      errors.push(`第 ${rowNo} 行：期初吨数须为非负数，最多 4 位小数`);
      return;
    }
    seen.add(product.code);
    lines.push({ productCode: product.code, packages: Number(packagesText), weightTonnes });
  });
  if (rows.every((row) => !row.trim())) errors.push('请粘贴至少一行：商品、参考包数、期初吨数');
  return { lines, errors };
}

/** 公式核对 Excel 与 B9 打印是两条路线：核对 Excel 文件名以费用单号+版本区分。 */
export function excelFileName(invoiceNo: string, versionNo: number): string {
  return `billing-invoice-${invoiceNo}-v${versionNo}.xlsx`;
}

export interface BillingPrintInput {
  jobType: 'billing_statement';
  buttonKey: 'billing.statement.print';
  templateId: string;
  invoiceId: string;
  format: 'pdf';
  options?: { copies?: number };
}

export function billingPrintInput(
  invoiceId: string,
  templateId: string,
  options?: { copies?: number },
): BillingPrintInput {
  return {
    jobType: 'billing_statement',
    buttonKey: 'billing.statement.print',
    templateId,
    invoiceId,
    format: 'pdf',
    ...(options?.copies ? { options: { copies: options.copies } } : {}),
  };
}

/** 费用事件是否允许编辑（未入账、未占用）。 */
export function feeEventEditable(event: Pick<FeeEvent, 'status' | 'billedInvoice'>): boolean {
  return event.status !== 'billed' && !event.billedInvoice;
}

export function feeEventSourceText(event: Pick<FeeEvent, 'sourceType'> & Partial<Pick<FeeEvent, 'eventNo'>>): string {
  return sourceTypeLabel(event.sourceType);
}

export function containerChargeEditable(charge: Pick<ContainerCharge, 'status' | 'invoice'>): boolean {
  return charge.status !== 'billed' && !charge.invoice;
}

export function isPublicTrial(snapshot: Pick<PublicSnapshot, 'invoiceNo' | 'statusLabel'>): boolean {
  return !snapshot.invoiceNo;
}
