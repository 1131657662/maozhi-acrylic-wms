import { z } from 'zod';
import { catalogAbandonmentSchema } from './catalog-candidates.ts';
import {
  catalogEntryMappingStatusSchema,
  catalogImportScopeSchema,
  catalogPublishKindSchema,
  catalogWorkflowStageSchema,
} from './catalog-p24-common.ts';

export const catalogVersionId = z.number().int().positive().max(2_147_483_647);
export const catalogOwnerCodeSchema = z.string().trim().min(1).max(80);
export const catalogEntrySchema = z.object({
  barcode: z.string(),
  sourceSpec: z.string().nullable(),
  weightGrams: z.number().int().positive(),
  catalogVersion: catalogVersionId,
  // P24 加性可选字段（旧版本/旧接口不返回；新条目返回来源组、商品快照与映射状态）。
  mappingStatus: catalogEntryMappingStatusSchema.nullable().optional(),
  productId: z.uuid().nullable().optional(),
  productCode: z.string().nullable().optional(),
  productName: z.string().nullable().optional(),
  productModel: z.string().nullable().optional(),
  productExternalCode: z.string().nullable().optional(),
  sourceGroupKey: z.string().nullable().optional(),
  sourceFields: z.record(z.string(), z.string().nullable()).optional(),
  rawWeightValue: z.string().nullable().optional(),
  weightUnit: z.enum(['kg', 'g', 't']).nullable().optional(),
  sourceRowNo: z.number().int().positive().nullable().optional(),
});
export const catalogDiffCountsSchema = z.object({
  added: z.number().int(),
  removed: z.number().int(),
  weight: z.number().int(),
  spec: z.number().int(),
  changed: z.number().int(),
  unchanged: z.number().int(),
});
export const catalogVersionSchema = z.object({
  versionId: catalogVersionId,
  uploadId: z.string(),
  status: z.enum(['validated', 'published', 'abandoned']),
  abandonment: catalogAbandonmentSchema.nullable().default(null),
  // P5-3：版本归属（旧全局目录 isLegacy=true、ownerCode/ownerVersionNo 为 null）。
  ownerCode: z.string().max(80).nullable().default(null),
  ownerVersionNo: z.number().int().positive().nullable().default(null),
  isLegacy: z.boolean().default(false),
  capabilityVersionId: z.uuid().nullable().default(null),
  baseVersionId: catalogVersionId.nullable(),
  baseRevision: z.number().int(),
  contentSha256: z.string(),
  sourceSha256: z.string(),
  entryCount: z.number().int(),
  specCount: z.number().int(),
  sourceName: z.string(),
  sourceKind: z.string().default('upload'),
  /** P23-14（K1b）：版本上传/发布时间统一 ISO-8601（UTC），与 trace 同口径。 */
  createdAt: z.iso.datetime(),
  publishedAt: z.iso.datetime().nullable(),
  diffCounts: catalogDiffCountsSchema,
  // P24 加性可选/默认字段（旧行/旧接口为 NULL/0；旧持久化幂等结果仍可按默认值解析）。
  candidateRevision: z.number().int().nonnegative().default(0),
  importScope: catalogImportScopeSchema.nullable().default(null),
  ruleId: z.uuid().nullable().default(null),
  ruleVersion: z.number().int().positive().nullable().default(null),
  sourceSnapshotSha256: z.string().nullable().default(null),
  mergedBaseVersionId: catalogVersionId.nullable().default(null),
  publishKind: catalogPublishKindSchema.nullable().default(null),
  correctionOfVersionId: catalogVersionId.nullable().default(null),
  correctionReason: z.string().nullable().default(null),
  submittedBy: z.string().nullable().default(null),
  submittedAt: z.iso.datetime().nullable().default(null),
  workflowStage: catalogWorkflowStageSchema.nullable().default(null),
  contentSchemaVersion: z.string().nullable().default(null),
  mappedCount: z.number().int().nonnegative().nullable().default(null),
  unmappedCount: z.number().int().nonnegative().nullable().default(null),
});
export const catalogUploadResultSchema = z.object({
  uploadId: z.string(),
  duplicate: z.boolean(),
  matchedVersionId: catalogVersionId.nullable(),
  message: z.string(),
  version: catalogVersionSchema.nullable(),
  ownerCode: z.string().max(80).nullable().optional(),
  ownerVersionNo: z.number().int().positive().nullable().optional(),
  capabilityVersionId: z.uuid().nullable().optional(),
  mappedCount: z.number().int().nonnegative().optional(),
  unmappedCount: z.number().int().nonnegative().optional(),
});
export const catalogGateSchema = z.object({
  allowed: z.boolean(),
  reasons: z.array(z.string()),
  legacyRequests: z.number().int(),
  unverifiedClients: z.number().int(),
});
export const catalogOverviewSchema = z.object({
  current: catalogVersionSchema.nullable(),
  revision: z.number().int(),
  gate: catalogGateSchema,
  ownerCode: z.string().max(80).nullable().default(null),
  isLegacy: z.boolean().default(false),
});
export const catalogPublishInputSchema = z.strictObject({
  baseRevision: z.number().int().nonnegative(),
  contentSha256: z.string().regex(/^[a-f0-9]{64}$/),
  /** P24：发布态（旧调用方可省略；P24 候选必填，见 P24_SPEC §10.1）。 */
  publishKind: catalogPublishKindSchema.optional(),
  /** P24：发布时的当前候选修订 CAS（最新已应用修订；旧调用方可省略）。 */
  expectedRevision: z.number().int().nonnegative().optional(),
});
export const catalogPublishResultSchema = z.object({
  activeVersion: catalogVersionId,
  revision: z.number().int(),
  operationId: z.string(),
  publishedAt: z.string(),
  ownerCode: z.string().max(80).nullable().default(null),
  ownerVersionNo: z.number().int().positive().nullable().default(null),
  publishKind: catalogPublishKindSchema.nullable().default(null),
  candidateRevision: z.number().int().nonnegative().nullable().default(null),
  mappedCount: z.number().int().nonnegative().nullable().default(null),
  unmappedCount: z.number().int().nonnegative().nullable().default(null),
  deletedCount: z.number().int().nonnegative().nullable().default(null),
});
export const catalogDiffRowSchema = z.object({
  barcode: z.string(),
  kind: z.enum(['added', 'removed', 'changed', 'unchanged']),
  oldSpec: z.string().nullable(),
  newSpec: z.string().nullable(),
  oldWeightGrams: z.number().nullable(),
  newWeightGrams: z.number().nullable(),
  weightChanged: z.boolean(),
  specChanged: z.boolean(),
  // P24 加性可选：商品归属变化与来源字段变化（同样文字/重量但归属不同必须可辨）。
  productChanged: z.boolean().optional(),
  oldProductName: z.string().nullable().optional(),
  newProductName: z.string().nullable().optional(),
  oldProductModel: z.string().nullable().optional(),
  newProductModel: z.string().nullable().optional(),
  oldProductExternalCode: z.string().nullable().optional(),
  newProductExternalCode: z.string().nullable().optional(),
  oldProductCode: z.string().nullable().optional(),
  newProductCode: z.string().nullable().optional(),
  oldMappingStatus: catalogEntryMappingStatusSchema.nullable().optional(),
  newMappingStatus: catalogEntryMappingStatusSchema.nullable().optional(),
  sourceChanged: z.boolean().optional(),
});
export const catalogGroupDiffCountsSchema = z.object({
  added: z.number().int().nonnegative(),
  removed: z.number().int().nonnegative(),
  changed: z.number().int().nonnegative(),
  unchanged: z.number().int().nonnegative(),
});
export const catalogDiffPageSchema = z.object({
  items: z.array(catalogDiffRowSchema),
  total: z.number(),
  baseVersionId: catalogVersionId.nullable(),
  // P24 加性可选：来源组计数单列、删除/新增样例（全量删除提示）。
  groupCounts: catalogGroupDiffCountsSchema.optional(),
  removedSamples: z.array(z.string()).max(20).optional(),
  addedSamples: z.array(z.string()).max(20).optional(),
});
export const catalogHistorySchema = z.object({ items: z.array(catalogVersionSchema), total: z.number() });
export const catalogEntryPageSchema = z.object({
  items: z.array(catalogEntrySchema),
  nextBarcode: z.string().nullable(),
  versionId: catalogVersionId,
  contentSha256: z.string(),
  entryCount: z.number(),
  entriesSha256: z.string().optional(),
  publishKind: catalogPublishKindSchema.nullable().optional(),
  mappedCount: z.number().int().nonnegative().optional(),
  unmappedCount: z.number().int().nonnegative().optional(),
});
export type CatalogVersion = z.infer<typeof catalogVersionSchema>;
export type CatalogDiffRow = z.infer<typeof catalogDiffRowSchema>;
export type CatalogUploadResult = z.infer<typeof catalogUploadResultSchema>;
