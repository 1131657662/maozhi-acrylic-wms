import type { CustomFieldDataType } from '@wms/contracts';
import { MASTER_IMPORT_MESSAGE_MAX } from './constants.ts';

/** 结果消息写库列宽 500；超长截断，保证约束不被长原因打破。 */
export function clip(text: string, max = MASTER_IMPORT_MESSAGE_MAX): string {
  return text.length > max ? text.slice(0, max) : text;
}

function dateText(value: Date): string {
  // Excel 日期是「无时区的日历日」；按本地日期分量取，避免时区换算错一天。
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, '0');
  const day = String(value.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/** ExcelJS 单元格 → 文本：普通值、富文本、公式结果、超链接与日期单元格都归一为字符串。 */
export function cellText(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (value instanceof Date) return dateText(value);
  if (typeof value === 'object') {
    const rich = value as {
      text?: string;
      result?: unknown;
      richText?: { text: string }[];
      hyperlink?: string;
      formula?: string;
    };
    if (typeof rich.text === 'string') return rich.text.trim();
    if (rich.richText) return rich.richText.map((part) => part.text).join('').trim();
    if (rich.result !== undefined) return cellText(rich.result);
    if (typeof rich.hyperlink === 'string') return rich.hyperlink.trim();
  }
  return String(value).trim();
}

export function isCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number) as [number, number, number];
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

/**
 * 自定义字段单元格 → 提交值：空白返回 undefined（交给必填校验），
 * 数字/日期/下拉保留文本（由 `validateCustomFieldValues` 统一校验并归一），布尔先识别常见写法。
 */
export function customFieldCellValue(
  dataType: CustomFieldDataType,
  text: string,
): string | number | boolean | undefined {
  if (text === '') return undefined;
  if (dataType !== 'boolean') return text;
  const value = text.trim().toLowerCase();
  if (['是', 'true', '1', 'yes'].includes(value)) return true;
  if (['否', 'false', '0', 'no'].includes(value)) return false;
  return text;
}

/** JSON 列读回（mysql2 可能返回对象或字符串）。 */
export function parseJson<T>(value: unknown): T | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'object') return value as T;
  if (typeof value !== 'string') return null;
  try {
    return JSON.parse(value) as T;
  } catch {
    return null;
  }
}
