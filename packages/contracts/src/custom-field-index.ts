import { z } from 'zod';
import {
  customFieldDataTypeSchema,
  customFieldObjectTypeSchema,
  type CustomFieldDataType,
  type CustomFieldObjectType,
} from './custom-fields.ts';

/**
 * 自定义字段索引与回填（P2-5，`MULTI_OWNER_SPEC` §12.3/§12.4、`P2_SPEC` §4.2-13/17）。
 *
 * 索引只服务「按自定义字段值筛选」：`active + searchable` 字段的值写 `custom_field_index`，
 * 一行一个值（文本/下拉进 value_text、数字进 value_number、日期进 value_date、布尔进 value_bool）。
 * 业务写入与索引写入同一事务；启用可搜索时排队回填，回填完成前该字段不参与筛选。
 */

/**
 * 列表筛选参数约定：`cf.<fieldKey>=<值>`（可重复出现表示多值取「或」）。
 * 服务端只接受 `active + searchable` 且回填成功的字段；未知/停用/未回填一律 422 中文原因。
 * 匹配语义：文本=包含；下拉/数字/日期/布尔=精确匹配（布尔接受 true/false/1/0/是/否）。
 */
export const CUSTOM_FIELD_FILTER_PREFIX = 'cf.';
export const CUSTOM_FIELD_FILTER_TEXT_MAX = 500;

/** 回填状态：pending=从未回填（新启用/无任务），其余与任务表状态一致。 */
export const customFieldIndexStates = ['pending', 'queued', 'running', 'succeeded', 'failed'] as const;
export const customFieldIndexStateSchema = z.enum(customFieldIndexStates);
export type CustomFieldIndexState = z.infer<typeof customFieldIndexStateSchema>;
export const customFieldIndexStateLabels: Record<CustomFieldIndexState, string> = {
  pending: '待回填',
  queued: '排队中',
  running: '回填中',
  succeeded: '已回填',
  failed: '回填失败',
};

/** 可搜索字段 + 回填状态（Web 筛选抽屉据此置灰/显示进度）。 */
export const customFieldSearchFieldSchema = z.strictObject({
  id: z.uuid(),
  objectType: customFieldObjectTypeSchema,
  fieldKey: z.string().min(1).max(40),
  label: z.string().min(1).max(20),
  dataType: customFieldDataTypeSchema,
  unit: z.string().max(16).nullable(),
  decimalPlaces: z.number().int().min(0).max(6).nullable(),
  options: z.array(z.string()),
  active: z.boolean(),
  searchable: z.boolean(),
  indexState: customFieldIndexStateSchema,
  total: z.number().int().nonnegative(),
  processed: z.number().int().nonnegative(),
  error: z.string().nullable(),
  updatedAt: z.iso.datetime(),
});
export type CustomFieldSearchField = z.infer<typeof customFieldSearchFieldSchema>;

export const customFieldIndexStatusQuerySchema = z.strictObject({
  objectType: customFieldObjectTypeSchema.optional(),
  onlySearchable: z.enum(['true', 'false']).default('true'),
});
export type CustomFieldIndexStatusQuery = z.infer<typeof customFieldIndexStatusQuerySchema>;

/** 回填任务（一字段一行；重试复用同一行并累加 attempts）。 */
export const customFieldBackfillJobSchema = z.strictObject({
  id: z.uuid(),
  objectType: customFieldObjectTypeSchema,
  fieldKey: z.string().min(1).max(40),
  label: z.string().min(1).max(20),
  status: z.enum(['queued', 'running', 'succeeded', 'failed']),
  total: z.number().int().nonnegative(),
  processed: z.number().int().nonnegative(),
  attempts: z.number().int().nonnegative(),
  error: z.string().nullable(),
  requestedBy: z.string().nullable(),
  createdAt: z.iso.datetime(),
  startedAt: z.iso.datetime().nullable(),
  finishedAt: z.iso.datetime().nullable(),
  updatedAt: z.iso.datetime(),
});
export type CustomFieldBackfillJob = z.infer<typeof customFieldBackfillJobSchema>;

export interface CustomFieldIndexObjectTable {
  objectType: CustomFieldObjectType;
  /** 对象表名；`object_id` = 该表的身份列（6 类 UUID，货主是 code）。 */
  table: string;
  idColumn: string;
}

/**
 * 7 类对象到对象表的映射：`object_id` 取对象表身份列。
 * 商品用内部 UUID `id`（不是可改的 `code` 别名），货主用 `code`（货主没有 UUID 身份）。
 */
export const customFieldIndexObjectTables: Record<CustomFieldObjectType, CustomFieldIndexObjectTable> = {
  inbound_header: { objectType: 'inbound_header', table: 'inbound_receipts', idColumn: 'id' },
  inbound_line: { objectType: 'inbound_line', table: 'inbound_lines', idColumn: 'id' },
  outbound_header: { objectType: 'outbound_header', table: 'outbound_orders', idColumn: 'id' },
  outbound_line: { objectType: 'outbound_line', table: 'outbound_lines', idColumn: 'id' },
  product: { objectType: 'product', table: 'master_products', idColumn: 'id' },
  batch: { objectType: 'batch', table: 'product_batches', idColumn: 'id' },
  owner: { objectType: 'owner', table: 'master_owners', idColumn: 'code' },
};

/** 导出列：`exportable` 字段在导出请求的 `columns` 里用此前缀，服务端换成中文标签。 */
export const CUSTOM_FIELD_EXPORT_COLUMN_PREFIX = 'custom:';
export const customFieldExportColumnKey = (fieldKey: string): string =>
  `${CUSTOM_FIELD_EXPORT_COLUMN_PREFIX}${fieldKey}`;
export const isCustomFieldExportColumn = (key: string): boolean => key.startsWith(CUSTOM_FIELD_EXPORT_COLUMN_PREFIX);
export const customFieldExportColumnFieldKey = (key: string): string =>
  key.slice(CUSTOM_FIELD_EXPORT_COLUMN_PREFIX.length);

/** 数字显示：按字段小数位定格式（不做换算）；单位非空时追加「值 单位」。 */
export function formatCustomFieldValue(
  definition: { dataType: CustomFieldDataType; decimalPlaces: number | null; unit: string | null },
  value: unknown,
): string | null {
  if (value === undefined || value === null || value === '') return null;
  switch (definition.dataType) {
    case 'number': {
      const number = Number(value);
      if (!Number.isFinite(number)) return null;
      const text = number.toFixed(definition.decimalPlaces ?? 0);
      return definition.unit ? `${text} ${definition.unit}` : text;
    }
    case 'boolean':
      return value === true || value === 1 || value === '1' || value === 'true' ? '是' : '否';
    case 'date':
    case 'text':
    case 'select':
      return String(value);
  }
}
