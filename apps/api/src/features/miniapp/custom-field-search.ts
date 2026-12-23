/**
 * Phase 2a：只产出小程序端“本地行/候选过滤”的字段键白名单，不执行服务端 keyword/字段搜索。
 * 本地搜索白名单不依赖 custom_field_index 回填状态；Phase 2b 的服务端搜索在此之外另行实现。
 */
export interface MiniappSearchableDefinition {
  fieldKey: string;
  searchable: boolean;
  sortOrder: number;
}

/** 实际值必须可进入 strict raw-values 契约：非空字符串、有限数字（含 0）或布尔（含 false）。 */
export function hasMiniappCustomFieldValue(value: unknown): value is string | number | boolean {
  if (typeof value === 'string') return value.trim() !== '';
  if (typeof value === 'number') return Number.isFinite(value);
  return typeof value === 'boolean';
}

/** 字段定义已按显示顺序排序；只返回 active+searchable 且实际有值的 raw fieldKey。 */
export function searchableRawFieldKeys(
  definitions: readonly MiniappSearchableDefinition[],
  values: Readonly<Record<string, unknown>>,
  allowedKeys?: ReadonlySet<string>,
): string[] {
  return definitions
    .filter(
      (definition) =>
        definition.searchable &&
        (!allowedKeys || allowedKeys.has(definition.fieldKey)) &&
        hasMiniappCustomFieldValue(values[definition.fieldKey]),
    )
    .map((definition) => definition.fieldKey);
}
