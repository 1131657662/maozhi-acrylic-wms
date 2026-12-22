import { z } from 'zod';
import {
  catalogGateSchema,
  catalogOwnerCodeSchema,
  catalogVersionId,
  catalogVersionSchema,
} from './catalog.ts';

/**
 * P5-3 独立条码目录（`P5_3_SPEC` §6、`P5_3_DESIGN` §5）。
 * owner 维度查询/上传/发布/历史/回放/导出；旧全局目录冻结只读并支持“复制为货主候选”。
 */
export const catalogOwnerQuerySchema = z.strictObject({ ownerCode: catalogOwnerCodeSchema.optional() });
export const catalogOwnerRequiredQuerySchema = z.strictObject({ ownerCode: catalogOwnerCodeSchema });

export const catalogOwnerOverviewSchema = z.object({
  ownerCode: catalogOwnerCodeSchema,
  ownerVersionNo: z.number().int().positive().nullable(),
  ownerActive: z.boolean(),
  ownerCatalogEnabled: z.boolean(),
  current: catalogVersionSchema.nullable(),
  revision: z.number().int().nonnegative(),
  gate: catalogGateSchema,
});
export type CatalogOwnerOverview = z.infer<typeof catalogOwnerOverviewSchema>;

export const catalogLegacyOverviewSchema = z.object({
  current: catalogVersionSchema.nullable(),
  revision: z.number().int().nonnegative(),
  versionCount: z.number().int().nonnegative(),
  entryCount: z.number().int().nonnegative(),
});
export type CatalogLegacyOverview = z.infer<typeof catalogLegacyOverviewSchema>;

export const catalogCopyInputSchema = z.strictObject({
  ownerCode: catalogOwnerCodeSchema,
  note: z.string().trim().max(500).nullable().optional(),
});
export type CatalogCopyInput = z.infer<typeof catalogCopyInputSchema>;

export const catalogCopyResultSchema = z.object({
  sourceVersionId: catalogVersionId,
  entryCount: z.number().int().nonnegative(),
  contentSha256: z.string(),
  version: catalogVersionSchema,
});
export type CatalogCopyResult = z.infer<typeof catalogCopyResultSchema>;

export const catalogSourceInfoSchema = z.object({
  versionId: catalogVersionId,
  sourceName: z.string(),
  encoding: z.string(),
  sha256: z.string(),
  bytes: z.number().int().nonnegative(),
});

export const catalogLegacyCopy = {
  immutable: '旧全局目录已停止更新，只能只读查看或复制为货主候选',
  notLegacy: '只有旧全局目录版本可以复制为货主候选',
  ownerRequired: '请选择要复制到的货主',
  ownerInactive: '货主已停用，不能复制目录',
  ownerCatalogDisabled: '该货主已关闭条码目录',
  noSource: '该版本没有可下载的原始文件',
  notFound: '目录版本不存在',
  schemaNotMigrated: '条码目录还未完成升级，请联系系统维护人员处理后再试',
} as const;
