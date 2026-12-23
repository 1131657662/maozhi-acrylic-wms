import type { Database } from '../../db/mysql.ts';
import type { PrintAliasObjectType } from '@wms/contracts';

export interface DisplayAliases {
  warehouse: Map<string, string>;
  customer: Map<string, string>;
  product: Map<string, string>;
}
export async function loadDisplayAliases(db: Database, ownerCode: string): Promise<DisplayAliases> {
  const rows = await db.all(
    'SELECT object_type,object_code,alias FROM print_aliases WHERE owner_code=? AND enabled=1',
    [ownerCode],
  );
  const result: DisplayAliases = { warehouse: new Map(), customer: new Map(), product: new Map() };
  for (const row of rows) {
    const type = String(row.object_type) as PrintAliasObjectType;
    if (type in result) result[type].set(String(row.object_code), String(row.alias));
  }
  return result;
}

export function displayOf(
  aliases: DisplayAliases,
  type: PrintAliasObjectType,
  objectCode: string | null | undefined,
  fallback: string | null | undefined,
): string {
  const code = objectCode == null ? '' : String(objectCode);
  const alias = code ? aliases[type].get(code) : undefined;
  if (alias) return alias;
  return fallback == null || fallback === '' ? '—' : String(fallback);
}

export function textOrDash(value: unknown): string {
  if (value == null) return '—';
  const text = String(value);
  return text.trim() === '' ? '—' : text;
}

/** 克 → 吨（4 位小数，数值）。 */
export function tonnesOfGrams(grams: number): number {
  return Number((grams / 1_000_000).toFixed(4));
}

/** 克 → 千克（打印/报表 0.1kg 精度）。 */
export function kgOfGrams(grams: number): number {
  return Number((grams / 1000).toFixed(1));
}

/** 数据库吨小数字符串 → 数值（4 位）。 */
export function tonnesNumber(value: unknown): number {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? Number(parsed.toFixed(4)) : 0;
}

export function dateOnly(value: unknown): string {
  if (value == null) return '—';
  const text = String(value);
  return text.length >= 10 ? text.slice(0, 10) : text;
}

export function dateTimeText(value: unknown): string {
  if (value == null) return '—';
  const date = new Date(String(value).includes('T') ? String(value) : `${String(value).replace(' ', 'T')}Z`);
  if (Number.isNaN(date.getTime())) return textOrDash(value);
  return new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  })
    .format(date)
    .replaceAll('/', '-');
}

export async function ownerDisplay(db: Database, code: string): Promise<{ code: string; name: string; active: boolean }> {
  const row = await db.get('SELECT code,name,active FROM master_owners WHERE code=?', [code]);
  return {
    code,
    name: row?.name == null ? code : String(row.name),
    active: Number(row?.active) === 1,
  };
}

export const measureModeLabels: Record<string, string> = {
  package_tonne: '按包数和吨数登记',
  piece_weight: '按件重登记',
};
export const inboundBillTypeLabels: Record<string, string> = {
  purchase: '采购入库',
  return: '退货入库',
  other: '其他',
};
export const outboundBillTypeLabels: Record<string, string> = {
  sales: '销售出库',
  sample: '样品出库',
  return: '退货出库',
  other: '其他',
};
export const outboundStatusLabels: Record<string, string> = {
  open: '计划中',
  frozen: '扫码登记已结束，待确认',
  confirmed: '已出库',
  partially_shipped: '部分发货',
  short_closed: '已短关',
  voided: '已作废',
  cancelled: '已撤销确认',
};
export const inboundPostingLabels: Record<string, string> = {
  legacy: '历史单据',
  pending: '待确认',
  confirmed: '已入账',
  reversed: '已撤销',
  voided: '已作废',
};
export const statementStatusLabels: Record<string, string> = {
  original: '原版',
  correction: '更正版',
};
export const tripStatusLabels: Record<string, string> = {
  loading: '装车中',
  weight_pending: '待补重量',
  confirmed: '已确认',
  cancelled: '已取消',
};
