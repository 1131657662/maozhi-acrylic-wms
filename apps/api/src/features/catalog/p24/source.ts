import { createHash } from 'node:crypto';
import type {
  CatalogFileOptions,
  CatalogNormalization,
  CatalogRuleColumns,
  CatalogSourceFieldValue,
  CatalogSourceKey,
} from '@wms/contracts';
import { RESERVED_SOURCE_FIELDS, SOURCE_FIELD_LABELS } from './constants.ts';

export interface RuleConfig {
  /** `whitespace_txt_v1` 仅作纯解析/旧兼容只读入口（DB 规则仅新建前三种）。 */
  format: 'xlsx_v1' | 'csv_v1' | 'delimited_txt_v1' | 'whitespace_txt_v1';
  fileOptions: CatalogFileOptions;
  columns: CatalogRuleColumns;
  weightUnit: 'kg' | 'g' | 't' | null;
  normalization: CatalogNormalization;
  sourceKey: CatalogSourceKey;
}

export interface SourceFieldColumn {
  fieldKey: string;
  label: string;
  column: number;
}

/** 规则列角色 → 来源字段（description/productName/productCode/model/batch/grade + 附加字段）。 */
export function sourceFieldColumns(columns: CatalogRuleColumns): SourceFieldColumn[] {
  const result: SourceFieldColumn[] = [];
  for (const fieldKey of RESERVED_SOURCE_FIELDS) {
    const column = columns[fieldKey];
    if (column !== null)
      result.push({ fieldKey, label: SOURCE_FIELD_LABELS[fieldKey] ?? fieldKey, column });
  }
  for (const attribute of columns.attributes)
    result.push({ fieldKey: attribute.fieldKey, label: attribute.label, column: attribute.column });
  return result;
}

/** 仅描述类字段按货主确认的空白规则处理；条码/编码/批号/等级保持原值。 */
export function normalizeSourceValue(
  fieldKey: string,
  value: string | null,
  normalization: CatalogNormalization,
): string | null {
  if (value === null) return null;
  if (fieldKey !== 'description' && fieldKey !== 'productName' && fieldKey !== 'model') return value;
  if (normalization.descriptionWhitespace === 'trim') return value.trim();
  if (normalization.descriptionWhitespace === 'collapse') return value.trim().replace(/\s+/g, ' ');
  return value;
}

export function normalizeSourceFields(
  fields: Record<string, string | null>,
  normalization: CatalogNormalization,
): Record<string, string | null> {
  const result: Record<string, string | null> = {};
  for (const [fieldKey, value] of Object.entries(fields)) result[fieldKey] = normalizeSourceValue(fieldKey, value, normalization);
  return result;
}

/**
 * 来源键摘要：结构化字段身份/边界/空值/空字符串，禁止分隔符拼接；键定义=字段列表+规范化版本。
 * 旧键定义变更产生新键，旧组键保留历史。
 */
export function sourceGroupKeyHash(
  sourceKey: CatalogSourceKey,
  normalization: CatalogNormalization,
  fields: Record<string, string | null>,
): string {
  const normalized = normalizeSourceFields(fields, normalization);
  const payload = [
    'p24-source-key-v1',
    sourceKey.keyVersion,
    normalization.descriptionWhitespace,
    sourceKey.fields.map((fieldKey) => [fieldKey, normalized[fieldKey] ?? null]),
  ];
  return createHash('sha256').update(JSON.stringify(payload)).digest('hex');
}

export function sourceKeyDefinitionJson(
  sourceKey: CatalogSourceKey,
  normalization: CatalogNormalization,
  fields: Record<string, string | null>,
): string {
  const normalized = normalizeSourceFields(fields, normalization);
  return JSON.stringify({
    keyVersion: sourceKey.keyVersion,
    normalization: normalization.descriptionWhitespace,
    fields: sourceKey.fields.map((fieldKey) => [fieldKey, normalized[fieldKey] ?? null]),
  });
}

export function sourceKeyDefinitionSha256(sourceKey: CatalogSourceKey, normalization: CatalogNormalization): string {
  return createHash('sha256')
    .update(JSON.stringify(['p24-source-key-def-v1', sourceKey.keyVersion, normalization.descriptionWhitespace, sourceKey.fields]))
    .digest('hex');
}

export function sourceSpecOf(fields: Record<string, string | null>): string | null {
  for (const key of ['description', 'productName', 'model']) {
    const value = fields[key];
    if (value !== null && value !== undefined && value !== '') return value;
  }
  return null;
}

/** 按规则列顺序输出结构化字段视图（含标签）；空值保留为 null 供模板/详情显示。 */
export function sourceFieldViews(
  columns: CatalogRuleColumns,
  fields: Record<string, string | null>,
): CatalogSourceFieldValue[] {
  return sourceFieldColumns(columns).map((item) => ({
    fieldKey: item.fieldKey,
    label: item.label,
    value: fields[item.fieldKey] ?? null,
  }));
}

export function sourceFieldLabel(columns: CatalogRuleColumns, fieldKey: string): string {
  return sourceFieldColumns(columns).find((item) => item.fieldKey === fieldKey)?.label ?? SOURCE_FIELD_LABELS[fieldKey] ?? fieldKey;
}
