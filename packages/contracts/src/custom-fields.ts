import { z } from 'zod';

/**
 * 自定义字段定义（P2-3，`P2_SPEC` §3.4、`MULTI_OWNER_SPEC` §12）。
 *
 * 本批只维护「字段定义」：7 类固定对象上的键/标签/类型/单位/小数位/必填/可搜索/可导出/下拉/排序/启停。
 * 不落字段值、不建 `custom_field_index`、不做动态表单（P2-4/P2-5），也不按货主拆字段集。
 */
export const customFieldObjectTypes = [
  'inbound_header',
  'inbound_line',
  'outbound_header',
  'outbound_line',
  'product',
  'batch',
  'owner',
] as const;
export const customFieldObjectTypeSchema = z.enum(customFieldObjectTypes);
export type CustomFieldObjectType = z.infer<typeof customFieldObjectTypeSchema>;
export const customFieldObjectTypeLabels: Record<CustomFieldObjectType, string> = {
  inbound_header: '入库主表',
  inbound_line: '入库明细',
  outbound_header: '出库主表',
  outbound_line: '出库明细',
  product: '商品',
  batch: '批次',
  owner: '货主',
};

export const customFieldDataTypes = ['text', 'number', 'date', 'select', 'boolean'] as const;
export const customFieldDataTypeSchema = z.enum(customFieldDataTypes);
export type CustomFieldDataType = z.infer<typeof customFieldDataTypeSchema>;
export const customFieldDataTypeLabels: Record<CustomFieldDataType, string> = {
  text: '文本',
  number: '数字',
  date: '日期',
  select: '下拉',
  boolean: '布尔',
};

/** 字段键：小写字母开头，2–40 位小写字母/数字/下划线；创建后不可改（P2_SPEC §3.4）。 */
export const CUSTOM_FIELD_KEY_PATTERN = /^[a-z][a-z0-9_]{1,39}$/;
export const CUSTOM_FIELD_DECIMAL_PLACES_MAX = 6;
export const CUSTOM_FIELD_OPTION_MAX_LENGTH = 50;
export const CUSTOM_FIELD_OPTIONS_MAX = 200;
/** 文本字段值上限；定义里不单独配置，统一按此截断校验（P2-4）。 */
export const CUSTOM_FIELD_VALUE_TEXT_MAX = 500;
/** R1-14：请求侧自定义字段定界（只约束新请求，不改已存数据/不回填/不截断历史值）。 */
export const CUSTOM_FIELDS_INPUT_LIMITS = {
  maxKeys: 200,
  maxSerializedBytes: 64 * 1024,
  keyPattern: CUSTOM_FIELD_KEY_PATTERN,
  maxTextLength: CUSTOM_FIELD_VALUE_TEXT_MAX,
} as const;
/** 日期字段值固定 `YYYY-MM-DD`（P2-4）。 */
export const CUSTOM_FIELD_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
export const CUSTOM_FIELD_SORT_ORDER_MIN = -9999;
export const CUSTOM_FIELD_SORT_ORDER_MAX = 999999;

const optionalText = (max: number) => z.string().trim().max(max).nullable().optional();
const customFieldKeySchema = z.string().regex(CUSTOM_FIELD_KEY_PATTERN);
const customFieldLabelSchema = z.string().trim().min(1).max(20);
const customFieldOptionSchema = z.string().trim().min(1).max(CUSTOM_FIELD_OPTION_MAX_LENGTH);
const customFieldOptionsSchema = z.array(customFieldOptionSchema).max(CUSTOM_FIELD_OPTIONS_MAX);
const decimalPlacesSchema = z.number().int().min(0).max(CUSTOM_FIELD_DECIMAL_PLACES_MAX);
const sortOrderSchema = z.number().int().min(CUSTOM_FIELD_SORT_ORDER_MIN).max(CUSTOM_FIELD_SORT_ORDER_MAX);

/** 列表/详情返回的定义；`options` 是下拉选项数组（非下拉为 `[]`），内部 `options_json` 不出接口。 */
export const customFieldItemSchema = z.object({
  id: z.uuid(),
  objectType: customFieldObjectTypeSchema,
  fieldKey: z.string().min(1).max(40),
  label: z.string().min(1).max(20),
  dataType: customFieldDataTypeSchema,
  unit: z.string().max(16).nullable(),
  decimalPlaces: z.number().int().min(0).max(CUSTOM_FIELD_DECIMAL_PLACES_MAX).nullable(),
  required: z.boolean(),
  searchable: z.boolean(),
  exportable: z.boolean(),
  options: z.array(customFieldOptionSchema),
  sortOrder: z.number().int(),
  active: z.boolean(),
  description: z.string().max(200).nullable(),
  updatedAt: z.iso.datetime(),
});
export type CustomFieldItem = z.infer<typeof customFieldItemSchema>;

export const customFieldPageSchema = z.object({
  items: z.array(customFieldItemSchema),
  total: z.number().int().nonnegative(),
  page: z.number().int().positive(),
  pageSize: z.number().int().positive(),
});
export type CustomFieldPage = z.infer<typeof customFieldPageSchema>;

/** 筛选：对象类型（7 类）、数据类型、状态、关键字（标签/字段键）。 */
export const customFieldListQuerySchema = z.strictObject({
  page: z.coerce.number().int().min(1).max(1_000_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(20),
  objectType: customFieldObjectTypeSchema.optional(),
  dataType: customFieldDataTypeSchema.optional(),
  status: z.enum(['all', 'active', 'inactive']).default('all'),
  keyword: z.string().trim().max(200).default(''),
});
export type CustomFieldListQuery = z.infer<typeof customFieldListQuerySchema>;

/**
 * 新建定义。`objectType`/`fieldKey`/`dataType` 都必填；语义校验（unit/decimal 仅 number、
 * 下拉至少 1 项、非下拉不得带 options）在服务端按最终值统一检查，返回中文 422。
 */
export const createCustomFieldSchema = z.strictObject({
  objectType: customFieldObjectTypeSchema,
  fieldKey: customFieldKeySchema,
  label: customFieldLabelSchema,
  dataType: customFieldDataTypeSchema,
  unit: optionalText(16),
  decimalPlaces: decimalPlacesSchema.nullable().optional(),
  required: z.boolean().optional(),
  searchable: z.boolean().optional(),
  exportable: z.boolean().optional(),
  options: customFieldOptionsSchema.optional(),
  sortOrder: sortOrderSchema.optional(),
  active: z.boolean().optional(),
  description: optionalText(200),
});
export type CreateCustomFieldInput = z.infer<typeof createCustomFieldSchema>;

/**
 * 编辑定义。身份三件套（objectType/fieldKey/dataType）可显式传入以支持「改了就 422」；
 * 传相同值合法。停用只改 `active`，不提供物理删除。
 */
export const updateCustomFieldSchema = z
  .strictObject({
    objectType: customFieldObjectTypeSchema.optional(),
    fieldKey: customFieldKeySchema.optional(),
    label: customFieldLabelSchema.optional(),
    dataType: customFieldDataTypeSchema.optional(),
    unit: optionalText(16),
    decimalPlaces: decimalPlacesSchema.nullable().optional(),
    required: z.boolean().optional(),
    searchable: z.boolean().optional(),
    exportable: z.boolean().optional(),
    options: customFieldOptionsSchema.optional(),
    sortOrder: sortOrderSchema.optional(),
    active: z.boolean().optional(),
    description: optionalText(200),
  })
  .refine((input) => Object.keys(input).length > 0, '至少提供一个修改字段');
export type UpdateCustomFieldInput = z.infer<typeof updateCustomFieldSchema>;

/**
 * 自定义字段值（P2-4）：对象表 `custom_fields` 列存 `{fieldKey: value}`；文本/日期/下拉存字符串、
 * 数字存 number、布尔存 boolean。读取时空值归一为 `{}`，写入时无值存 NULL。
 */
const customFieldValueSchema = z.union([z.string(), z.number().finite(), z.boolean()]);
export const customFieldsValueSchema = z
  .record(z.string().min(1).max(40), customFieldValueSchema)
  .default({});
export type CustomFieldsValue = z.infer<typeof customFieldsValueSchema>;
/**
 * 请求体字段：可传 null/省略表示不改（更新）或不填（新建）。
 * R1-14 定界：键格式同字段定义；每对象 ≤200 键、JSON 序列化 UTF-8 字节 ≤64KiB、字符串值 ≤500 码元。
 */
export const customFieldsInputSchema = z
  .record(
    z.string().regex(CUSTOM_FIELD_KEY_PATTERN),
    z.union([z.string().max(CUSTOM_FIELD_VALUE_TEXT_MAX), z.number().finite(), z.boolean()]),
  )
  .superRefine((value, context) => {
    if (Object.keys(value).length > CUSTOM_FIELDS_INPUT_LIMITS.maxKeys)
      context.addIssue({
        code: 'custom',
        message: `自定义字段最多填写 ${CUSTOM_FIELDS_INPUT_LIMITS.maxKeys} 项`,
      });
    const serialized = new TextEncoder().encode(JSON.stringify(value)).length;
    if (serialized > CUSTOM_FIELDS_INPUT_LIMITS.maxSerializedBytes)
      context.addIssue({
        code: 'custom',
        message: '自定义字段提交内容过大，请精简后重试',
      });
  })
  .nullable()
  .optional();

/** 校验只需要定义里的值语义，不关心 id/updatedAt 等元数据（便于前后端共用）。 */
export interface CustomFieldValueDefinition {
  fieldKey: string;
  label: string;
  dataType: CustomFieldDataType;
  unit: string | null;
  decimalPlaces: number | null;
  required: boolean;
  active: boolean;
  options: string[];
}

export interface CustomFieldValueIssue {
  fieldKey: string;
  message: string;
}

function isBlank(value: unknown): boolean {
  return value === undefined || value === null || (typeof value === 'string' && value.trim() === '');
}

function isCalendarDate(value: string): boolean {
  if (!CUSTOM_FIELD_DATE_PATTERN.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number) as [number, number, number];
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  );
}

type NormalizedValue = { ok: true; value: string | number | boolean } | { ok: false; message: string };

/** 按字段定义归一化单个值；错误信息是业务中文，前后端一致展示（P2_SPEC §3.5）。 */
function normalizeValue(definition: CustomFieldValueDefinition, raw: unknown): NormalizedValue {
  switch (definition.dataType) {
    case 'text': {
      if (typeof raw !== 'string') return { ok: false, message: `「${definition.label}」必须是文本` };
      const text = raw.trim();
      if (text.length > CUSTOM_FIELD_VALUE_TEXT_MAX)
        return { ok: false, message: `「${definition.label}」最多 ${CUSTOM_FIELD_VALUE_TEXT_MAX} 个字符` };
      return { ok: true, value: text };
    }
    case 'number': {
      const number =
        typeof raw === 'number'
          ? raw
          : typeof raw === 'string' && /^-?\d+(?:\.\d+)?$/.test(raw.trim())
            ? Number(raw.trim())
            : Number.NaN;
      if (!Number.isFinite(number)) return { ok: false, message: `「${definition.label}」必须是数字` };
      if (!Number.isSafeInteger(Math.trunc(number)))
        return { ok: false, message: `「${definition.label}」超出可保存的数值范围` };
      const decimalPlaces = definition.decimalPlaces ?? 0;
      if (Number(number.toFixed(decimalPlaces)) !== number)
        return {
          ok: false,
          message:
            decimalPlaces === 0
              ? `「${definition.label}」必须是整数`
              : `「${definition.label}」最多保留 ${decimalPlaces} 位小数`,
        };
      return { ok: true, value: number };
    }
    case 'date': {
      if (typeof raw !== 'string' || !isCalendarDate(raw.trim()))
        return { ok: false, message: `「${definition.label}」必须是有效日期（YYYY-MM-DD）` };
      return { ok: true, value: raw.trim() };
    }
    case 'select': {
      if (typeof raw !== 'string') return { ok: false, message: `「${definition.label}」必须是文本选项` };
      const option = raw.trim();
      if (!definition.options.includes(option))
        return {
          ok: false,
          message: `「${definition.label}」只能选择：${definition.options.join('、')}`,
        };
      return { ok: true, value: option };
    }
    case 'boolean': {
      if (typeof raw !== 'boolean') return { ok: false, message: `「${definition.label}」必须是布尔值` };
      return { ok: true, value: raw };
    }
  }
}

/**
 * 按定义校验一组字段值（P2-4，前后端共用同一规则）：
 * - 未知 key 拒绝（对象没有该字段定义）；
 * - 停用字段拒绝新提交，但 `previous` 中已有值原样保留（历史值只读，不因新表单不提交而丢失）；
 * - 数字按 `decimal_places` 校验小数位，单位只影响展示、不参与校验；
 * - 日期必须是合法日历日期；下拉值必须命中 `options`；布尔只接受 true/false；
 * - 启用字段以本次提交为准：未提交的可选字段按清空处理，必填字段缺失即报错。
 */
export function validateCustomFieldValues(
  definitions: readonly CustomFieldValueDefinition[],
  input: unknown,
  previous: CustomFieldsValue | null = null,
): { value: CustomFieldsValue; issues: CustomFieldValueIssue[] } {
  const issues: CustomFieldValueIssue[] = [];
  const value: CustomFieldsValue = {};
  const byKey = new Map(definitions.map((definition) => [definition.fieldKey, definition]));
  const entries =
    input !== undefined && input !== null && typeof input === 'object' && !Array.isArray(input)
      ? new Map(Object.entries(input as Record<string, unknown>))
      : new Map<string, unknown>();
  if (input !== undefined && input !== null && (typeof input !== 'object' || Array.isArray(input)))
    issues.push({ fieldKey: '', message: '自定义字段必须按字段键与值提交' });
  // 停用/已无定义的旧值先保留；本次提交只能覆盖启用字段，不会删掉历史值。
  for (const [key, stored] of Object.entries(previous ?? {})) {
    const definition = byKey.get(key);
    if (!definition || !definition.active) value[key] = stored;
  }
  for (const key of entries.keys()) {
    const definition = byKey.get(key);
    if (!definition) {
      issues.push({ fieldKey: key, message: '提交了未定义的自定义字段' });
      continue;
    }
    if (!definition.active)
      issues.push({ fieldKey: key, message: `「${definition.label}」已停用，不能再提交` });
  }
  for (const definition of definitions) {
    if (!definition.active) continue;
    const raw = entries.get(definition.fieldKey);
    if (isBlank(raw)) {
      if (definition.required)
        issues.push({ fieldKey: definition.fieldKey, message: `「${definition.label}」为必填项` });
      continue;
    }
    const normalized = normalizeValue(definition, raw);
    if (normalized.ok) value[definition.fieldKey] = normalized.value;
    else issues.push({ fieldKey: definition.fieldKey, message: normalized.message });
  }
  return { value, issues };
}
