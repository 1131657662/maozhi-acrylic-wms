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
