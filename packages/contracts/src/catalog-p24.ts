import { z } from 'zod';
import {
  catalogEntrySchema,
  catalogGroupDiffCountsSchema,
  catalogOwnerCodeSchema,
  catalogUploadResultSchema,
  catalogVersionId,
  catalogVersionSchema,
} from './catalog.ts';
import {
  CATALOG_CANDIDATE_GROUP_DEFAULT_PAGE_SIZE,
  CATALOG_CANDIDATE_GROUP_PAGE_SIZES,
  CATALOG_IMPORT_ERROR_MAX,
  CATALOG_RULE_NOTE_MAX,
  CATALOG_TEMPLATE_ERROR_PREVIEW_MAX,
  catalogCandidateMappingStatusSchema,
  catalogFileFormatSchema,
  catalogGroupFilterSchema,
  catalogGroupStatusSchema,
  catalogImportScopeSchema,
  catalogImportTaskStatusSchema,
  catalogMappingSourceSchema,
  catalogPublishKindSchema,
  catalogRuleFormatSchema,
  catalogRuleStatusSchema,
  catalogTemplateFormatSchema,
  catalogTemplateScopeSchema,
  catalogWorkflowStageSchema,
} from './catalog-p24-common.ts';
import { catalogWeightUnitSchema } from './owner-capability.ts';

const sha256Hex = z.string().regex(/^[a-f0-9]{64}$/, '摘要必须为 64 位十六进制');
const columnPosition = z.number().int().min(1).max(200);
const fieldKeySchema = z
  .string()
  .trim()
  .min(1)
  .max(40)
  .regex(/^[a-z][a-zA-Z0-9_]*$/, '字段键不合法');

/* ------------------------------------------------------------------ *
 * 导入规则（catalog_import_rules / catalog_import_rule_heads）
 * ------------------------------------------------------------------ */

export const CATALOG_DESCRIPTION_WHITESPACE = ['preserve', 'trim', 'collapse'] as const;
export const catalogNormalizationSchema = z.strictObject({
  /** 仅对描述类来源字段（description/productName/model）生效；条码永不套用规范化。 */
  descriptionWhitespace: z.enum(CATALOG_DESCRIPTION_WHITESPACE).default('preserve'),
});
export type CatalogNormalization = z.infer<typeof catalogNormalizationSchema>;

/** 列角色 → 物理列位置（1 起）。列位置只在规则版本内有效。 */
export const catalogRuleColumnsSchema = z.strictObject({
  barcode: columnPosition,
  weight: columnPosition,
  description: columnPosition.nullable().default(null),
  productName: columnPosition.nullable().default(null),
  productCode: columnPosition.nullable().default(null),
  model: columnPosition.nullable().default(null),
  batch: columnPosition.nullable().default(null),
  grade: columnPosition.nullable().default(null),
  attributes: z
    .array(
      z.strictObject({
        fieldKey: fieldKeySchema,
        label: z.string().trim().min(1).max(80),
        column: columnPosition,
      }),
    )
    .max(20)
    .default([]),
});
export type CatalogRuleColumns = z.infer<typeof catalogRuleColumnsSchema>;

/** 解析选项（按格式取用）：xlsx 用 sheetName/hasHeader/headerRow；csv/txt 另需 encoding+delimiter。 */
export const catalogFileOptionsSchema = z.strictObject({
  sheetName: z.string().trim().min(1).max(120).nullable().default(null),
  hasHeader: z.boolean().default(false),
  headerRow: z.number().int().min(1).max(100000).nullable().default(null),
  encoding: z.enum(['utf-8', 'gb18030']).nullable().default(null),
  delimiter: z.enum([',', ';', '\t', '|']).nullable().default(null),
});
export type CatalogFileOptions = z.infer<typeof catalogFileOptionsSchema>;

/** 来源键定义：字段身份列表（禁止分隔符拼接；键摘要由字段+规范化版本共同决定）。 */
export const catalogSourceKeySchema = z.strictObject({
  keyVersion: z.literal(1).default(1),
  fields: z.array(fieldKeySchema).min(1).max(8),
});
export type CatalogSourceKey = z.infer<typeof catalogSourceKeySchema>;

const RESERVED_SOURCE_FIELDS = ['description', 'productName', 'productCode', 'model', 'batch', 'grade'] as const;
const RESERVED_NON_KEY_FIELDS = new Set(['barcode', 'weight']);

function validateRuleConfig(
  rule: {
    format: z.infer<typeof catalogRuleFormatSchema>;
    fileOptions: CatalogFileOptions;
    columns: CatalogRuleColumns;
    sourceKey: CatalogSourceKey;
  },
  ctx: z.RefinementCtx,
): void {
  const { format, fileOptions, columns, sourceKey } = rule;
  const positions: number[] = [columns.barcode, columns.weight];
  for (const key of RESERVED_SOURCE_FIELDS) if (columns[key] !== null) positions.push(columns[key]!);
  for (const attribute of columns.attributes) positions.push(attribute.column);
  if (new Set(positions).size !== positions.length)
    ctx.addIssue({ code: 'custom', message: '列位置不能重复', path: ['columns'] });

  if (format === 'xlsx_v1') {
    if (fileOptions.encoding !== null || fileOptions.delimiter !== null)
      ctx.addIssue({ code: 'custom', message: 'XLSX 规则不使用编码或分隔符', path: ['fileOptions'] });
  } else {
    if (fileOptions.encoding === null)
      ctx.addIssue({ code: 'custom', message: 'CSV/TXT 规则必须确认编码', path: ['fileOptions', 'encoding'] });
    if (fileOptions.delimiter === null)
      ctx.addIssue({ code: 'custom', message: 'CSV/TXT 规则必须确认分隔符', path: ['fileOptions', 'delimiter'] });
    if (fileOptions.sheetName !== null)
      ctx.addIssue({ code: 'custom', message: 'CSV/TXT 规则不使用工作表', path: ['fileOptions', 'sheetName'] });
  }
  if (fileOptions.hasHeader !== (fileOptions.headerRow !== null))
    ctx.addIssue({
      code: 'custom',
      message: '确认有表头时必须指定表头行号；无表头时不得填写表头行号',
      path: ['fileOptions', 'headerRow'],
    });

  const attributeKeys = new Set(columns.attributes.map((item) => item.fieldKey));
  if (attributeKeys.size !== columns.attributes.length)
    ctx.addIssue({ code: 'custom', message: '附加字段键不能重复', path: ['columns', 'attributes'] });
  const seenFields = new Set<string>();
  for (const field of sourceKey.fields) {
    if (seenFields.has(field))
      ctx.addIssue({ code: 'custom', message: '来源键字段不能重复', path: ['sourceKey', 'fields'] });
    seenFields.add(field);
    if (RESERVED_NON_KEY_FIELDS.has(field))
      ctx.addIssue({ code: 'custom', message: '条码和重量不能加入商品身份', path: ['sourceKey', 'fields'] });
    else if ((RESERVED_SOURCE_FIELDS as readonly string[]).includes(field)) {
      if (columns[field as (typeof RESERVED_SOURCE_FIELDS)[number]] === null)
        ctx.addIssue({ code: 'custom', message: `来源键字段 ${field} 未映射列`, path: ['sourceKey', 'fields'] });
    } else if (!attributeKeys.has(field))
      ctx.addIssue({ code: 'custom', message: `来源键字段 ${field} 未定义`, path: ['sourceKey', 'fields'] });
  }
}

const ruleConfigShape = {
  format: catalogRuleFormatSchema,
  fileOptions: catalogFileOptionsSchema,
  columns: catalogRuleColumnsSchema,
  weightUnit: catalogWeightUnitSchema.nullable().default(null),
  normalization: catalogNormalizationSchema.default({ descriptionWhitespace: 'preserve' }),
  sourceKey: catalogSourceKeySchema,
};

export const catalogImportRuleCreateSchema = z
  .strictObject({
    ownerCode: catalogOwnerCodeSchema,
    ...ruleConfigShape,
    note: z.string().trim().max(CATALOG_RULE_NOTE_MAX).nullable().default(null),
  })
  .superRefine(validateRuleConfig);
export type CatalogImportRuleCreate = z.infer<typeof catalogImportRuleCreateSchema>;

export const catalogImportRuleSchema = z
  .strictObject({
    ruleId: z.uuid(),
    ownerCode: catalogOwnerCodeSchema,
    ruleVersion: z.number().int().positive(),
    status: catalogRuleStatusSchema,
    ...ruleConfigShape,
    sourceKeyDefSha256: sha256Hex,
    configSha256: sha256Hex,
    note: z.string().nullable(),
    createdBy: z.string(),
    createdAt: z.iso.datetime(),
    supersededAt: z.iso.datetime().nullable(),
  })
  .superRefine(validateRuleConfig);
export type CatalogImportRule = z.infer<typeof catalogImportRuleSchema>;

export const catalogImportRuleListQuerySchema = z.strictObject({ ownerCode: catalogOwnerCodeSchema });
export const catalogImportRuleListSchema = z.object({
  ownerCode: catalogOwnerCodeSchema,
  activeRuleId: z.uuid().nullable(),
  headRevision: z.number().int().nonnegative(),
  items: z.array(catalogImportRuleSchema),
});
export type CatalogImportRuleList = z.infer<typeof catalogImportRuleListSchema>;

export const catalogImportRuleCreateResultSchema = z.object({
  rule: catalogImportRuleSchema,
  headRevision: z.number().int().nonnegative(),
});
export type CatalogImportRuleCreateResult = z.infer<typeof catalogImportRuleCreateResultSchema>;

export const catalogImportRuleActivateInputSchema = z.strictObject({
  /** 货主规则头 CAS 修订；尚无生效规则时为 0。 */
  expectedRevision: z.number().int().nonnegative(),
  /** 仅列位置/表头变化而来源键定义等价时，管理员需显式确认等价以保留映射。 */
  confirmEquivalent: z.boolean().default(false),
  /** 来源键定义变化时，管理员显式确认将“无冲突且旧组全部条目同一有效商品”的新键映射迁移到全局记忆；默认不迁移。 */
  confirmKeyMigration: z.boolean().default(false),
});
export const catalogRuleKeyImpactQuerySchema = z.strictObject({
  ownerCode: catalogOwnerCodeSchema,
});
export const CATALOG_KEY_MIGRATION_CONFLICT_REASONS = [
  'product_conflict',
  'mixed_mapping',
  'invalid_target',
  'existing_memory_conflict',
] as const;
export const catalogKeyMigrationConflictReasonSchema = z.enum(CATALOG_KEY_MIGRATION_CONFLICT_REASONS);
export const catalogRuleKeyImpactConflictSchema = z.object({
  newKey: sha256Hex,
  oldKeyCount: z.number().int().positive(),
  barcodes: z.number().int().positive(),
  reason: catalogKeyMigrationConflictReasonSchema,
  /** 冲突新组首个条目的来源字段，供界面定位；不含内部 UUID 商品编码（只有 productId 计数/关联用）。 */
  sourceFields: z.record(z.string(), z.string().nullable()),
  productIds: z.array(z.uuid()),
});
export const catalogRuleKeyImpactSchema = z.object({
  ownerCode: catalogOwnerCodeSchema,
  ruleId: z.uuid(),
  ruleVersion: z.number().int().positive(),
  /** 当前已发布 head；无已发布目录时为 null（无可预演旧组）。 */
  currentVersionId: catalogVersionId.nullable(),
  currentOwnerVersionNo: z.number().int().positive().nullable(),
  previousRuleId: z.uuid().nullable(),
  previousSourceKeyDefSha256: sha256Hex.nullable(),
  targetSourceKeyDefSha256: sha256Hex,
  sourceKeyDefinitionChanged: z.boolean(),
  totalOldGroups: z.number().int().nonnegative(),
  totalNewGroups: z.number().int().nonnegative(),
  totalBarcodes: z.number().int().nonnegative(),
  /** 可计算旧组（组内全部条目都有 source_fields_json）；其余计入 unmappableGroups/Barcodes。 */
  computableOldGroups: z.number().int().nonnegative(),
  /** 1→N：同一旧组在目标规则下拆成多个新键。 */
  splits: z.object({
    oldGroups: z.number().int().nonnegative(),
    newGroups: z.number().int().nonnegative(),
    barcodes: z.number().int().nonnegative(),
  }),
  /** N→1：多个旧组在目标规则下合并为一个新键。 */
  merges: z.object({
    newGroups: z.number().int().nonnegative(),
    oldGroups: z.number().int().nonnegative(),
    barcodes: z.number().int().nonnegative(),
  }),
  /** 可安全迁移的新组（映射冲突为 0 且所有来源旧组/条目同一有效同货主商品）。 */
  safeGroups: z.number().int().nonnegative(),
  safeBarcodes: z.number().int().nonnegative(),
  conflictGroups: z.number().int().nonnegative(),
  conflictBarcodes: z.number().int().nonnegative(),
  /** 新组无旧映射（旧组本来未映射），不自动给商品；留给上传/人工映射。 */
  unmappedGroups: z.number().int().nonnegative(),
  unmappedBarcodes: z.number().int().nonnegative(),
  /** 无 source_fields 的旧条目/旧组不可计算（不猜测）。 */
  unmappableGroups: z.number().int().nonnegative(),
  unmappableBarcodes: z.number().int().nonnegative(),
  conflicts: z.array(catalogRuleKeyImpactConflictSchema),
  conflictsTruncated: z.boolean(),
  /** 来源键定义变化时启用前应向管理员展示预演并询问是否确认迁移；预演本身只读。 */
  requiresKeyMigrationConfirmation: z.boolean(),
});
export const catalogRuleKeyMigrationResultSchema = z.object({
  confirmRequested: z.boolean().default(false),
  /** 本次启用是否实际执行键迁移（仅来源键定义变化且 confirmKeyMigration=true）。 */
  executed: z.boolean().default(false),
  safeGroups: z.number().int().nonnegative().default(0),
  safeBarcodes: z.number().int().nonnegative().default(0),
  migratedGroups: z.number().int().nonnegative().default(0),
  migratedBarcodes: z.number().int().nonnegative().default(0),
  skippedGroups: z.number().int().nonnegative().default(0),
  skippedBarcodes: z.number().int().nonnegative().default(0),
  conflictGroups: z.number().int().nonnegative().default(0),
  conflictBarcodes: z.number().int().nonnegative().default(0),
  unmappedGroups: z.number().int().nonnegative().default(0),
  unmappedBarcodes: z.number().int().nonnegative().default(0),
  unmappableGroups: z.number().int().nonnegative().default(0),
  unmappableBarcodes: z.number().int().nonnegative().default(0),
});
export const catalogImportRuleActivateResultSchema = z.object({
  rule: catalogImportRuleSchema,
  headRevision: z.number().int().positive(),
  supersededRuleId: z.uuid().nullable(),
  mappingImpact: z.object({
    sourceKeyDefinitionChanged: z.boolean(),
    equivalentToPrevious: z.boolean(),
    confirmedEquivalent: z.boolean(),
    staleCandidates: z.number().int().nonnegative().default(0),
    keyMigration: catalogRuleKeyMigrationResultSchema.default({
      confirmRequested: false,
      executed: false,
      safeGroups: 0,
      safeBarcodes: 0,
      migratedGroups: 0,
      migratedBarcodes: 0,
      skippedGroups: 0,
      skippedBarcodes: 0,
      conflictGroups: 0,
      conflictBarcodes: 0,
      unmappedGroups: 0,
      unmappedBarcodes: 0,
      unmappableGroups: 0,
      unmappableBarcodes: 0,
    }),
  }),
});
export type CatalogImportRuleActivateInput = z.infer<typeof catalogImportRuleActivateInputSchema>;

/* ------------------------------------------------------------------ *
 * 上传/解析任务（catalog_import_tasks；含失败/中断与旧成功幂等兼容）
 * ------------------------------------------------------------------ */

export const catalogImportErrorSchema = z.object({
  line: z.number().int().positive().nullable().default(null),
  column: z.number().int().positive().nullable().default(null),
  field: z.string().max(80).nullable().default(null),
  raw: z.string().max(400).nullable().default(null),
  reason: z.string().max(500),
});
export type CatalogImportError = z.infer<typeof catalogImportErrorSchema>;

export const catalogImportTaskErrorSchema = z.object({
  message: z.string().max(500),
  errors: z.array(catalogImportErrorSchema).max(CATALOG_IMPORT_ERROR_MAX).default([]),
  truncated: z.boolean().default(false),
});
export type CatalogImportTaskError = z.infer<typeof catalogImportTaskErrorSchema>;

export const catalogImportTaskSchema = z.object({
  taskId: z.uuid(),
  ownerCode: catalogOwnerCodeSchema,
  fileName: z.string().max(255),
  fileSha256: sha256Hex,
  format: catalogFileFormatSchema,
  ruleId: z.uuid().nullable(),
  ruleVersion: z.number().int().positive().nullable(),
  importScope: catalogImportScopeSchema,
  status: catalogImportTaskStatusSchema,
  versionId: catalogVersionId.nullable(),
  error: catalogImportTaskErrorSchema.nullable(),
  createdBy: z.string(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export type CatalogImportTask = z.infer<typeof catalogImportTaskSchema>;

/** POST /catalog/uploads 响应：旧字段全部保留，新增 `task`（旧成功幂等结果 task=null）。 */
export const catalogP24UploadResultSchema = catalogUploadResultSchema.extend({
  task: catalogImportTaskSchema.nullable().default(null),
});
export type CatalogP24UploadResult = z.infer<typeof catalogP24UploadResultSchema>;

export const catalogUploadListQuerySchema = z.strictObject({
  ownerCode: catalogOwnerCodeSchema,
  status: catalogImportTaskStatusSchema.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});
export const catalogUploadListSchema = z.object({
  items: z.array(catalogImportTaskSchema),
  total: z.number().int().nonnegative(),
});
export type CatalogUploadList = z.infer<typeof catalogUploadListSchema>;

/* ------------------------------------------------------------------ *
 * 商品摘要、来源组与候选映射草稿
 * ------------------------------------------------------------------ */

export const catalogProductSummarySchema = z.object({
  id: z.uuid(),
  /** `master_products.code`：计划行 `productCode` 与其比较（034 后历史商品 code≠id）。 */
  code: z.string().nullable(),
  name: z.string(),
  model: z.string().nullable(),
  externalCode: z.string().nullable(),
  ownerCode: catalogOwnerCodeSchema,
  active: z.boolean(),
});
export type CatalogProductSummary = z.infer<typeof catalogProductSummarySchema>;

export const catalogSourceFieldValueSchema = z.object({
  fieldKey: z.string().max(40),
  label: z.string().max(80),
  value: z.string().nullable(),
});
export type CatalogSourceFieldValue = z.infer<typeof catalogSourceFieldValueSchema>;

export const catalogCandidateGroupItemSchema = z.object({
  sourceKeySha256: sha256Hex,
  status: catalogGroupStatusSchema,
  sourceFields: z.array(catalogSourceFieldValueSchema),
  barcodeCount: z.number().int().nonnegative(),
  sampleBarcodes: z.array(z.string()).max(5),
  mappingStatus: catalogCandidateMappingStatusSchema.nullable(),
  mappingSource: catalogMappingSourceSchema.nullable(),
  /** 当前候选草稿目标（或已确认复用/继承的目标）。 */
  product: catalogProductSummarySchema.nullable(),
  /** 首次唯一候选/相似候选（最多 5 个，供 UI 展示完整品名+规格）。 */
  candidates: z.array(catalogProductSummarySchema).max(5),
  candidateReason: z.enum(['code_exact', 'name_model_exact', 'group_inherited']).nullable().optional(),
  updatedAt: z.iso.datetime().nullable(),
  updatedBy: z.string().nullable(),
});
export type CatalogCandidateGroupItem = z.infer<typeof catalogCandidateGroupItemSchema>;

export const catalogMappingCountsSchema = z.object({
  totalGroups: z.number().int().nonnegative(),
  mappedGroups: z.number().int().nonnegative(),
  uniqueCandidateGroups: z.number().int().nonnegative(),
  noCandidateGroups: z.number().int().nonnegative(),
  ambiguousGroups: z.number().int().nonnegative(),
  conflictGroups: z.number().int().nonnegative(),
  reviewGroups: z.number().int().nonnegative(),
  invalidGroups: z.number().int().nonnegative(),
  totalBarcodes: z.number().int().nonnegative(),
  mappedBarcodes: z.number().int().nonnegative(),
  unmappedBarcodes: z.number().int().nonnegative(),
});
export type CatalogMappingCounts = z.infer<typeof catalogMappingCountsSchema>;

export const catalogCandidateGroupQuerySchema = z.strictObject({
  status: catalogGroupFilterSchema.default('all'),
  q: z.string().trim().max(120).default(''),
  page: z.coerce.number().int().min(1).max(100000).default(1),
  pageSize: z.coerce
    .number()
    .int()
    .refine(
      (value) => (CATALOG_CANDIDATE_GROUP_PAGE_SIZES as readonly number[]).includes(value),
      '不支持的分页大小',
    )
    .default(CATALOG_CANDIDATE_GROUP_DEFAULT_PAGE_SIZE),
});
export const catalogCandidateGroupPageSchema = z.object({
  versionId: catalogVersionId,
  candidateRevision: z.number().int().nonnegative(),
  page: z.number().int().positive(),
  pageSize: z.number().int().positive(),
  total: z.number().int().nonnegative(),
  totalBarcodes: z.number().int().nonnegative(),
  counts: catalogMappingCountsSchema,
  items: z.array(catalogCandidateGroupItemSchema),
});
export type CatalogCandidateGroupPage = z.infer<typeof catalogCandidateGroupPageSchema>;

export const catalogCandidateMappingSaveSchema = z.strictObject({
  /** 候选修订 CAS（catalog_versions.candidate_revision）。 */
  expectedRevision: z.number().int().nonnegative(),
  items: z
    .array(z.strictObject({ sourceKeySha256: sha256Hex, productId: z.uuid() }))
    .min(1)
    .max(1000),
});
export type CatalogCandidateMappingSaveInput = z.infer<typeof catalogCandidateMappingSaveSchema>;

export const catalogCandidateMappingSaveResultSchema = z.object({
  versionId: catalogVersionId,
  candidateRevision: z.number().int().positive(),
  workflowStage: catalogWorkflowStageSchema.nullable(),
  updatedGroups: z.number().int().positive(),
  updatedBarcodes: z.number().int().nonnegative(),
  counts: catalogMappingCountsSchema,
});
export type CatalogCandidateMappingSaveResult = z.infer<typeof catalogCandidateMappingSaveResultSchema>;

export const catalogCandidateClearMappingSchema = z.strictObject({
  expectedRevision: z.number().int().nonnegative(),
  /** null=清空候选内全部草稿映射；数组=仅清空指定来源组（均要求 admin 独立操作）。 */
  sourceKeySha256: z.array(sha256Hex).min(1).max(1000).nullable().default(null),
});
export const catalogCandidateClearMappingResultSchema = z.object({
  versionId: catalogVersionId,
  candidateRevision: z.number().int().positive(),
  clearedGroups: z.number().int().nonnegative(),
  clearedBarcodes: z.number().int().nonnegative(),
  counts: catalogMappingCountsSchema,
});
export type CatalogCandidateClearMappingResult = z.infer<typeof catalogCandidateClearMappingResultSchema>;

export const catalogCandidateSubmitInputSchema = z.strictObject({
  expectedRevision: z.number().int().nonnegative(),
});
export const catalogCandidateSubmitResultSchema = z.object({
  versionId: catalogVersionId,
  candidateRevision: z.number().int().nonnegative(),
  workflowStage: z.literal('submitted'),
  submittedAt: z.iso.datetime(),
  submittedBy: z.string(),
  counts: catalogMappingCountsSchema,
});
export type CatalogCandidateSubmitResult = z.infer<typeof catalogCandidateSubmitResultSchema>;

/* ------------------------------------------------------------------ *
 * 模板上下文、校验预览与两步应用（catalog_templates / catalog_template_apply_runs）
 * ------------------------------------------------------------------ */

export const catalogTemplateSchema = z.object({
  templateId: z.uuid(),
  versionId: catalogVersionId,
  ownerCode: catalogOwnerCodeSchema,
  /** 生成时记录的候选修订：仅上下文信息与审计，不参与模板硬校验。 */
  candidateRevision: z.number().int().nonnegative(),
  sourceSnapshotSha256: sha256Hex,
  ruleId: z.uuid().nullable(),
  ruleVersion: z.number().int().positive().nullable(),
  sourceKeyDefSha256: sha256Hex,
  templateVersion: z.string().max(24),
  rowCount: z.number().int().nonnegative(),
  createdBy: z.string(),
  createdAt: z.iso.datetime(),
});
export type CatalogTemplate = z.infer<typeof catalogTemplateSchema>;

export const catalogTemplateCreateInputSchema = z
  .strictObject({
    scope: catalogTemplateScopeSchema.default('pending'),
    format: catalogTemplateFormatSchema.default('xlsx'),
    sourceKeySha256: z.array(sha256Hex).max(5000).optional(),
  })
  .superRefine((input, ctx) => {
    if (input.scope === 'selected' && !(input.sourceKeySha256?.length))
      ctx.addIssue({ code: 'custom', message: '按选中组导出模板时必须指定来源组', path: ['sourceKeySha256'] });
  });
export type CatalogTemplateCreateInput = z.infer<typeof catalogTemplateCreateInputSchema>;
export const catalogTemplateCreateResultSchema = z.object({
  template: catalogTemplateSchema,
  /** 下载路径（服务端生成，含 templateId 与格式）；Web 直接请求下载。 */
  downloadPath: z.string(),
});
export type CatalogTemplateCreateResult = z.infer<typeof catalogTemplateCreateResultSchema>;

export const catalogTemplateValidateQuerySchema = z.strictObject({
  fileName: z.string().trim().min(1).max(255),
});

export const catalogTemplateSummarySchema = z.object({
  totalRows: z.number().int().nonnegative(),
  uniqueGroups: z.number().int().nonnegative(),
  passedGroups: z.number().int().nonnegative(),
  passedBarcodes: z.number().int().nonnegative(),
  conflictGroups: z.number().int().nonnegative(),
  conflictBarcodes: z.number().int().nonnegative(),
  errorGroups: z.number().int().nonnegative(),
  errorBarcodes: z.number().int().nonnegative(),
  duplicateRows: z.number().int().nonnegative(),
});
export type CatalogTemplateSummary = z.infer<typeof catalogTemplateSummarySchema>;

export const catalogTemplateErrorSchema = z.object({
  row: z.number().int().positive().nullable().default(null),
  column: z.number().int().positive().nullable().default(null),
  sourceKeySha256: sha256Hex.nullable().default(null),
  sourceFields: z.array(catalogSourceFieldValueSchema).default([]),
  target: z
    .object({
      systemProductCode: z.string().nullable().default(null),
      externalCode: z.string().nullable().default(null),
      name: z.string().nullable().default(null),
      model: z.string().nullable().default(null),
    })
    .nullable()
    .default(null),
  code: z.string(),
  reason: z.string(),
});
export type CatalogTemplateError = z.infer<typeof catalogTemplateErrorSchema>;

export const catalogTemplateConflictSchema = z.object({
  sourceKeySha256: sha256Hex,
  sourceFields: z.array(catalogSourceFieldValueSchema),
  rows: z.array(z.number().int().positive()).max(1000),
  targets: z.array(
    z.object({
      systemProductCode: z.string().nullable().default(null),
      externalCode: z.string().nullable(),
      name: z.string().nullable(),
      model: z.string().nullable(),
    }),
  ),
  reason: z.string(),
});
export type CatalogTemplateConflict = z.infer<typeof catalogTemplateConflictSchema>;

export const catalogTemplateValidationSchema = z.object({
  runId: z.uuid(),
  templateId: z.uuid(),
  versionId: catalogVersionId,
  /** 本次校验绑定的候选修订（apply 要求当前修订 == baseRevision，否则 409）。 */
  baseRevision: z.number().int().nonnegative(),
  templateRevision: z.number().int().nonnegative(),
  templateVersion: z.string(),
  sourceSnapshotSha256: sha256Hex,
  sourceKeyDefSha256: sha256Hex,
  summary: catalogTemplateSummarySchema,
  conflicts: z.array(catalogTemplateConflictSchema).max(CATALOG_TEMPLATE_ERROR_PREVIEW_MAX),
  errors: z.array(catalogTemplateErrorSchema).max(CATALOG_TEMPLATE_ERROR_PREVIEW_MAX),
  errorsTruncated: z.boolean().default(false),
  canApply: z.boolean(),
});
export type CatalogTemplateValidation = z.infer<typeof catalogTemplateValidationSchema>;

export const catalogTemplateApplyInputSchema = z.strictObject({
  runId: z.uuid(),
  expectedBaseRevision: z.number().int().nonnegative(),
});
export type CatalogTemplateApplyInput = z.infer<typeof catalogTemplateApplyInputSchema>;

export const catalogTemplateApplyResultSchema = z.object({
  versionId: catalogVersionId,
  templateId: z.uuid(),
  runId: z.uuid(),
  baseRevision: z.number().int().nonnegative(),
  resultRevision: z.number().int().positive(),
  candidateRevision: z.number().int().positive(),
  appliedGroups: z.number().int().nonnegative(),
  appliedBarcodes: z.number().int().nonnegative(),
  errorGroups: z.number().int().nonnegative(),
  errorBarcodes: z.number().int().nonnegative(),
  counts: catalogMappingCountsSchema,
});
export type CatalogTemplateApplyResult = z.infer<typeof catalogTemplateApplyResultSchema>;

/** 错误清单/错误补丁下载：format=json 返回列表明细；csv/xlsx 返回可补传补丁文件。 */
export const catalogTemplateErrorsQuerySchema = z.strictObject({
  format: z.enum(['json', 'xlsx', 'csv']).default('json'),
});
export const catalogTemplateErrorsSchema = z.object({
  runId: z.uuid(),
  templateId: z.uuid(),
  versionId: catalogVersionId,
  baseRevision: z.number().int().nonnegative(),
  summary: catalogTemplateSummarySchema,
  conflicts: z.array(catalogTemplateConflictSchema),
  errors: z.array(catalogTemplateErrorSchema),
  truncated: z.boolean(),
});
export type CatalogTemplateErrors = z.infer<typeof catalogTemplateErrorsSchema>;

/* ------------------------------------------------------------------ *
 * 候选详情、发布就绪与差异摘要
 * ------------------------------------------------------------------ */

export const catalogPublishBlockerSchema = z.object({ code: z.string(), message: z.string() });
export type CatalogPublishBlocker = z.infer<typeof catalogPublishBlockerSchema>;

export const catalogPublishReadinessSchema = z.object({
  publishKind: catalogPublishKindSchema,
  eligible: z.boolean(),
  blockers: z.array(catalogPublishBlockerSchema),
  totalBarcodes: z.number().int().nonnegative(),
  mappedBarcodes: z.number().int().nonnegative(),
  unmappedBarcodes: z.number().int().nonnegative(),
  invalidBarcodes: z.number().int().nonnegative(),
  totalGroups: z.number().int().nonnegative(),
});
export type CatalogPublishReadiness = z.infer<typeof catalogPublishReadinessSchema>;

export const catalogCandidateDetailSchema = z.object({
  version: catalogVersionSchema,
  candidateRevision: z.number().int().nonnegative(),
  workflowStage: catalogWorkflowStageSchema.nullable(),
  /** 货主当前发布版修订（发布 baseRevision CAS）。 */
  headRevision: z.number().int().nonnegative(),
  ownerActive: z.boolean(),
  ownerCatalogEnabled: z.boolean(),
  ruleId: z.uuid().nullable(),
  ruleVersion: z.number().int().positive().nullable(),
  ruleStatus: catalogRuleStatusSchema.nullable(),
  importScope: catalogImportScopeSchema.nullable(),
  sourceSnapshotSha256: z.string().nullable(),
  mergedBaseVersionId: catalogVersionId.nullable(),
  task: catalogImportTaskSchema.nullable(),
  counts: catalogMappingCountsSchema,
  /** 差异：条码去重计数（version.diffCounts）与来源组计数分列。 */
  groupDiffCounts: catalogGroupDiffCountsSchema,
  removedBarcodeSamples: z.array(z.string()).max(20),
  readiness: z.object({
    reference: catalogPublishReadinessSchema,
    scanReady: catalogPublishReadinessSchema,
  }),
});
export type CatalogCandidateDetail = z.infer<typeof catalogCandidateDetailSchema>;

/* ------------------------------------------------------------------ *
 * 已发布纠错（catalog_corrections）
 * ------------------------------------------------------------------ */

export const catalogCorrectionScopeSchema = z.enum(['source_group', 'partial_barcodes']);
export const catalogCorrectionImpactSchema = z.object({
  affectedGroups: z.number().int().nonnegative(),
  affectedBarcodes: z.number().int().nonnegative(),
  sampleBarcodes: z.array(z.string()).max(20),
  pendingJobItems: z.number().int().nonnegative(),
  pendingScanFacts: z.number().int().nonnegative(),
  oldVersionFacts: z.number().int().nonnegative(),
  /** 设备是否在线/是否有未登记离线记录无法核实时为 false（显示“未知”，不虚构覆盖率）。 */
  oldVersionUsageKnown: z.boolean(),
  oldVersionUsageNote: z.string().nullable(),
});
export type CatalogCorrectionImpact = z.infer<typeof catalogCorrectionImpactSchema>;

export const catalogCorrectionCreateInputSchema = z
  .strictObject({
    reason: z.string().trim().min(1).max(500),
    scope: catalogCorrectionScopeSchema,
    sourceKeySha256: sha256Hex.nullable().default(null),
    barcodes: z.array(z.string().min(1).max(80)).max(5000).default([]),
    newProductId: z.uuid().nullable().default(null),
  })
  .superRefine((input, ctx) => {
    if (input.scope === 'source_group') {
      if (!input.sourceKeySha256)
        ctx.addIssue({ code: 'custom', message: '按来源组纠错必须指定来源组', path: ['sourceKeySha256'] });
      if (!input.newProductId)
        ctx.addIssue({ code: 'custom', message: '按来源组纠错必须指定新的目标商品', path: ['newProductId'] });
      if (input.barcodes.length)
        ctx.addIssue({ code: 'custom', message: '按来源组纠错不使用条码列表', path: ['barcodes'] });
    } else {
      if (!input.barcodes.length)
        ctx.addIssue({ code: 'custom', message: '按条码纠错必须指定受影响条码', path: ['barcodes'] });
      if (input.sourceKeySha256 || input.newProductId)
        ctx.addIssue({
          code: 'custom',
          message: '部分条码来源描述错误需修正来源值/增加区分字段形成独立组后重新解析',
          path: ['scope'],
        });
    }
  });
export type CatalogCorrectionCreateInput = z.infer<typeof catalogCorrectionCreateInputSchema>;

export const catalogCorrectionSchema = z.object({
  correctionId: z.uuid(),
  ownerCode: catalogOwnerCodeSchema,
  baseVersionId: catalogVersionId,
  correctionVersionId: catalogVersionId,
  reason: z.string().max(500),
  scope: catalogCorrectionScopeSchema,
  impact: catalogCorrectionImpactSchema,
  createdBy: z.string(),
  createdAt: z.iso.datetime(),
});
export type CatalogCorrection = z.infer<typeof catalogCorrectionSchema>;

export const catalogCorrectionDetailSchema = catalogCorrectionSchema.extend({
  version: catalogVersionSchema,
  ownerVersionNo: z.number().int().positive().nullable(),
  readiness: z.object({
    reference: catalogPublishReadinessSchema,
    scanReady: catalogPublishReadinessSchema,
  }),
});
export type CatalogCorrectionDetail = z.infer<typeof catalogCorrectionDetailSchema>;

export const catalogCorrectionListSchema = z.object({
  items: z.array(catalogCorrectionSchema),
  total: z.number().int().nonnegative(),
});
export type CatalogCorrectionList = z.infer<typeof catalogCorrectionListSchema>;

export const catalogCorrectionListQuerySchema = z.strictObject({
  page: z.coerce.number().int().min(1).max(100000).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20),
});

/* ------------------------------------------------------------------ *
 * 设备 manifest / 条目页（货主当前发布目录；legacy 只读入口保留）
 * ------------------------------------------------------------------ */

export const catalogManifestQuerySchema = z.strictObject({
  /** 指定货主=货主当前发布目录；省略=旧全局目录只读兼容（不用于新作业）。 */
  ownerCode: catalogOwnerCodeSchema.optional(),
});

export const catalogManifestSchema = z.object({
  versionId: catalogVersionId,
  entryCount: z.number().int().nonnegative(),
  /** 目录语义摘要（P24 起覆盖货主/条码/重量/来源结构化值/商品身份/键定义/格式版本）。 */
  contentSha256: sha256Hex,
  /** 条目完整性摘要：客户端按 `hashVersion` 重算（json-entries-v1 = [barcode,sourceSpec,weightGrams] 排序数组）。 */
  entriesSha256: sha256Hex,
  hashVersion: z.literal('json-entries-v1'),
  ownerCode: catalogOwnerCodeSchema.nullable().default(null),
  ownerVersionNo: z.number().int().positive().nullable().default(null),
  publishKind: catalogPublishKindSchema.nullable().default(null),
  publishedAt: z.iso.datetime().nullable().default(null),
  mappedCount: z.number().int().nonnegative().default(0),
  unmappedCount: z.number().int().nonnegative().default(0),
  sourceKeyDefSha256: z.string().nullable().default(null),
  contentSchemaVersion: z.string().nullable().default(null),
  /** 服务端生成响应时刻（ISO UTC）；端侧同步时间以本机收到响应时刻记录，不依赖设备时钟。 */
  syncedAt: z.iso.datetime(),
});
export type CatalogManifest = z.infer<typeof catalogManifestSchema>;

/** 设备条目页 / 管理条目列表的条目项（旧字段保留，新增商品归属与映射状态为可选）。 */
export const catalogScanEntryPageSchema = z.object({
  items: z.array(catalogEntrySchema),
  nextBarcode: z.string().nullable(),
  versionId: catalogVersionId,
  contentSha256: sha256Hex,
  entriesSha256: sha256Hex.optional(),
  entryCount: z.number().int().nonnegative(),
  ownerCode: catalogOwnerCodeSchema.nullable().optional(),
  ownerVersionNo: z.number().int().positive().nullable().optional(),
  isLegacy: z.boolean().optional(),
  publishKind: catalogPublishKindSchema.nullable().optional(),
  mappedCount: z.number().int().nonnegative().optional(),
  unmappedCount: z.number().int().nonnegative().optional(),
});

/* ------------------------------------------------------------------ *
 * 共享扫码查码结果（供 scan/work-list/pending-items 消费；只查该货主当前发布目录）
 * ------------------------------------------------------------------ */

export const catalogScanLookupSchema = z.object({
  found: z.boolean(),
  ownerCode: catalogOwnerCodeSchema,
  versionId: catalogVersionId.nullable(),
  ownerVersionNo: z.number().int().positive().nullable(),
  publishKind: catalogPublishKindSchema.nullable(),
  mappingStatus: z.enum(['mapped', 'unmapped', 'ambiguous', 'invalid', 'not_found', 'other_owner']),
  product: catalogProductSummarySchema.nullable(),
  weightGrams: z.number().int().positive().nullable(),
  sourceSpec: z.string().nullable(),
  sourceGroupKey: z.string().nullable(),
  rawWeightValue: z.string().nullable(),
  weightUnit: z.enum(['kg', 'g', 't']).nullable(),
  productNameSnapshot: z.string().nullable(),
  productModelSnapshot: z.string().nullable(),
  productExternalCodeSnapshot: z.string().nullable(),
  mappingSource: catalogMappingSourceSchema.nullable(),
});
export type CatalogScanLookup = z.infer<typeof catalogScanLookupSchema>;
