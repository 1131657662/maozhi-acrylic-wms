import { snapshotText } from './snapshots.ts';
import type { ExportKind } from './export-kind.ts';
import type { ReportKind } from './report-kind.ts';
import { reportFields } from './report-fields.ts';
import { businessLabels } from './business-labels.ts';
import { billTypeText, documentExtraCopy } from './document-types.ts';
import { webStockQuantitySchema } from './web-list.ts';
import { publicReportText } from './report-interactions.ts';
import { displayProductCode } from './product-code.ts';
import { outboundTripBriefSchema, outboundTripFieldText } from './outbound-trips.ts';

export const stockBalanceCopy = {
  pending: '待发',
  available: '可发',
  shortage: '待发超过在库',
  packages: '包',
  tonnes: '吨',
} as const;

export const WEB_LIST_PAGE_SIZES = [20, 50, 100, 200] as const;
export const WEB_LIST_DEFAULT_PAGE_SIZE = 50;
export const WEB_LIST_VIEW_SCHEMA_VERSION = 1;

const states = new Map([
  ['open', { text: '待扫码', color: 'processing' }],
  ['frozen', { text: '已扫码，待确认', color: 'warning' }],
  ['confirmed', { text: '已出库', color: 'success' }],
  ['partially_shipped', { text: '部分发货', color: 'processing' }],
  ['short_closed', { text: '已短关', color: 'default' }],
  ['audited', { text: '历史单据', color: 'default' }],
  ['submit', { text: '历史单据', color: 'default' }],
  ['cancelled', { text: '已撤销', color: 'default' }],
  ['voided', { text: '已作废（未入账）', color: 'default' }],
]);
export function knownStatus(status: string | null, kind: 'inbound' | 'outbound') {
  if (kind === 'outbound' && status === 'open') return { text: '计划中', color: 'processing' };
  if (kind === 'inbound' && status === 'pending') return { text: '待入库确认', color: 'warning' };
  return status === null ? undefined : states.get(status);
}
export function statusText(status: string | null, kind: 'inbound' | 'outbound'): string {
  const known = knownStatus(status, kind);
  if (known) return kind === 'inbound' && status === 'confirmed' ? '已入账' : known.text;
  return status === null || status === '' ? '—' : '未识别';
}
export const postingText = {
  legacy: '历史记录',
  pending: '待确认入账',
  confirmed: '已确认入账',
  reversed: '已撤销',
  voided: '已作废（未入账）',
};
const formatter = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Shanghai',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});
export function listTime(iso: string): string {
  return formatter.format(new Date(iso));
}
export interface ListField {
  key: string;
  label: string;
  width: number;
  type: 'text' | 'integer' | 'tonnes' | 'kilograms' | 'date';
  total?: false;
  defaultHidden?: boolean;
}
const f = (key: string, label: string, type: ListField['type'] = 'text', width = 24): ListField => ({
  key,
  label,
  type,
  width,
});
/**
 * 报表页按 `ReportKind` 取列；导出按 `ExportKind` 取列。
 * `report-monthly` 已下线，仅为 apps/web 遗留类型分支保留列别名（等同收发存汇总）。
 */
export const listFields: Record<ExportKind | ReportKind, ListField[]> = {
  ...reportFields,
  'report-monthly': reportFields['report-stock-summary'],
  inbound: [
    f('receiptNo', '入库单号'),
    f('effectiveBusinessDate', '业务日期'),
    f('billType', documentExtraCopy.billType),
    f('packages', '包数', 'integer', 12),
    f('weightGrams', '总重量（吨）', 'tonnes', 18),
    f('status', '原始状态', 'text', 30),
    f('postingState', '入账状态'),
    f('products', '商品明细', 'text', 48),
    { ...f('productModels', '商品型号'), defaultHidden: true },
    f('ownerName', '货主'),
    ...[f('deliveryName', '送货人'), f('deliveryPhone', '送货电话'), f('deliveryAddress', '送货地址')].map((field) => ({
      ...field,
      defaultHidden: true,
    })),
    f('warehouseName', '仓库'),
    f('deliveryNo', '随货单号'),
    f('vehicleNo', '车号'),
    f('containerNo', '柜号'),
    f('createdAt', '登记时间', 'date', 24),
    f('createdBy', '登记人'),
  ],
  outbound: [
    f('orderNo', '出库单号'),
    f('effectiveBusinessDate', '业务日期'),
    f('billType', documentExtraCopy.billType),
    ...[f('products', '商品明细'), f('productModels', '商品型号')].map((field) => ({ ...field, defaultHidden: true })),
    f('plannedPackages', '计划包数', 'integer', 14),
    f('plannedWeightGrams', '计划重量（吨）', 'tonnes', 20),
    f('actualPackages', '实发包数', 'integer', 14),
    f('actualWeightGrams', '实发重量（吨）', 'tonnes', 20),
    f('remainingPackages', '待发包数', 'integer', 14),
    f('remainingWeightGrams', '待发重量（吨）', 'tonnes', 20),
    f('createdBy', '建单人'),
    f('status', '状态', 'text', 30),
    f('ownerName', '货主'),
    f('customerName', '客户'),
    ...[f('shipToName', '收货人'), f('shipToPhone', '收货电话'), f('shipToAddress', '收货地址')].map((field) => ({
      ...field,
      defaultHidden: true,
    })),
    f('warehouseName', '仓库'),
    f('vehicleNo', '车号'),
    f('containerNo', '柜号'),
    f('createdAt', '建单时间', 'date', 24),
  ],
  stock: [
    f('warehouseName', '仓库'),
    f('productName', '商品名称', 'text', 48),
    f('productModel', '商品规格'),
    f('ownerName', '货主'),
    f('packages', '库存包数', 'integer', 14),
    f('weightGrams', '库存重量（吨）', 'tonnes', 20),
    f('pending', stockBalanceCopy.pending, 'text', 32),
    f('available', stockBalanceCopy.available, 'text', 32),
    f('agingOver90Grams', '超 90 天吨数（吨）', 'tonnes', 20),
    f('unagingGrams', '不可归龄吨数（吨）', 'tonnes', 20),
    f('lastMovementAt', '最近变动', 'date', 24),
    f('warehouseCode', '仓库编码', 'text', 32),
    f('productCode', '商品编码'),
  ],
  audit: [
    f('createdAt', '时间', 'date', 24),
    f('action', '类型'),
    f('objectLabel', '对象', 'text', 40),
    f('summary', '变更摘要', 'text', 60),
    f('channel', '渠道'),
    f('result', '结果'),
    { ...f('actor', '操作人'), defaultHidden: true },
  ],
  'stock-journal': [
    f('createdAt', '时间', 'date', 24),
    f('typeLabel', '业务类型'),
    f('directionLabel', '方向'),
    f('warehouseName', '仓库'),
    f('productName', '商品名称', 'text', 40),
    f('ownerName', '货主'),
    f('inventoryLayerLabel', '库存层'),
    f('sourceNo', '来源单号'),
    f('packagesDelta', '变动（包）', 'integer', 14),
    f('gramsDelta', '变动（吨）', 'tonnes', 18),
    { ...f('beforePackages', '变动前（包）', 'integer', 14), total: false },
    { ...f('beforeGrams', '变动前（吨）', 'tonnes', 18), total: false },
    { ...f('afterPackages', '变动后（包）', 'integer', 14), total: false },
    { ...f('afterGrams', '变动后（吨）', 'tonnes', 18), total: false },
    f('checkState', '完整性'),
  ],
};
export function matchedLineFields(kind: 'inbound' | 'outbound'): ListField[] {
  return [
    f(kind === 'inbound' ? 'receiptNo' : 'orderNo', kind === 'inbound' ? '入库单号' : '出库单号', 'text', 24),
    f('productCode', '商品编码', 'text', 24),
    f('productName', '商品名称', 'text', 32),
    f('packages', '包数', 'integer', 12),
    f('weightGrams', '重量（吨）', 'tonnes', 18),
  ];
}
/**
 * P3-3b2b-2：库存列表 `layer=all` 的数量列是两层合计，导出表头必须标明「合计」；
 * `layer=aggregate` 保持改造前单层列名。
 */
export function stockListFields(layer: 'all' | 'aggregate' = 'all'): ListField[] {
  if (layer === 'aggregate') return listFields.stock;
  const labels: Record<string, string> = {
    packages: '库存包数（合计）',
    weightGrams: '库存重量（吨，合计）',
    pending: `${stockBalanceCopy.pending}（合计）`,
    available: `${stockBalanceCopy.available}（合计）`,
  };
  return listFields.stock.map((field) =>
    labels[field.key] ? { ...field, label: labels[field.key]! } : field,
  );
}
export function listCellText(kind: ExportKind | ReportKind, field: ListField, row: Record<string, unknown>): string {
  const value = row[field.key];
  // P2-1：商品编码可能是内部 UUID；列表与导出（含 XLSX）按占位符处理，历史人工编码保留。
  if (field.key === 'productCode') return displayProductCode(value == null ? null : String(value), '-');
  // P21：出库车号/柜号单元格按有效趟次生成完整对应文本（单趟无前缀、多趟逐趟第N趟、空值 —；
  // 无有效趟回退表头值）。行字段仍为表头计划/当前值，展示/导出统一由此派生。
  if (kind === 'outbound' && (field.key === 'vehicleNo' || field.key === 'containerNo')) {
    const parsed = outboundTripBriefSchema.array().safeParse(row.trips);
    return outboundTripFieldText(
      parsed.success ? parsed.data : [],
      value == null ? null : String(value),
      field.key,
    );
  }
  // P21：入库柜号空值统一 —（其他字段继续按既有 - 规则）。
  if (kind === 'inbound' && field.key === 'containerNo') {
    if (value == null) return '—';
    const text = String(value);
    return text.trim() ? text : '—';
  }
  if (kind === 'outbound' && field.key === 'createdBy') return value ? String(value) : '未记录';
  if (
    kind === 'outbound' &&
    field.key === 'status' &&
    row.historyReadOnly &&
    !['audited', 'submit'].includes(String(value))
  )
    return statusText(String(value), 'outbound') + '（历史只读）';
  if (kind === 'stock' && ['pending', 'available'].includes(field.key)) {
    const quantity = webStockQuantitySchema.parse(value);
    return `${quantity.packages} ${stockBalanceCopy.packages} / ${(quantity.weightGrams / 1_000_000).toFixed(4)} ${stockBalanceCopy.tonnes}`;
  }
  // 库存导出：超 90 天吨数由同快照的五档库龄派生，取服务端 agingBuckets，不在前端重算库存合计。
  if (kind === 'stock' && field.key === 'agingOver90Grams') {
    const buckets = Array.isArray(row.agingBuckets) ? row.agingBuckets : [];
    const grams = Number(buckets[3] ?? 0) + Number(buckets[4] ?? 0);
    return (grams / 1_000_000).toFixed(4);
  }
  if (kind.startsWith('report-') && field.key === 'source')
    return ['erp-product', 'inventory-eligible'].includes(String(value)) ? '库存商品' : businessLabels.unknown;
  if (kind.startsWith('report-') && field.key === 'billType')
    return value && /^[\p{Script=Han}]+$/u.test(String(value)) ? String(value) : businessLabels.unknown;
  // P9 §0.3：明细无来源单据时显示「未关联原单」，不得留空；导出与屏幕使用同一文案。
  if (kind === 'report-details' && field.key === 'orderNo' && (value == null || value === ''))
    return '未关联原单';
  if (field.key === 'status' && !kind.startsWith('report-'))
    return statusText(value == null ? null : String(value), kind === 'inbound' ? 'inbound' : 'outbound');
  if (field.key === 'billType' && (kind === 'inbound' || kind === 'outbound'))
    return billTypeText(kind, value == null ? null : String(value));
  if (
    ['inbound', 'outbound'].includes(kind) &&
    [
      'ownerName',
      'customerName',
      'warehouseName',
      'shipToName',
      'shipToPhone',
      'shipToAddress',
      'deliveryName',
      'deliveryPhone',
      'deliveryAddress',
    ].includes(field.key)
  )
    return snapshotText(value == null ? null : String(value));
  if (value == null || value === '') return '-';
  if (field.key === 'reasons') return publicReportText(Array.isArray(value) ? value.join('；') || '-' : String(value));
  if (field.key === 'postingState') return postingText[value as keyof typeof postingText] ?? '未识别';
  if (['products', 'productModels'].includes(field.key))
    return Array.isArray(value) ? value.join('；') || '无有效明细' : '';
  if (kind === 'stock' && field.key === 'warehouseCode') return String(value);
  if (field.type === 'date') return listTime(String(value));
  if (field.type === 'tonnes') return (Number(value) / 1_000_000).toFixed(4);
  // P20-27/N12：具体单件重量（pieceWeightGrams）展示 1 位小数 kg；其它 kilograms 字段仍 3 位，不泛化。
  if (field.type === 'kilograms')
    return field.key === 'pieceWeightGrams'
      ? (Number(value) / 1000).toFixed(1)
      : (Number(value) / 1000).toFixed(3);
  return kind.startsWith('report-') ? publicReportText(String(value)) : String(value);
}
