import { z } from 'zod';

/**
 * P11-2 业务字典（MASTER-CONFIG-v1）：只做 4 类商品字段的受控取值。
 * 商品表仍保存名称快照（不是外键）；停用只影响新选择，不改历史值。
 */
export const masterOptionTypes = ['unit', 'package_type', 'package_color', 'strap_color'] as const;
export const masterOptionTypeSchema = z.enum(masterOptionTypes);
export type MasterOptionType = z.infer<typeof masterOptionTypeSchema>;
export const masterOptionTypeLabels: Record<MasterOptionType, string> = {
  unit: '计量单位',
  package_type: '包装类型',
  package_color: '包装颜色',
  strap_color: '扎带颜色',
};
/** 字典类型 → master_products 列（使用次数与存量映射都只改这些列）。 */
export const masterOptionProductColumns: Record<MasterOptionType, string> = {
  unit: 'unit',
  package_type: 'package_type',
  package_color: 'package_color',
  strap_color: 'strap_color',
};
export const MASTER_OPTION_NAME_MAX = 100;
export const MASTER_OPTION_MEMO_MAX = 500;
export const MASTER_OPTION_DISPLAY_ORDER_MAX = 99_999;
/** P23-12：一次存量映射预览/应用最多 1,000 个动作；超过由服务端 422 MASTER_OPTION_PLAN_TOO_LARGE 提前拒绝。 */
export const MASTER_OPTION_LEGACY_ACTION_MAX = 1_000;

const optionName = z.string().trim().min(1).max(MASTER_OPTION_NAME_MAX);
const optionMemo = z.string().trim().max(MASTER_OPTION_MEMO_MAX).nullable().optional();
const displayOrder = z.number().int().min(0).max(MASTER_OPTION_DISPLAY_ORDER_MAX);

export const masterOptionSchema = z.object({
  id: z.uuid(),
  type: masterOptionTypeSchema,
  name: z.string().min(1).max(MASTER_OPTION_NAME_MAX),
  displayOrder: z.number().int().min(0),
  active: z.boolean(),
  memo: z.string().max(MASTER_OPTION_MEMO_MAX).nullable(),
  /** 使用次数 = master_products 对应字段当前等于该名称的未删除商品数。 */
  usageCount: z.number().int().nonnegative(),
  updatedAt: z.iso.datetime(),
});
export type MasterOption = z.infer<typeof masterOptionSchema>;

export const masterOptionListQuerySchema = z.strictObject({
  type: masterOptionTypeSchema.optional(),
  keyword: z.string().trim().max(100).default(''),
  status: z.enum(['all', 'active', 'inactive']).default('all'),
});
export const masterOptionListSchema = z.object({
  items: z.array(masterOptionSchema),
  total: z.number().int().nonnegative(),
});

export const createMasterOptionSchema = z.strictObject({
  type: masterOptionTypeSchema,
  name: optionName,
  displayOrder: displayOrder.optional(),
  memo: optionMemo,
  active: z.boolean().optional(),
});
export type CreateMasterOption = z.infer<typeof createMasterOptionSchema>;

export const updateMasterOptionSchema = z
  .strictObject({
    name: optionName.optional(),
    displayOrder: displayOrder.optional(),
    memo: optionMemo,
    active: z.boolean().optional(),
  })
  .refine((input) => Object.keys(input).length > 0, '至少提供一个修改字段');
export type UpdateMasterOption = z.infer<typeof updateMasterOptionSchema>;

/** PUT 语义：名称必填（全量提交），排序/备注/状态未提交则保持原值。 */
export const replaceMasterOptionSchema = z.strictObject({
  name: optionName,
  displayOrder: displayOrder.optional(),
  memo: optionMemo,
  active: z.boolean().optional(),
});

/** 存量自由文本（distinct 值 + 使用商品数）；映射前后都只读 master_products 四列。 */
export const masterOptionLegacyValueSchema = z.object({
  type: masterOptionTypeSchema,
  value: z.string(),
  usageCount: z.number().int().nonnegative(),
  /** 同名（含停用）字典项已存在时给出 id；保留历史值时为 null。 */
  optionId: z.uuid().nullable(),
  optionActive: z.boolean().nullable(),
});
export type MasterOptionLegacyValue = z.infer<typeof masterOptionLegacyValueSchema>;
export const masterOptionLegacyListSchema = z.object({
  generatedAt: z.iso.datetime(),
  items: z.array(masterOptionLegacyValueSchema),
  totalRows: z.number().int().nonnegative(),
  /** P23-12（可选增量）：distinct 存量值项数（非使用行数），前端据此在 1,000 动作上限前提示。 */
  totalItems: z.number().int().nonnegative().optional(),
});

export const masterOptionLegacyActionSchema = z.strictObject({
  type: masterOptionTypeSchema,
  value: z.string().trim().min(1).max(MASTER_OPTION_NAME_MAX),
  /** map=映射到已有项；create=新建项并映射；keep=保留历史值（不写入）。 */
  action: z.enum(['map', 'create', 'keep']),
  optionId: z.uuid().optional(),
  newName: optionName.optional(),
  memo: optionMemo,
});
export type MasterOptionLegacyAction = z.infer<typeof masterOptionLegacyActionSchema>;
const legacyActionList = {
  actions: z.array(masterOptionLegacyActionSchema).min(1).max(MASTER_OPTION_LEGACY_ACTION_MAX),
};
/**
 * P23-12 预览请求（T8 F-04）：只接受 actions；expectedFingerprint 只对 apply 有意义，
 * 不属于预览请求，避免 preview OpenAPI 请求体出现误导字段。
 */
export const masterOptionLegacyPreviewRequestSchema = z.strictObject(legacyActionList);
export const masterOptionLegacyPlanSchema = z.strictObject({
  ...legacyActionList,
  /**
   * P23-02/12（K2，仅 apply，可选）：最近一次预览返回的 planFingerprint；提供且与服务端重算不一致 → 409
   * MASTER_OPTION_PLAN_CHANGED（要求重新预览）。缺失时按原行为（仅按当前状态重校验）。
   */
  expectedFingerprint: z.string().min(1).max(128).optional(),
});

export const masterOptionLegacyPreviewItemSchema = z.object({
  type: masterOptionTypeSchema,
  value: z.string(),
  action: z.enum(['map', 'create', 'keep']),
  targetName: z.string().nullable(),
  /** 该历史值当前被多少未删除商品引用（应用将影响的行数）。 */
  affectedRows: z.number().int().nonnegative(),
  valid: z.boolean(),
  message: z.string().max(500).optional(),
});
export const masterOptionLegacyPreviewSchema = z.object({
  items: z.array(masterOptionLegacyPreviewItemSchema),
  totalAffected: z.number().int().nonnegative(),
  invalid: z.number().int().nonnegative(),
  /** P23-02（K2）：有效非保留动作命中的商品去重数（≠ 覆盖处数，也不等于实际值改变商品数）。 */
  affectedProductCount: z.number().int().nonnegative().optional(),
  /** P23-02（K2）：同类型同名去重、且排除已有字典项后的预计新建项数（仅 create 动作）。 */
  newOptionCount: z.number().int().nonnegative().optional(),
  /** P23-02（K2）：计划 + 影响集合 + 预计新增项的不透明摘要；可见预览响应必返回。 */
  planFingerprint: z.string().min(1).max(128).optional(),
});

export const masterOptionLegacyCountsSchema = z.object({
  /** 四列中已是字典项名称的未删除商品数（按列计次，可重复计一个商品的多个字段）。 */
  mappedRows: z.number().int().nonnegative(),
  /** 四列中仍是非字典项自由文本的未删除商品数（按列计次）。 */
  legacyRows: z.number().int().nonnegative(),
});
export const masterOptionLegacyApplySchema = z.object({
  appliedRows: z.number().int().nonnegative(),
  createdOptions: z.number().int().nonnegative(),
  mappedRows: z.number().int().nonnegative(),
  keptRows: z.number().int().nonnegative(),
  before: masterOptionLegacyCountsSchema,
  after: masterOptionLegacyCountsSchema,
  appliedAt: z.iso.datetime(),
  /** P23-02（K2）：本次有效非保留动作命中的商品去重数（与预览同口径）。 */
  affectedProductCount: z.number().int().nonnegative().optional(),
});
export type MasterOptionLegacyApply = z.infer<typeof masterOptionLegacyApplySchema>;

/** 旧库（未应用 058）统一错误码：字典接口与 5 类新导入 fail closed。 */
export const MASTER_OPTIONS_NOT_READY_MESSAGE = '数据库未应用 P11 迁移（058），业务字典暂不可用';
