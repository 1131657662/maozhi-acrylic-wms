import { z } from 'zod';
import { lineMeasureModeSchema } from './line-measure.ts';

/**
 * P5-3 货主能力档案版本化（`P5_3_SPEC` §4、`P5_3_DESIGN` §3）。
 *
 * 本文件只定义“可保存的完整配置”和“可回读的有效配置”的接口形态与纯结构校验；
 * 依赖主数据（自定义字段定义、商品归属、启用状态）的语义校验在服务端激活时执行
 * （只收紧不放宽；违规 422 `CAPABILITY_CONFIG_INVALID`）。
 */

/** P19：schemaVersion 2 新增 display 显示方案分面；读取兼容 v1（视同继承通用方案）。 */
export const OWNER_CAPABILITY_SCHEMA_VERSION = 2;
/** 配置总大小上限 64 KiB（常量，超限 422），防止把目录/大表塞进配置。 */
export const OWNER_CAPABILITY_CONFIG_MAX_BYTES = 64 * 1024;
export const OWNER_CAPABILITY_NOTE_MAX = 500;
export const OWNER_CAPABILITY_FIELDS_MAX = 64;
export const OWNER_CAPABILITY_SEARCH_RESULTS_MAX = 6;
export const OWNER_CAPABILITY_PRODUCT_OVERRIDES_MAX = 500;

export const productBuiltinFieldKeys = [
  'name',
  'model',
  'externalCode',
  'categoryCode',
  'packageType',
  'packageColor',
  'strapColor',
  'unit',
  'minAlertTonnes',
  'maxAlertTonnes',
  'memo',
] as const;
export type ProductBuiltinFieldKey = (typeof productBuiltinFieldKeys)[number];

export const productFieldLabels: Record<ProductBuiltinFieldKey, string> = {
  name: '品名',
  model: '规格',
  externalCode: '外部编码',
  categoryCode: '分类',
  packageType: '包装类型',
  packageColor: '包装颜色',
  strapColor: '打包带颜色',
  unit: '单位',
  minAlertTonnes: '库存下限（吨）',
  maxAlertTonnes: '库存上限（吨）',
  memo: '备注',
};

/** 内置字段的系统默认（全局口径）；货主配置只允许收紧。 */
export interface ProductFieldDefault {
  fieldKey: ProductBuiltinFieldKey;
  visible: boolean;
  required: boolean;
  searchable: boolean;
  exportable: boolean;
  sortOrder: number;
}
export const productFieldDefaults: readonly ProductFieldDefault[] = [
  { fieldKey: 'name', visible: true, required: true, searchable: true, exportable: true, sortOrder: 10 },
  { fieldKey: 'model', visible: true, required: true, searchable: true, exportable: true, sortOrder: 20 },
  { fieldKey: 'externalCode', visible: true, required: false, searchable: true, exportable: true, sortOrder: 30 },
  { fieldKey: 'categoryCode', visible: true, required: false, searchable: true, exportable: true, sortOrder: 40 },
  { fieldKey: 'packageType', visible: true, required: false, searchable: true, exportable: true, sortOrder: 50 },
  { fieldKey: 'packageColor', visible: true, required: false, searchable: true, exportable: true, sortOrder: 60 },
  { fieldKey: 'strapColor', visible: true, required: false, searchable: false, exportable: true, sortOrder: 70 },
  { fieldKey: 'unit', visible: true, required: false, searchable: true, exportable: true, sortOrder: 80 },
  { fieldKey: 'minAlertTonnes', visible: true, required: false, searchable: false, exportable: true, sortOrder: 90 },
  { fieldKey: 'maxAlertTonnes', visible: true, required: false, searchable: false, exportable: true, sortOrder: 100 },
  { fieldKey: 'memo', visible: true, required: false, searchable: false, exportable: true, sortOrder: 110 },
];
/** 内置字段里唯一支持“结构化筛选”的键；其余字段 searchable 只能为 false。 */
export const productStructuredSearchFieldKeys: readonly ProductBuiltinFieldKey[] = [
  'externalCode',
  'categoryCode',
  'packageType',
  'packageColor',
  'unit',
];
/** 身份字段：始终可见、始终必填，不允许隐藏或取消必填。 */
export const productIdentityFieldKeys: readonly ProductBuiltinFieldKey[] = ['name', 'model'];
export const productForbiddenFieldKeys = ['id', 'code', 'ownerCode', 'owner'] as const;

const builtinKeyPattern = productBuiltinFieldKeys.join('|');
const fieldKeySchema = z
  .string()
  .trim()
  .min(1)
  .max(60)
  .regex(new RegExp(`^(?:${builtinKeyPattern}|cf:[a-z][a-z0-9_]{1,39})$`), '字段键不合法');

export const ownerCapabilityFieldConfigSchema = z.strictObject({
  fieldKey: fieldKeySchema,
  visible: z.boolean().default(true),
  required: z.boolean().default(false),
  searchable: z.boolean().default(false),
  exportable: z.boolean().default(false),
  sortOrder: z.number().int().min(-9999).max(999999).default(100),
});
export type OwnerCapabilityFieldConfig = z.infer<typeof ownerCapabilityFieldConfigSchema>;

export const ownerCapabilityProductOverrideSchema = z.strictObject({
  productId: z.uuid(),
  defaultMode: lineMeasureModeSchema.nullable().default(null),
  allowedModes: z.array(lineMeasureModeSchema).min(1).max(2),
});
export type OwnerCapabilityProductOverride = z.infer<typeof ownerCapabilityProductOverrideSchema>;

export const catalogWeightUnitSchema = z.enum(['kg', 'g', 't']);
export type CatalogWeightUnit = z.infer<typeof catalogWeightUnitSchema>;
/**
 * P24：以下 `ownerCapability.catalog` 配置保留为**旧 `whitespace_txt_v1` 兼容上传路径**
 * （货主未建生效 `catalog_import_rules` 时继续可用，旧候选/旧版本不重解析）。
 * 新的版本化导入规则、来源键/来源组与模板见 `catalog-p24.ts` / `catalog-p24-common.ts`。
 */
export const catalogFormatSchema = z.literal('whitespace_txt_v1');
export const catalogBarcodeModeSchema = z.literal('full_exact');

const catalogColumnPosition = z.number().int().min(1).max(8);
export const ownerCatalogConfigSchema = z
  .strictObject({
    enabled: z.boolean().default(true),
    format: catalogFormatSchema.default('whitespace_txt_v1'),
    columns: z
      .strictObject({
        spec: catalogColumnPosition.default(1),
        barcode: catalogColumnPosition.default(2),
        weight: catalogColumnPosition.default(3),
        productCode: catalogColumnPosition.nullable().default(null),
      })
      .default({ spec: 1, barcode: 2, weight: 3, productCode: null }),
    weightUnit: catalogWeightUnitSchema.default('kg'),
    barcodeMode: catalogBarcodeModeSchema.default('full_exact'),
  })
  .superRefine((catalog, ctx) => {
    const used = [catalog.columns.spec, catalog.columns.barcode, catalog.columns.weight];
    if (catalog.columns.productCode !== null) used.push(catalog.columns.productCode);
    if (new Set(used).size !== used.length)
      ctx.addIssue({ code: 'custom', message: '目录列位置不能重复', path: ['columns'] });
  });
export type OwnerCatalogConfig = z.infer<typeof ownerCatalogConfigSchema>;

export const defaultOwnerCatalogConfig: OwnerCatalogConfig = {
  enabled: true,
  format: 'whitespace_txt_v1',
  columns: { spec: 1, barcode: 2, weight: 3, productCode: null },
  weightUnit: 'kg',
  barcodeMode: 'full_exact',
};

/**
 * P19 显示方案（§4.3/§5.4/§5.5）：
 * - 库存与内部并排核对共用 `viewFields`；客户图独立 `shareFields`；
 * - 通用方案（060）与货主覆盖（owner capability v2 display）使用同一配置结构；
 * - 字段键白名单只允许业务展示字段与动态属性 cf:<key>，禁止内部 code/id/货主编码；
 * - 品名/型号固定展示，不进入可配字段集合。
 */
export const STOCK_DISPLAY_GROUP_MODES = ['none', 'batch', 'grade', 'batch_grade', 'bucket'] as const;
export type StockDisplayGroupMode = (typeof STOCK_DISPLAY_GROUP_MODES)[number];
export const STOCK_DISPLAY_IMAGE_SPLITS = ['product', 'warehouse', 'batch', 'grade', 'batch-grade', 'pieceWeight'] as const;
export type StockDisplayImageSplit = (typeof STOCK_DISPLAY_IMAGE_SPLITS)[number];
export const STOCK_DISPLAY_BASES = ['onHand', 'available'] as const;
export type StockDisplayBasis = (typeof STOCK_DISPLAY_BASES)[number];
export const STOCK_DISPLAY_FIELD_KEYS = [
  'externalCode',
  'categoryCode',
  'packageType',
  'packageColor',
  'strapColor',
  'unit',
] as const;
export const STOCK_DISPLAY_PLAN_SCHEMA_VERSION = 1;
export const stockDisplayFieldKeySchema = z
  .string()
  .trim()
  .min(1)
  .max(60)
  .regex(
    /^(?:externalCode|categoryCode|packageType|packageColor|strapColor|unit|cf:[a-z][a-z0-9_]{1,39})$/,
    '显示字段不合法',
  );
const stockDisplayFieldListSchema = z
  .array(stockDisplayFieldKeySchema)
  .max(OWNER_CAPABILITY_FIELDS_MAX)
  .refine((values) => new Set(values).size === values.length, '显示字段不能重复');
const stockDisplayPlanShape = {
  viewFields: stockDisplayFieldListSchema.default([]),
  shareFields: stockDisplayFieldListSchema.default([]),
  groupMode: z.enum(STOCK_DISPLAY_GROUP_MODES).default('none'),
  stockBasis: z.enum(STOCK_DISPLAY_BASES).default('onHand'),
  imageSplit: z.enum(STOCK_DISPLAY_IMAGE_SPLITS).default('product'),
};
export const stockDisplayPlanConfigSchema = z.strictObject(stockDisplayPlanShape);
export type StockDisplayPlanConfig = z.infer<typeof stockDisplayPlanConfigSchema>;
export const stockDisplayPlanChangeSections = [
  'viewFields',
  'shareFields',
  'groupMode',
  'stockBasis',
  'imageSplit',
] as const;
export type StockDisplayPlanChangeSection = (typeof stockDisplayPlanChangeSections)[number];
/** 系统默认通用方案：保持现有业务默认（业务编码可见；品类/颜色/单位/动态属性默认不展示）。 */
export function defaultStockDisplayPlan(): StockDisplayPlanConfig {
  return {
    viewFields: ['externalCode'],
    shareFields: ['externalCode'],
    groupMode: 'none',
    stockBasis: 'onHand',
    imageSplit: 'product',
  };
}
/** owner capability v2 的 display 段：inherit=true 继承通用方案；inherit=false 使用货主覆盖。 */
export const ownerCapabilityDisplaySchema = z.discriminatedUnion('inherit', [
  z.strictObject({ inherit: z.literal(true) }),
  z.strictObject({
    inherit: z.literal(false),
    viewFields: stockDisplayFieldListSchema.default([]),
    shareFields: stockDisplayFieldListSchema.default([]),
    groupMode: z.enum(STOCK_DISPLAY_GROUP_MODES).default('none'),
    stockBasis: z.enum(STOCK_DISPLAY_BASES).default('onHand'),
    imageSplit: z.enum(STOCK_DISPLAY_IMAGE_SPLITS).default('product'),
  }),
]);
export type OwnerCapabilityDisplay = z.infer<typeof ownerCapabilityDisplaySchema>;
export const ownerCapabilityEffectiveDisplaySchema = z.strictObject({
  /** inherit=沿用通用方案；override=货主显式覆盖。 */
  source: z.enum(['inherit', 'override']),
  inherit: z.boolean(),
  /** 有效字段 = 方案字段 ∩ 全局默认 ∩ 货主能力可见（客户图再要求可导出）。 */
  viewFields: z.array(z.string()),
  shareFields: z.array(z.string()),
  groupMode: z.enum(STOCK_DISPLAY_GROUP_MODES),
  stockBasis: z.enum(STOCK_DISPLAY_BASES),
  imageSplit: z.enum(STOCK_DISPLAY_IMAGE_SPLITS),
  /** 方案里配置过、但当前被权限关闭而运行时收紧掉的字段（用于提示，不泄露数据）。 */
  droppedFields: z.array(z.string()),
});
export type OwnerCapabilityEffectiveDisplay = z.infer<typeof ownerCapabilityEffectiveDisplaySchema>;

const searchTermsSchema = z
  .array(z.string().trim().min(1).max(60))
  .min(1)
  .max(OWNER_CAPABILITY_SEARCH_RESULTS_MAX);

export const ownerCapabilityConfigSchema = z
  .strictObject({
    /** 读取兼容 v1（历史版本保真）；新保存由服务层规范化写 2。 */
    schemaVersion: z.union([z.literal(1), z.literal(2)]).default(OWNER_CAPABILITY_SCHEMA_VERSION),
    product: z
      .strictObject({
        fields: z.array(ownerCapabilityFieldConfigSchema).max(OWNER_CAPABILITY_FIELDS_MAX).default([]),
        search: z
          .strictObject({ resultFields: searchTermsSchema.default(['name', 'model']) })
          .default({ resultFields: ['name', 'model'] }),
      })
      .default({ fields: [], search: { resultFields: ['name', 'model'] } }),
    measure: z
      .strictObject({
        defaultMode: lineMeasureModeSchema.nullable().default(null),
        allowedModes: z
          .array(lineMeasureModeSchema)
          .min(1)
          .max(2)
          .default(['package_tonne', 'piece_weight']),
        productOverrides: z
          .array(ownerCapabilityProductOverrideSchema)
          .max(OWNER_CAPABILITY_PRODUCT_OVERRIDES_MAX)
          .default([]),
      })
      .default({
        defaultMode: null,
        allowedModes: ['package_tonne', 'piece_weight'],
        productOverrides: [],
      }),
    siteWork: z
      .strictObject({ defaultPickMode: z.enum(['scan', 'manual']).nullable().default(null) })
      .default({ defaultPickMode: null }),
    catalog: ownerCatalogConfigSchema.default(defaultOwnerCatalogConfig),
    /** P19：显示方案分面；缺省或 inherit=true 视同继承通用方案（v1 旧配置按继承解释）。 */
    display: ownerCapabilityDisplaySchema.optional(),
  })
  .superRefine((config, ctx) => {
    const seen = new Set<string>();
    for (const [index, field] of config.product.fields.entries()) {
      if (seen.has(field.fieldKey))
        ctx.addIssue({ code: 'custom', message: '字段重复配置', path: ['product', 'fields', index, 'fieldKey'] });
      seen.add(field.fieldKey);
      if (!field.visible && field.required)
        ctx.addIssue({
          code: 'custom',
          message: '隐藏字段不能同时设为必填',
          path: ['product', 'fields', index, 'required'],
        });
    }
    const results = config.product.search.resultFields;
    if (new Set(results).size !== results.length)
      ctx.addIssue({ code: 'custom', message: '搜索结果字段不能重复', path: ['product', 'search', 'resultFields'] });
    const modes = config.measure.allowedModes;
    if (new Set(modes).size !== modes.length)
      ctx.addIssue({ code: 'custom', message: '允许的计量方式不能重复', path: ['measure', 'allowedModes'] });
    if (config.measure.defaultMode && !modes.includes(config.measure.defaultMode))
      ctx.addIssue({ code: 'custom', message: '默认计量方式必须在允许方式内', path: ['measure', 'defaultMode'] });
    const products = new Set<string>();
    for (const [index, override] of config.measure.productOverrides.entries()) {
      if (products.has(override.productId))
        ctx.addIssue({ code: 'custom', message: '商品覆盖重复', path: ['measure', 'productOverrides', index] });
      products.add(override.productId);
      if (new Set(override.allowedModes).size !== override.allowedModes.length)
        ctx.addIssue({
          code: 'custom',
          message: '商品允许的计量方式不能重复',
          path: ['measure', 'productOverrides', index, 'allowedModes'],
        });
      if (override.allowedModes.some((mode) => !modes.includes(mode)))
        ctx.addIssue({
          code: 'custom',
          message: '商品允许的计量方式不能超出货主允许范围',
          path: ['measure', 'productOverrides', index, 'allowedModes'],
        });
      if (override.defaultMode && !override.allowedModes.includes(override.defaultMode))
        ctx.addIssue({
          code: 'custom',
          message: '商品默认计量方式必须在商品允许方式内',
          path: ['measure', 'productOverrides', index, 'defaultMode'],
        });
    }
  });
export type OwnerCapabilityConfig = z.infer<typeof ownerCapabilityConfigSchema>;

/** 校验并补默认值；结构不合法统一转成 422 配置错误（中文 issues）。 */
export function parseOwnerCapabilityConfig(input: unknown):
  | { ok: true; config: OwnerCapabilityConfig }
  | { ok: false; issues: OwnerCapabilityIssue[] } {
  const parsed = ownerCapabilityConfigSchema.safeParse(input);
  if (!parsed.success)
    return {
      ok: false,
      issues: parsed.error.issues.map((issue) => ({
        path: issue.path.map((entry) => String(entry)).join('.'),
        reason: issue.message,
      })),
    };
  const bytes = Buffer.byteLength(JSON.stringify(parsed.data), 'utf8');
  if (bytes > OWNER_CAPABILITY_CONFIG_MAX_BYTES)
    return {
      ok: false,
      issues: [{ path: '', reason: `作业设置超过 ${Math.floor(OWNER_CAPABILITY_CONFIG_MAX_BYTES / 1024)} KiB 上限` }],
    };
  return { ok: true, config: parsed.data };
}
export interface OwnerCapabilityIssue {
  path: string;
  reason: string;
}

/** 键排序后的规范 JSON（同一配置恒定哈希）。 */
export function canonicalCapabilityJson(value: unknown): string {
  const ordered = (input: unknown): unknown => {
    if (Array.isArray(input)) return input.map(ordered);
    if (input === null || typeof input !== 'object') return input;
    return Object.fromEntries(
      Object.entries(input as Record<string, unknown>)
        .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))
        .map(([key, entry]) => [key, ordered(entry)]),
    );
  };
  return JSON.stringify(ordered(value));
}

export const ownerCapabilityIssueSchema = z.object({ path: z.string(), reason: z.string() });

export const ownerCapabilityVersionSchema = z.object({
  id: z.uuid(),
  ownerCode: z.string().min(1).max(80),
  versionNo: z.number().int().positive(),
  config: ownerCapabilityConfigSchema,
  configSha256: z.string().regex(/^[a-f0-9]{64}$/),
  note: z.string().nullable(),
  createdBy: z.string(),
  createdAt: z.string(),
  supersededAt: z.string().nullable(),
  active: z.boolean(),
});
export type OwnerCapabilityVersion = z.infer<typeof ownerCapabilityVersionSchema>;

export const ownerCapabilityOverviewSchema = z.object({
  ownerCode: z.string().min(1).max(80),
  configured: z.boolean(),
  current: ownerCapabilityVersionSchema.nullable(),
  revision: z.number().int().nonnegative(),
  historyCount: z.number().int().nonnegative(),
});
export type OwnerCapabilityOverview = z.infer<typeof ownerCapabilityOverviewSchema>;

export const ownerCapabilityVersionPageSchema = z.object({
  items: z.array(ownerCapabilityVersionSchema),
  total: z.number().int().nonnegative(),
  page: z.number().int().positive(),
  pageSize: z.number().int().positive(),
});

export const ownerCapabilityEffectiveFieldSchema = z.object({
  fieldKey: z.string(),
  label: z.string(),
  builtin: z.boolean(),
  dataType: z.enum(['text', 'number', 'date', 'select', 'boolean']).nullable(),
  unit: z.string().nullable(),
  decimalPlaces: z.number().int().nullable(),
  options: z.array(z.string()),
  visible: z.boolean(),
  required: z.boolean(),
  searchable: z.boolean(),
  exportable: z.boolean(),
  sortOrder: z.number().int(),
});
export type OwnerCapabilityEffectiveField = z.infer<typeof ownerCapabilityEffectiveFieldSchema>;

export const ownerCapabilityEffectiveSchema = z.object({
  ownerCode: z.string().min(1).max(80),
  configured: z.boolean(),
  versionId: z.uuid().nullable(),
  versionNo: z.number().int().positive().nullable(),
  fields: z.array(ownerCapabilityEffectiveFieldSchema),
  search: z.strictObject({ resultFields: z.array(z.string()) }),
  measure: z.strictObject({
    defaultMode: lineMeasureModeSchema.nullable(),
    allowedModes: z.array(lineMeasureModeSchema),
    productOverrides: z.array(ownerCapabilityProductOverrideSchema),
  }),
  siteWork: z.strictObject({ defaultPickMode: z.enum(['scan', 'manual']).nullable() }),
  catalog: ownerCatalogConfigSchema,
  display: ownerCapabilityEffectiveDisplaySchema,
});
export type OwnerCapabilityEffective = z.infer<typeof ownerCapabilityEffectiveSchema>;

export const ownerCapabilitySaveInputSchema = z.strictObject({
  config: z.unknown(),
  note: z.string().trim().max(OWNER_CAPABILITY_NOTE_MAX).nullable().optional(),
  baseRevision: z.number().int().nonnegative(),
});
export type OwnerCapabilitySaveInput = z.infer<typeof ownerCapabilitySaveInputSchema>;

export const ownerCapabilitySaveResultSchema = z.object({
  version: ownerCapabilityVersionSchema,
  changedSections: z.array(z.enum(['product', 'measure', 'siteWork', 'catalog', 'display'])),
});
export type OwnerCapabilitySaveResult = z.infer<typeof ownerCapabilitySaveResultSchema>;

export const ownerCapabilityQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(1_000_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(20),
});
export const ownerCapabilityEffectiveQuerySchema = z.object({ productId: z.uuid().optional() });

export const ownerCapabilityCopy = {
  invalid: '货主作业设置不合法',
  unchanged: '配置与当前生效版本一致，未生成新版本',
  baseChanged: '作业设置已被其他人更新，请刷新后重试',
  notFound: '作业设置版本不存在',
  ownerNotFound: '货主不存在',
  ownerInactive: '货主已停用，不能修改作业设置',
  schemaNotMigrated: '货主作业设置暂不可用，请联系系统维护人员完成升级后再试',
  fieldNotAllowed: (label: string) => `「${label}」不能由货主配置开启或关闭`,
  fieldRequiredImmutable: (label: string) => `「${label}」是全局必填字段，不能取消必填`,
  fieldSearchImmutable: (label: string) => `「${label}」是系统字段，不能设为可搜索`,
  fieldExportImmutable: (label: string) => `「${label}」是系统字段，不能设为可导出`,
  fieldHiddenRequired: (label: string) => `「${label}」隐藏时不能设为必填`,
  identityMustStayVisible: (label: string) => `「${label}」是商品身份字段，必须可见且必填`,
  fieldInactive: (label: string) => `「${label}」已停用，不能进入作业设置`,
  fieldUnknown: (key: string) => `字段「${key}」不存在或已停用`,
  searchFieldHidden: (key: string) => `搜索结果字段「${key}」不可见`,
  productOverrideUnknown: '商品覆盖引用的商品不存在或不属于该货主',
  ownerCatalogDisabled: '该货主已关闭条码目录',
  displayFieldUnknown: (key: string) => `显示字段「${key}」不存在或已停用`,
  displayFieldHidden: (label: string) => `「${label}」已隐藏，不能进入显示方案`,
  displayFieldNotExportable: (label: string) => `「${label}」不可导出，不能进入客户图显示方案`,
} as const;

/**
 * P19 通用显示方案 API（`/stock/display-plan`）：
 * - GET：登录可读；返回通用方案（当前生效或系统默认）+ 版本/revision + 可选货主有效方案 + 仅允许字段目录；
 * - PUT：仅管理员；baseRevision CAS + Idempotency-Key；与当前相同 422、过期 409。
 */
export const stockDisplayPlanQuerySchema = z.strictObject({
  ownerCode: z.string().trim().min(1).max(80).optional(),
});
export type StockDisplayPlanQuery = z.infer<typeof stockDisplayPlanQuerySchema>;
export const stockDisplayPlanCatalogItemSchema = z.strictObject({
  fieldKey: z.string(),
  label: z.string(),
  builtin: z.boolean(),
  dataType: z.enum(['text', 'number', 'date', 'select', 'boolean']).nullable(),
  unit: z.string().nullable(),
  visible: z.boolean(),
  searchable: z.boolean(),
  exportable: z.boolean(),
  /** 可进入库存与并排核对（viewFields）。 */
  availableForView: z.boolean(),
  /** 可进入客户图（shareFields）：需同时 visible && exportable。 */
  availableForShare: z.boolean(),
});
export type StockDisplayPlanCatalogItem = z.infer<typeof stockDisplayPlanCatalogItemSchema>;
export const stockDisplayPlanOwnerEffectiveSchema = z.strictObject({
  ownerCode: z.string().min(1).max(80),
  capabilityConfigured: z.boolean(),
  inherit: z.boolean(),
  source: z.enum(['inherit', 'override']),
  viewFields: z.array(z.string()),
  shareFields: z.array(z.string()),
  groupMode: z.enum(STOCK_DISPLAY_GROUP_MODES),
  stockBasis: z.enum(STOCK_DISPLAY_BASES),
  imageSplit: z.enum(STOCK_DISPLAY_IMAGE_SPLITS),
  droppedFields: z.array(z.string()),
});
export type StockDisplayPlanOwnerEffective = z.infer<typeof stockDisplayPlanOwnerEffectiveSchema>;
export const stockDisplayPlanResponseSchema = z.strictObject({
  schemaVersion: z.literal(STOCK_DISPLAY_PLAN_SCHEMA_VERSION),
  ownerCode: z.string().max(80).nullable(),
  configured: z.boolean(),
  ...stockDisplayPlanShape,
  versionNo: z.number().int().positive().nullable(),
  revision: z.number().int().nonnegative(),
  updatedAt: z.string().nullable(),
  updatedBy: z.string().nullable(),
  fieldCatalog: z.array(stockDisplayPlanCatalogItemSchema),
  ownerEffective: stockDisplayPlanOwnerEffectiveSchema.nullable(),
});
export type StockDisplayPlanResponse = z.infer<typeof stockDisplayPlanResponseSchema>;
export const stockDisplayPlanSaveInputSchema = z.strictObject({
  config: stockDisplayPlanConfigSchema,
  baseRevision: z.number().int().nonnegative(),
  note: z.string().trim().max(500).nullable().optional(),
});
export type StockDisplayPlanSaveInput = z.infer<typeof stockDisplayPlanSaveInputSchema>;
export const stockDisplayPlanSaveResultSchema = z.strictObject({
  schemaVersion: z.literal(STOCK_DISPLAY_PLAN_SCHEMA_VERSION),
  ...stockDisplayPlanShape,
  versionId: z.uuid(),
  versionNo: z.number().int().positive(),
  revision: z.number().int().positive(),
  updatedAt: z.string(),
  updatedBy: z.string(),
  configSha256: z.string().regex(/^[a-f0-9]{64}$/),
  changedSections: z.array(z.enum(stockDisplayPlanChangeSections)),
});
export type StockDisplayPlanSaveResult = z.infer<typeof stockDisplayPlanSaveResultSchema>;
export const stockDisplayPlanCopy = {
  forbidden: '仅管理员可以保存公共显示方案',
  invalid: '显示方案不合法，请检查字段与模式后重试',
  unchanged: '显示方案与当前版本一致，未生成新版本',
  baseChanged: '显示方案已被其他人更新，请刷新后重试',
  schemaNotMigrated: '通用显示方案暂不可用，请联系系统维护人员完成升级后再试',
  sizeExceeded: '显示方案超过 16 KiB 上限',
  fieldUnknown: '显示方案引用了不存在或已停用的字段',
  fieldHidden: '显示方案引用了当前不可见的字段',
  fieldNotExportable: '客户图显示方案引用了当前不可导出的字段',
} as const;
