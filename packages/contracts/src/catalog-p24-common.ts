import { z } from 'zod';

/**
 * P24 多货主条码目录与全页管理：跨模块共享枚举/常量/文案（`P24_SPEC` §2/§13/§14）。
 * 只放不依赖既有目录 schema 的纯枚举与常量，供 catalog*.ts、扫码/设备/Web 契约共用。
 */

/** 两种发布态：参考资料发布 / 商品扫码可用发布（同一条目模型与版本管理）。 */
export const CATALOG_PUBLISH_KINDS = ['reference', 'scan_ready'] as const;
export const catalogPublishKindSchema = z.enum(CATALOG_PUBLISH_KINDS);
export type CatalogPublishKind = z.infer<typeof catalogPublishKindSchema>;

/** 上传范围：完整目录 / 新增修改（增量先与当前发布版合并成完整候选快照）。 */
export const CATALOG_IMPORT_SCOPES = ['full', 'incremental'] as const;
export const catalogImportScopeSchema = z.enum(CATALOG_IMPORT_SCOPES);
export type CatalogImportScope = z.infer<typeof catalogImportScopeSchema>;

/** 上传/解析任务状态（接收即持久化；失败/中断可查）。 */
export const CATALOG_IMPORT_TASK_STATUSES = ['received', 'parsed', 'failed', 'candidate_created'] as const;
export const catalogImportTaskStatusSchema = z.enum(CATALOG_IMPORT_TASK_STATUSES);
export type CatalogImportTaskStatus = z.infer<typeof catalogImportTaskStatusSchema>;

export const CATALOG_IMPORT_ERROR_MAX = 500;

/** 导入规则状态。 */
export const CATALOG_RULE_STATUSES = ['draft', 'active', 'superseded'] as const;
export const catalogRuleStatusSchema = z.enum(CATALOG_RULE_STATUSES);
export type CatalogRuleStatus = z.infer<typeof catalogRuleStatusSchema>;

/** 版本化规则支持的解析格式（旧 `whitespace_txt_v1` 仅走 `owner_capability.catalog` 兼容路径）。 */
export const CATALOG_RULE_FORMATS = ['xlsx_v1', 'csv_v1', 'delimited_txt_v1'] as const;
export const catalogRuleFormatSchema = z.enum(CATALOG_RULE_FORMATS);
export type CatalogRuleFormat = z.infer<typeof catalogRuleFormatSchema>;

/** 上传任务可记录的格式（含旧兼容 TXT 路径）。 */
export const CATALOG_FILE_FORMATS = [...CATALOG_RULE_FORMATS, 'whitespace_txt_v1'] as const;
export const catalogFileFormatSchema = z.enum(CATALOG_FILE_FORMATS);
export type CatalogFileFormat = z.infer<typeof catalogFileFormatSchema>;

/** 候选工作阶段（`catalog_versions.status` 保持 staging|validated|published 兼容；可发布态由服务端计算不落库）。 */
export const CATALOG_WORKFLOW_STAGES = [
  'parsing',
  'parse_failed',
  'awaiting_mapping',
  'awaiting_review',
  'submitted',
  'stale',
] as const;
export const catalogWorkflowStageSchema = z.enum(CATALOG_WORKFLOW_STAGES);
export type CatalogWorkflowStage = z.infer<typeof catalogWorkflowStageSchema>;

/** 候选内映射草稿状态。 */
export const CATALOG_CANDIDATE_MAPPING_STATUSES = [
  'mapped',
  'unmapped',
  'conflict',
  'pending',
  'invalid',
  'reuse',
] as const;
export const catalogCandidateMappingStatusSchema = z.enum(CATALOG_CANDIDATE_MAPPING_STATUSES);
export type CatalogCandidateMappingStatus = z.infer<typeof catalogCandidateMappingStatusSchema>;

/** 全局映射记忆状态。 */
export const CATALOG_GLOBAL_MAPPING_STATUSES = ['confirmed', 'invalid'] as const;
export const catalogGlobalMappingStatusSchema = z.enum(CATALOG_GLOBAL_MAPPING_STATUSES);

/** 映射来源（候选草稿、条目、映射记忆共用；DB 列 VARCHAR(24)）。 */
export const CATALOG_MAPPING_SOURCES = [
  'manual',
  'bulk_candidate',
  'template',
  'reuse',
  'memory',
  'publish',
  'correction',
  'legacy_copy',
  'key_migration',
] as const;
export const catalogMappingSourceSchema = z.enum(CATALOG_MAPPING_SOURCES);
export type CatalogMappingSource = z.infer<typeof catalogMappingSourceSchema>;

/** 来源组计算状态（Web 筛选项；`P24_SPEC` §15.2）。 */
export const CATALOG_GROUP_STATUSES = [
  'mapped',
  'unique_candidate',
  'no_candidate',
  'ambiguous',
  'conflict',
  'review',
  'invalid',
] as const;
export const catalogGroupStatusSchema = z.enum(CATALOG_GROUP_STATUSES);
export const catalogGroupFilterSchema = z.enum(['all', ...CATALOG_GROUP_STATUSES]);
export type CatalogGroupStatus = z.infer<typeof catalogGroupStatusSchema>;
export type CatalogGroupFilter = z.infer<typeof catalogGroupFilterSchema>;

/** 条码当前映射状态（查码/扫码/条目显示）。 */
export const CATALOG_ENTRY_MAPPING_STATUSES = ['mapped', 'unmapped', 'invalid', 'ambiguous'] as const;
export const catalogEntryMappingStatusSchema = z.enum(CATALOG_ENTRY_MAPPING_STATUSES);
export type CatalogEntryMappingStatus = z.infer<typeof catalogEntryMappingStatusSchema>;

/** 待核对标记：subject 与原因（`catalog_entry_review_marks`）。 */
export const CATALOG_REVIEW_SUBJECT_KINDS = ['scan_fact', 'job_item', 'bucket_selection'] as const;
export const catalogReviewSubjectKindSchema = z.enum(CATALOG_REVIEW_SUBJECT_KINDS);
export const CATALOG_REVIEW_REASONS = [
  'directory_corrected',
  'line_changed',
  'product_changed',
  'line_cancelled',
  'unmapped',
  'line_missing',
  'device_mismatch',
  'plan_changed',
] as const;
export const catalogReviewReasonSchema = z.enum(CATALOG_REVIEW_REASONS);
export const CATALOG_REVIEW_STATUSES = ['pending', 'resolved', 'dismissed'] as const;
export const catalogReviewStatusSchema = z.enum(CATALOG_REVIEW_STATUSES);
export type CatalogReviewReason = z.infer<typeof catalogReviewReasonSchema>;
export type CatalogReviewSubjectKind = z.infer<typeof catalogReviewSubjectKindSchema>;
export type CatalogReviewStatus = z.infer<typeof catalogReviewStatusSchema>;

/** 同 UUID 改正文/回传冲突证据原因（`scan_fact_conflicts`）。 */
export const SCAN_FACT_CONFLICT_REASONS = ['payload_mismatch', 'context_mismatch'] as const;
export const scanFactConflictReasonSchema = z.enum(SCAN_FACT_CONFLICT_REASONS);
export type ScanFactConflictReason = z.infer<typeof scanFactConflictReasonSchema>;

/** 模板上下文版本（硬校验：货主+合并后完整来源快照+来源键定义+模板版本+模板记录）。 */
export const CATALOG_TEMPLATE_VERSION = 'p24-map-v1' as const;
export const CATALOG_TEMPLATE_FORMATS = ['xlsx', 'csv'] as const;
export const catalogTemplateFormatSchema = z.enum(CATALOG_TEMPLATE_FORMATS);
export const CATALOG_TEMPLATE_SCOPES = ['pending', 'selected', 'all'] as const;
export const catalogTemplateScopeSchema = z.enum(CATALOG_TEMPLATE_SCOPES);
export const CATALOG_TEMPLATE_ERROR_PREVIEW_MAX = 500;
export const CATALOG_CANDIDATE_GROUP_PAGE_SIZES = [20, 50, 100] as const;
export const CATALOG_CANDIDATE_GROUP_DEFAULT_PAGE_SIZE = 20;
export const CATALOG_RULE_NOTE_MAX = 500;
export const CATALOG_CORRECTION_REASON_MAX = 500;

export const catalogP24Copy = {
  templateStale: '来源资料、商品分组规则或模板版本已变化，请重新生成模板并校验',
  revisionConflict: '候选修订已被他人修改，请重新预览后再应用',
  ruleRequired: '请选择已生效的导入规则',
  ruleInactive: '所选导入规则未生效，请先由管理员启用',
  scopeRequired: '请选择完整目录或新增/修改范围',
  unmappedHint: '未映射条码只能查询资料，不能作为有效商品扫码项',
  weightUnitUnknown: '存在重量单位未确认的条码，不能发布参考重量；请管理员确认单位后重建候选',
  weightUnitConfirmHint: '重量单位确认后需重新校验/重建候选（原草稿保留，不自动改写）',
  referencePublishHint: '参考资料发布后，未映射条码只能查询资料，不能作为有效商品扫码项',
  scanReadyPublishHint: '商品扫码可用发布要求完整目录所有条码都唯一对应有效商品',
  clearMappingHint: '清空候选内映射会移除已继承/已保存的候选草稿，不影响全局映射记忆与当前发布目录',
} as const;
