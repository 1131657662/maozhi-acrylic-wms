import { z } from 'zod';
import { CUSTOM_FIELD_KEY_PATTERN, customFieldObjectTypeSchema } from './custom-fields.ts';
import { outboundBucketOptionSchema, outboundBucketOptionsLineSchema } from './outbound-buckets.ts';

/* ---------- 共享：raw fieldKey（API 值/order/searchKeys/matchedFields） ---------- */
/** raw fieldKey：^[a-z][a-z0-9_]{1,39}$；不含 cf: 前缀。用于 customFields/customFieldsByObject/order/searchKeys/matchedFields.fieldKey。 */
export const miniappRawFieldKeySchema = z.string().regex(CUSTOM_FIELD_KEY_PATTERN);
/** API 值 map（必返；无值用 {}；不可用带 default 的 customFieldsValueSchema）。 */
export const miniappRawFieldValuesSchema = z.record(
  miniappRawFieldKeySchema,
  z.union([z.string(), z.number().finite(), z.boolean()]),
);
/** 与 miniappRawFieldValuesSchema 相同（保留 v1.4 名称，实现时可直接复用/别名）。 */
export const miniappObjectFieldMapSchema = miniappRawFieldValuesSchema;

/** owner capability 内部/display 专用格式：cf:<rawKey>（只允许用于 display.viewFields；不得用于 API values/fieldKey/order/searchKeys）。 */
export const miniappCapabilityFieldKeySchema = z.string().regex(/^cf:[a-z][a-z0-9_]{1,39}$/);

/* ---------- 共享：关联对象分组（对象本身必返；键可省；键内为空 map 时该键必须省略） ---------- */
export const miniappOwnerFieldsByObjectSchema = z.strictObject({
  owner: miniappRawFieldValuesSchema.optional(),
});
export const miniappProductBatchFieldsByObjectSchema = z.strictObject({
  product: miniappRawFieldValuesSchema.optional(),
  batch: miniappRawFieldValuesSchema.optional(),
});
export const miniappBatchOwnerFieldsByObjectSchema = z.strictObject({
  batch: miniappRawFieldValuesSchema.optional(),
  owner: miniappRawFieldValuesSchema.optional(),
});
export const miniappProductBatchOwnerFieldsByObjectSchema = z.strictObject({
  product: miniappRawFieldValuesSchema.optional(),
  batch: miniappRawFieldValuesSchema.optional(),
  owner: miniappRawFieldValuesSchema.optional(),
});

/* ---------- 共享：命中/提示/顺序/本地搜索/库存 display ---------- */
export const miniappMatchedFieldSchema = z.strictObject({
  objectType: customFieldObjectTypeSchema, // 机器标识，不渲染
  fieldKey: miniappRawFieldKeySchema, // 机器标识；raw，绝不能带 cf:
  label: z.string().trim().min(1).max(20),
  valueText: z.string(), // contracts formatCustomFieldValue(def, raw actual value)
});
export const miniappDocMatchedHeaderFieldSchema = z.strictObject({
  objectType: z.enum(['outbound_header', 'inbound_header', 'owner']),
  fieldKey: miniappRawFieldKeySchema,
  label: z.string().trim().min(1).max(20),
  valueText: z.string(),
});
export const miniappSearchNoticeSchema = z.strictObject({
  code: z.literal('CUSTOM_FIELD_INDEX_INCOMPLETE'),
  message: z.literal('部分自定义字段尚未完成索引，暂未参与搜索'),
  unindexedFields: z
    .array(
      z.strictObject({
        objectType: customFieldObjectTypeSchema,
        label: z.string().trim().min(1).max(20),
        state: z.enum(['pending', 'queued', 'running', 'failed']),
      }),
    )
    .min(1),
});
export const miniappProductOrderSchema = z.strictObject({
  product: z.array(miniappRawFieldKeySchema), // 必返；无则 []；不等于 JSON map 键顺序
});
export const miniappBucketSearchKeysSchema = z.strictObject({
  product: z.array(miniappRawFieldKeySchema),
  batch: z.array(miniappRawFieldKeySchema),
});
export const miniappStockDisplaySchema = z.strictObject({
  viewFields: z.array(miniappCapabilityFieldKeySchema), // 必返；无则 []；仅本行实际返回的 product cf 字段（cf: 格式）
});

/* ---------- detail field-context（两端点共用 header/line 结构；lineType 分 outbound/inbound 两个严格 schema） ---------- */
export const miniappFieldContextQuerySchema = z.strictObject({}); // 路由 query 校验：无参数；多余 query 422
export const miniappOutboundFieldContextHeaderSchema = z.strictObject({
  customFields: miniappRawFieldValuesSchema,
  customFieldsByObject: miniappOwnerFieldsByObjectSchema,
});
export const miniappInboundFieldContextHeaderSchema = miniappOutboundFieldContextHeaderSchema; // 同一结构；语义为 inbound_header

export const miniappOutboundFieldContextLineSchema = z.strictObject({
  lineId: z.string().min(1),
  customFields: miniappRawFieldValuesSchema,
  customFieldsByObject: miniappProductBatchFieldsByObjectSchema,
  customFieldOrderByObject: miniappProductOrderSchema,
  customFieldSearchKeysByObject: z.strictObject({
    outbound_line: z.array(miniappRawFieldKeySchema),
    product: z.array(miniappRawFieldKeySchema),
    batch: z.array(miniappRawFieldKeySchema),
  }),
});
export const miniappInboundFieldContextLineSchema = z.strictObject({
  lineId: z.string().min(1),
  customFields: miniappRawFieldValuesSchema,
  customFieldsByObject: miniappProductBatchFieldsByObjectSchema,
  customFieldOrderByObject: miniappProductOrderSchema,
  customFieldSearchKeysByObject: z.strictObject({
    inbound_line: z.array(miniappRawFieldKeySchema),
    product: z.array(miniappRawFieldKeySchema),
    batch: z.array(miniappRawFieldKeySchema),
  }),
});
export const miniappOutboundDocFieldsSchema = z.strictObject({
  documentType: z.literal('outbound'),
  documentId: z.string().min(1),
  asOf: z.iso.datetime(),
  header: miniappOutboundFieldContextHeaderSchema,
  lines: z.array(miniappOutboundFieldContextLineSchema),
});
export const miniappInboundDocFieldsSchema = z.strictObject({
  documentType: z.literal('inbound'),
  documentId: z.string().min(1),
  asOf: z.iso.datetime(),
  header: miniappInboundFieldContextHeaderSchema,
  lines: z.array(miniappInboundFieldContextLineSchema),
});
export type MiniappOutboundDocFields = z.infer<typeof miniappOutboundDocFieldsSchema>;
export type MiniappInboundDocFields = z.infer<typeof miniappInboundDocFieldsSchema>;

/* ---------- bucket-options miniapp 候选投影（渠道分支；Web/PDA 仍用 outbound-buckets.ts legacy schema） ---------- */
export const miniappBucketOptionSchema = outboundBucketOptionSchema
  .extend({
    customFieldsByObject: miniappProductBatchOwnerFieldsByObjectSchema, // 必返；键 product/batch/owner 可省；batch 仅该候选实际 batchId
    customFieldOrderByObject: miniappProductOrderSchema, // 必返 {product:[...]}；仅 product visible order ∩ 本候选返回键
    customFieldSearchKeysByObject: miniappBucketSearchKeysSchema, // 必返 {product:[...],batch:[...]}；raw keys；owner 不参与本地搜索
  })
  .strict();
export const miniappOutboundBucketOptionsLineSchema = outboundBucketOptionsLineSchema
  .extend({ buckets: z.array(miniappBucketOptionSchema) })
  .strict();
export const miniappOutboundBucketOptionsSchema = z.strictObject({
  revision: z.number().int().safe().nonnegative(),
  digest: z.string().regex(/^[a-f0-9]{64}$/),
  lines: z.array(miniappOutboundBucketOptionsLineSchema),
});
export type MiniappOutboundBucketOptions = z.infer<typeof miniappOutboundBucketOptionsSchema>;
