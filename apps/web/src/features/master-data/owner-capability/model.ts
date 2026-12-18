import {
  OWNER_CAPABILITY_SCHEMA_VERSION,
  canonicalCapabilityJson,
  productFieldDefaults,
  productFieldLabels,
  productIdentityFieldKeys,
  productStructuredSearchFieldKeys,
  type CustomFieldItem,
  type LineMeasureMode,
  type OwnerCapabilityConfig,
  type OwnerCapabilityEffective,
  type OwnerCapabilityProductOverride,
  type OwnerCatalogConfig,
  type ProductBuiltinFieldKey,
} from '@wms/contracts';

export interface CapabilityFieldDraft {
  fieldKey: string;
  label: string;
  builtin: boolean;
  visible: boolean;
  required: boolean;
  searchable: boolean;
  exportable: boolean;
  sortOrder: number;
}

/** Web 编辑态：只保存可写字段，label/builtin 只用于渲染。 */
export interface CapabilityDraft {
  fields: CapabilityFieldDraft[];
  resultFields: string[];
  defaultMode: LineMeasureMode | null;
  allowedModes: LineMeasureMode[];
  productOverrides: OwnerCapabilityProductOverride[];
  defaultPickMode: 'scan' | 'manual' | null;
  catalog: OwnerCatalogConfig;
}

export type CapabilitySectionKey = 'product' | 'measure' | 'siteWork' | 'catalog';

export function buildDraft(effective: OwnerCapabilityEffective): CapabilityDraft {
  const fields = effective.fields.map((field) => ({
    fieldKey: field.fieldKey,
    label: field.label,
    builtin: field.builtin,
    visible: field.visible,
    required: field.required,
    searchable: field.searchable,
    exportable: field.exportable,
    sortOrder: field.sortOrder,
  }));
  const visible = new Set(fields.filter((field) => field.visible).map((field) => field.fieldKey));
  return {
    fields,
    resultFields: effective.search.resultFields.filter((key) => visible.has(key)),
    defaultMode: effective.measure.defaultMode,
    allowedModes: [...effective.measure.allowedModes],
    productOverrides: effective.measure.productOverrides.map((override) => ({
      ...override,
      allowedModes: [...override.allowedModes],
    })),
    defaultPickMode: effective.siteWork.defaultPickMode,
    catalog: {
      ...effective.catalog,
      columns: { ...effective.catalog.columns },
    },
  };
}

export function buildConfig(draft: CapabilityDraft): OwnerCapabilityConfig {
  return {
    schemaVersion: OWNER_CAPABILITY_SCHEMA_VERSION,
    product: {
      fields: draft.fields.map(({ label: _label, builtin: _builtin, ...field }) => field),
      search: { resultFields: draft.resultFields },
    },
    measure: {
      defaultMode: draft.defaultMode,
      allowedModes: [...draft.allowedModes],
      productOverrides: draft.productOverrides.map((override) => ({
        ...override,
        allowedModes: [...override.allowedModes],
      })),
    },
    siteWork: { defaultPickMode: draft.defaultPickMode },
    catalog: { ...draft.catalog, columns: { ...draft.catalog.columns } },
  };
}

/** 顺序调整后重排 sortOrder（10/20/…），只影响表单与选择器展示顺序。 */
export function moveField(fields: CapabilityFieldDraft[], index: number, direction: -1 | 1): CapabilityFieldDraft[] {
  const target = index + direction;
  if (target < 0 || target >= fields.length) return fields;
  const next = [...fields];
  [next[index], next[target]] = [next[target]!, next[index]!];
  return next.map((field, position) => ({ ...field, sortOrder: (position + 1) * 10 }));
}

export function changedSections(
  before: OwnerCapabilityConfig | null,
  after: CapabilityDraft,
): CapabilitySectionKey[] {
  const next = buildConfig(after);
  const sections: CapabilitySectionKey[] = ['product', 'measure', 'siteWork', 'catalog'];
  if (!before) return sections;
  return sections.filter(
    (section) => canonicalCapabilityJson(before[section]) !== canonicalCapabilityJson(next[section]),
  );
}

/** P23-12：草稿是否相对载入基线有未保存修改（用于关闭/Esc/遮罩/载入历史前的统一确认）。 */
export function isDraftDirty(baseline: OwnerCapabilityConfig | null, draft: CapabilityDraft | null): boolean {
  if (!baseline || !draft) return false;
  return canonicalCapabilityJson(baseline) !== canonicalCapabilityJson(buildConfig(draft));
}

/** 从历史版本配置重建编辑草稿（不依赖当前 effective；未列出的字段回落全局默认）。 */
export function draftFromConfig(config: OwnerCapabilityConfig, definitions: readonly CustomFieldItem[]): CapabilityDraft {
  const entries = new Map(config.product.fields.map((field) => [field.fieldKey, field]));
  const fields: CapabilityFieldDraft[] = productFieldDefaults.map((base) => {
    const entry = entries.get(base.fieldKey);
    return {
      fieldKey: base.fieldKey,
      label: productFieldLabels[base.fieldKey],
      builtin: true,
      visible: entry ? base.fieldKey === 'name' || base.fieldKey === 'model' || entry.visible : base.visible,
      required: entry ? base.required || entry.required : base.required,
      searchable: entry ? base.searchable && entry.searchable : base.searchable,
      exportable: entry ? base.exportable && entry.exportable : base.exportable,
      sortOrder: entry?.sortOrder ?? base.sortOrder,
    };
  });
  for (const definition of definitions) {
    if (!definition.active) continue;
    const entry = entries.get(`cf:${definition.fieldKey}`);
    fields.push({
      fieldKey: `cf:${definition.fieldKey}`,
      label: definition.label,
      builtin: false,
      visible: entry?.visible ?? true,
      required: definition.required || (entry?.required ?? false),
      // 未显式配置的自定义字段沿用全局定义（与后端 effective 的 `?? true` 对齐）；
      // 只有配置里显式 false 才关闭，避免“载入旧版本再保存”把筛选/导出列写没。
      searchable: definition.searchable && (entry?.searchable ?? true),
      exportable: definition.exportable && (entry?.exportable ?? true),
      sortOrder: entry?.sortOrder ?? definition.sortOrder,
    });
  }
  fields.sort((left, right) => left.sortOrder - right.sortOrder || left.fieldKey.localeCompare(right.fieldKey));
  const visible = new Set(fields.filter((field) => field.visible).map((field) => field.fieldKey));
  return {
    fields,
    resultFields: ['name', ...config.product.search.resultFields.filter((key) => key !== 'name')].filter((key) =>
      visible.has(key),
    ),
    defaultMode: config.measure.defaultMode,
    allowedModes: [...config.measure.allowedModes],
    productOverrides: config.measure.productOverrides.map((override) => ({
      ...override,
      allowedModes: [...override.allowedModes],
    })),
    defaultPickMode: config.siteWork.defaultPickMode,
    catalog: { ...config.catalog, columns: { ...config.catalog.columns } },
  };
}

export interface DraftIssue {
  path: string;
  reason: string;
}

/**
 * 客户端预检：与服务端「只收紧不放宽」同口径，提前在预览区给中文原因。
 * 服务端仍会重新校验；这里不替代 422。
 */
export function draftIssues(draft: CapabilityDraft, definitions: readonly CustomFieldItem[]): DraftIssue[] {
  const issues: DraftIssue[] = [];
  const byKey = new Map(definitions.map((definition) => [definition.fieldKey, definition]));
  for (const field of draft.fields) {
    const identity = productIdentityFieldKeys.includes(field.fieldKey as ProductBuiltinFieldKey);
    if (identity) {
      if (!field.visible || !field.required)
        issues.push({ path: field.fieldKey, reason: `「${field.label}」是商品身份项，必须可见且必填` });
      continue;
    }
    if (!field.visible && field.required)
      issues.push({ path: field.fieldKey, reason: `「${field.label}」隐藏时不能设为必填` });
    if (field.builtin) {
      if (field.searchable && !productStructuredSearchFieldKeys.includes(field.fieldKey as ProductBuiltinFieldKey))
        issues.push({ path: field.fieldKey, reason: `「${field.label}」是系统项，不能设为可搜索` });
      continue;
    }
    const definition = byKey.get(field.fieldKey.startsWith('cf:') ? field.fieldKey.slice(3) : '');
    if (!definition) {
      issues.push({ path: field.fieldKey, reason: `资料项「${field.label}」不存在或已停用` });
      continue;
    }
    if (definition.required && !field.required)
      issues.push({ path: field.fieldKey, reason: `「${field.label}」是全局必填项，不能取消必填` });
    if (!definition.searchable && field.searchable)
      issues.push({ path: field.fieldKey, reason: `「${field.label}」是全局不可搜索项，不能开启` });
    if (!definition.exportable && field.exportable)
      issues.push({ path: field.fieldKey, reason: `「${field.label}」是全局不可导出项，不能开启` });
  }
  const visible = new Map(draft.fields.map((field) => [field.fieldKey, field.visible]));
  if (draft.resultFields.length > 6) issues.push({ path: 'search', reason: '搜索结果最多 6 列' });
  if (!draft.resultFields.includes('name')) issues.push({ path: 'search', reason: '搜索结果第一列固定为品名' });
  for (const key of draft.resultFields) {
    if (!visible.get(key)) issues.push({ path: 'search', reason: `搜索结果「${key}」不可见` });
  }
  if (!draft.allowedModes.length) issues.push({ path: 'measure', reason: '至少允许一种计量方式' });
  if (draft.defaultMode && !draft.allowedModes.includes(draft.defaultMode))
    issues.push({ path: 'measure', reason: '默认计量方式必须在允许方式内' });
  for (const override of draft.productOverrides) {
    if (!override.allowedModes.length)
      issues.push({ path: 'measure', reason: '商品覆盖至少允许一种计量方式' });
    if (override.allowedModes.some((mode) => !draft.allowedModes.includes(mode)))
      issues.push({ path: 'measure', reason: '商品允许的计量方式不能超出货主允许范围' });
    if (override.defaultMode && !override.allowedModes.includes(override.defaultMode))
      issues.push({ path: 'measure', reason: '商品默认计量方式必须在商品允许方式内' });
  }
  const columns = draft.catalog.columns;
  const used = [columns.spec, columns.barcode, columns.weight];
  if (columns.productCode !== null) used.push(columns.productCode);
  if (new Set(used).size !== used.length) issues.push({ path: 'catalog', reason: '目录列位置不能重复' });
  return issues;
}

export const capabilitySectionLabels: Record<CapabilitySectionKey, string> = {
  product: '商品资料与搜索',
  measure: '计量默认与允许',
  siteWork: '现场作业默认',
  catalog: '条码目录配置',
};
