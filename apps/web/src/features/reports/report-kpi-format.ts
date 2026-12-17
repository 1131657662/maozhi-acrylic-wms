import { tonnes } from '@wms/contracts';

const isMissing = (value: unknown): value is null | undefined | '' =>
  value === null || value === undefined || value === '';

function numeric(value: number | string | null | undefined): number | null {
  if (isMissing(value)) return null;
  const parsed = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

/** 包/件/单等计数：整数；未知保持「—」，真实零显示 0。 */
export function formatInteger(value: number | string | null | undefined): string {
  const parsed = numeric(value);
  return parsed === null ? '—' : Math.trunc(parsed).toLocaleString('zh-CN');
}

export function kpiCountText(value: number | null | undefined): string {
  return formatInteger(value);
}

/** 克→吨：展示固定 4 位小数。 */
export function formatTonnesGrams(value: number | null | undefined): string {
  const parsed = numeric(value);
  return parsed === null ? '—' : tonnes(parsed);
}

/** 已为吨的值/字符串：展示固定 4 位小数（全精度计算，仅最终展示舍入）。 */
export function formatTonnesText(value: number | string | null | undefined): string {
  const parsed = numeric(value);
  return parsed === null ? '—' : parsed.toFixed(4);
}

export function kpiGramsValue(value: number | null | undefined): string {
  return formatTonnesGrams(value);
}

/** R08：主值带单位「吨」；未知保持「—」，不补 0。 */
export function kpiGramsWithUnit(value: number | null | undefined): string {
  const text = formatTonnesGrams(value);
  return text === '—' ? text : `${text} 吨`;
}

/** P20-27/N12：周转次数固定 4 位小数（全精度值仅最终展示格式化）。 */
export function formatTurnoverCount(value: number | string | null | undefined): string {
  const parsed = numeric(value);
  return parsed === null ? '—' : parsed.toFixed(4);
}

/** P20-27/N12：周转天数固定 1 位小数。 */
export function formatTurnoverDays(value: number | string | null | undefined): string {
  const parsed = numeric(value);
  return parsed === null ? '—' : parsed.toFixed(1);
}

/** P20-27/N12：比率（0..1）展示为 1 位小数百分比；未知不写 0%。 */
export function formatPercentRatio(value: number | string | null | undefined): string {
  const parsed = numeric(value);
  return parsed === null ? '—' : `${(parsed * 100).toFixed(1)}%`;
}

/** P20-27/N12：已是百分比文本/数值（如 API 的 "36.36%"）展示为 1 位小数百分比。 */
export function formatPercentText(value: number | string | null | undefined): string {
  if (isMissing(value)) return '—';
  const text = typeof value === 'string' ? value.trim() : value;
  if (typeof text === 'string') {
    if (text === '—') return '—';
    if (text.endsWith('%')) {
      const parsed = numeric(text.slice(0, -1));
      return parsed === null ? '—' : `${parsed.toFixed(1)}%`;
    }
  }
  const parsed = numeric(text);
  return parsed === null ? '—' : `${parsed.toFixed(1)}%`;
}

/** P20-27/N12：单件重量（来源为克整数）展示为 1 位小数 kg（仅数值，单位在表头/标签）。 */
export function formatKgGrams(value: number | string | null | undefined): string {
  const parsed = numeric(value);
  return parsed === null ? '—' : (parsed / 1000).toFixed(1);
}

/** P20 V09/F-04：报表详情前后值统一吨主包副（吨 4 位、包/件整数，未知保留）。 */
export function formatReportQuantity(
  packages: number | null,
  grams: number | null,
  unit: '包' | '件',
): string {
  if (packages === null && grams === null) return '—';
  const tonnesText = grams === null ? '—' : `${tonnes(grams)} 吨`;
  const packagesText = packages === null ? '—' : `${packages} ${unit}`;
  return `${tonnesText} / ${packagesText}`;
}

/** P20 V09/F-04：本次变动吨主包副，吨 4 位/包整数，正负号同时保留。 */
export function formatReportDelta(
  packagesDelta: number,
  gramsDelta: number,
  unit: '包' | '件',
): string {
  const gramsText = `${gramsDelta > 0 ? '+' : ''}${tonnes(gramsDelta)} 吨`;
  const packagesText = `${packagesDelta > 0 ? '+' : ''}${packagesDelta} ${unit}`;
  return `${gramsText} / ${packagesText}`;
}

/** P20-27/N12：由截止库存与不可归龄克数按全精度计算可归龄覆盖率，最后展示 1 位小数百分比。 */
export function formatCoverageGrams(
  closingGrams: number | string | null | undefined,
  unagedGrams: number | string | null | undefined,
): string {
  const closing = numeric(closingGrams);
  const unaged = numeric(unagedGrams);
  if (closing === null || closing <= 0 || unaged === null) return '—';
  return formatPercentRatio((closing - unaged) / closing);
}

/** P20-27/N12：由超 90 天克数与截止库存按全精度计算占比，最后展示 1 位小数百分比。 */
export function formatOver90Grams(
  over90Grams: number | string | null | undefined,
  closingGrams: number | string | null | undefined,
): string {
  const older = numeric(over90Grams);
  const closing = numeric(closingGrams);
  if (older === null || closing === null || closing <= 0) return '—';
  return formatPercentRatio(older / closing);
}

/** R08：入库/出库卡副标题同时显示单、包；未知不补 0。 */
export function detailQuantityDetail(
  documents: number | null | undefined,
  packages: number | null | undefined,
): string {
  return `${kpiCountText(documents)} 单 · ${kpiCountText(packages)} 包`;
}

/** N17/A7：KPI 链接可访问名含指标名/单位/范围与查看动作，不只读数值。 */
export function kpiLinkLabel(name: string, value: string, action: string): string {
  return `${name} ${value}，${action}`;
}

/**
 * P20-27/N12：报表表格里需要统一精度/单位的字段（仍保留 listCellText 的其余中文映射）。
 * 表格未知沿用 listCellText 的「-」；返回 undefined 表示走原 listCellText。
 */
export function reportSpecialCellText(fieldKey: string, value: unknown): string | undefined {
  const tableUnknown = (text: string) => (text === '—' ? '-' : text);
  switch (fieldKey) {
    case 'turns':
      return tableUnknown(formatTurnoverCount(value as number | string | null | undefined));
    case 'turnoverDays':
      return tableUnknown(formatTurnoverDays(value as number | string | null | undefined));
    case 'averageInventory':
      return tableUnknown(formatTonnesText(value as number | string | null | undefined));
    case 'coverage':
      return tableUnknown(formatPercentText(value as number | string | null | undefined));
    case 'pieceWeightGrams':
      return tableUnknown(formatKgGrams(value as number | string | null | undefined));
    default:
      return undefined;
  }
}

/** 表格渲染入口：coverage 用同行的截止/不可归龄克数全精度重算，避免沿用 API 2 位字符串。 */
export function reportSpecialRecordText(fieldKey: string, record: Record<string, unknown>): string | undefined {
  if (fieldKey !== 'coverage') return reportSpecialCellText(fieldKey, record[fieldKey]);
  const tableUnknown = (text: string) => (text === '—' ? '-' : text);
  const closing = numeric(record.closingGrams as number | string | null | undefined);
  const unaged = numeric(record.unagedGrams as number | string | null | undefined);
  if (closing !== null && unaged !== null) return tableUnknown(formatCoverageGrams(closing, unaged));
  return reportSpecialCellText('coverage', record.coverage);
}
