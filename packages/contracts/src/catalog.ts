import { z } from 'zod';
import { catalogAbandonmentSchema } from './catalog-candidates.ts';

export const catalogVersionId = z.number().int().positive().max(2_147_483_647);
export const catalogOwnerCodeSchema = z.string().trim().min(1).max(80);
export const catalogEntrySchema = z.object({
  barcode: z.string(),
  sourceSpec: z.string().nullable(),
  weightGrams: z.number().int().positive(),
  catalogVersion: catalogVersionId,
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
});
export const catalogPublishResultSchema = z.object({
  activeVersion: catalogVersionId,
  revision: z.number().int(),
  operationId: z.string(),
  publishedAt: z.string(),
  ownerCode: z.string().max(80).nullable().default(null),
  ownerVersionNo: z.number().int().positive().nullable().default(null),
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
});
export const catalogDiffPageSchema = z.object({
  items: z.array(catalogDiffRowSchema),
  total: z.number(),
  baseVersionId: catalogVersionId.nullable(),
});
export const catalogHistorySchema = z.object({ items: z.array(catalogVersionSchema), total: z.number() });
export const catalogEntryPageSchema = z.object({
  items: z.array(catalogEntrySchema),
  nextBarcode: z.string().nullable(),
  versionId: catalogVersionId,
  contentSha256: z.string(),
  entryCount: z.number(),
});
export type CatalogVersion = z.infer<typeof catalogVersionSchema>;
export type CatalogDiffRow = z.infer<typeof catalogDiffRowSchema>;
export type CatalogUploadResult = z.infer<typeof catalogUploadResultSchema>;
