import type { CustomFieldItem, CustomFieldsValue } from '@wms/contracts';
import { customFieldCopy } from './copy';

/** 空值判定与服务端一致：未提交、null、空串都算没值；布尔 false 是有效值。 */
export function isBlankCustomFieldValue(value: unknown): boolean {
  return value === undefined || value === null || (typeof value === 'string' && value.trim() === '');
}

/** 定义按 sort_order 升序（服务端已排过，前端再兜一次，避免多页拼接顺序漂移）。 */
export function sortCustomFieldDefinitions(items: readonly CustomFieldItem[]): CustomFieldItem[] {
  return [...items].sort((left, right) => left.sortOrder - right.sortOrder || left.label.localeCompare(right.label));
}

function numberText(value: string | number, decimalPlaces: number | null): string {
  const number = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(number)) return String(value);
  return number.toFixed(decimalPlaces ?? 0);
}

/**
 * 详情/历史展示：数字按 decimal_places 补零并带单位，日期原样 YYYY-MM-DD，
 * 布尔显示「是/否」，空值统一「—」（UX_STANDARDS 空值规则）。
 */
export function formatCustomFieldValue(definition: CustomFieldItem, value: unknown): string {
  if (isBlankCustomFieldValue(value)) return customFieldCopy.empty;
  switch (definition.dataType) {
    case 'number': {
      const text = numberText(value as string | number, definition.decimalPlaces);
      return definition.unit ? `${text} ${definition.unit}` : text;
    }
    case 'boolean':
      return value === true ? customFieldCopy.yes : customFieldCopy.no;
    default:
      return String(value);
  }
}

/**
 * 表单值 → 提交值：去掉空串/null/undefined（= 清空该字段），文本去首尾空白。
 * 有定义但全部留空时返回 `{}`（更新语义=清空启用字段），没有该对象时才返回 undefined（= 不改）。
 */
export function customFieldPayload(values: unknown): CustomFieldsValue | undefined {
  if (values === undefined || values === null) return undefined;
  if (typeof values !== 'object' || Array.isArray(values)) return undefined;
  const payload: CustomFieldsValue = {};
  for (const [fieldKey, value] of Object.entries(values as Record<string, unknown>)) {
    if (isBlankCustomFieldValue(value)) continue;
    payload[fieldKey] = typeof value === 'number' || typeof value === 'boolean' ? value : String(value).trim();
  }
  return payload;
}

/** 明细行是否有可展示的值（启用字段填空也算没有；停用字段有历史值才算）。 */
export function hasCustomFieldValue(
  definitions: readonly CustomFieldItem[],
  values: CustomFieldsValue | null | undefined,
): boolean {
  return definitions.some((definition) => !isBlankCustomFieldValue(values?.[definition.fieldKey]));
}

export interface ReadonlyCustomFieldEntry {
  definition: CustomFieldItem;
  value: unknown;
  /** 停用定义只作为历史值展示，不进新表单。 */
  inactive: boolean;
}

/**
 * 详情要展示的字段：启用字段全部展示（空值「—」），停用字段只在有历史值时展示。
 * 一个定义都没有时返回空数组，调用方据此不渲染整个区域。
 */
export function readonlyCustomFieldEntries(
  definitions: readonly CustomFieldItem[],
  values: CustomFieldsValue | null | undefined,
): ReadonlyCustomFieldEntry[] {
  const entries: ReadonlyCustomFieldEntry[] = [];
  for (const definition of sortCustomFieldDefinitions(definitions)) {
    const value = values?.[definition.fieldKey];
    if (!definition.active && isBlankCustomFieldValue(value)) continue;
    entries.push({ definition, value, inactive: !definition.active });
  }
  return entries;
}
