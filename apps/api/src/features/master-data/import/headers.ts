import type { MasterImportKind } from '@wms/contracts';
import { CUSTOM_FIELD_HEADER_PREFIX } from './constants.ts';

/** 模板/解析共用的列定义；界面只显示中文表头，不出现内部键。 */
export const PRODUCT_CORE_HEADERS = [
  '货主',
  '品名',
  '规格',
  '外部编码',
  '商品分类',
  '包装类型',
  '包装颜色',
  '扎带颜色',
  '单位',
  '备注',
] as const;
export const BATCH_CORE_HEADERS = ['货主', '品名', '规格', '批号', '生产日期', '产地', '备注'] as const;
export const CUSTOM_FIELD_HEADER = CUSTOM_FIELD_HEADER_PREFIX;
export const BATCH_LEVEL_HEADER = '等级';

// 与 P2-1 一致：界面用「商品分类」「扎带颜色」，旧模板别名仍可识别。
const HEADER_ALIASES: Record<string, string> = {
  货主名称: '货主',
  型号: '规格',
  名称: '品名',
  商品名称: '品名',
  分类: '商品分类',
  扣带颜色: '扎带颜色',
};

export function coreHeaders(kind: MasterImportKind): readonly string[] {
  return kind === 'products' ? PRODUCT_CORE_HEADERS : BATCH_CORE_HEADERS;
}

export function normalizeHeader(value: string): string {
  const text = value.replace(/\s/g, '');
  return HEADER_ALIASES[text] ?? text;
}

export function isCoreHeader(kind: MasterImportKind, header: string): boolean {
  return coreHeaders(kind).includes(header);
}

export function customFieldHeader(label: string): string {
  return `${CUSTOM_FIELD_HEADER_PREFIX}${label}`;
}

/** 返回自定义字段列的中文标签；不是自定义字段列返回 null。 */
export function customFieldLabel(header: string): string | null {
  return header.startsWith(CUSTOM_FIELD_HEADER_PREFIX) ? header.slice(CUSTOM_FIELD_HEADER_PREFIX.length).trim() : null;
}

/** 标签匹配忽略空白，避免模板标签里的空格导致重导不认列。 */
export function normalizedLabel(label: string): string {
  return label.replace(/\s/g, '');
}
