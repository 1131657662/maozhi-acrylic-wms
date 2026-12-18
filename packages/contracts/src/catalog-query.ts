import { z } from 'zod';
import { catalogOwnerCodeSchema, catalogVersionId } from './catalog.ts';
import {
  catalogEntryMappingStatusSchema,
  catalogPublishKindSchema,
} from './catalog-p24-common.ts';

export const CATALOG_SEARCH_PAGE_SIZE_OPTIONS = [50, 100, 200] as const;
export const CATALOG_SEARCH_DEFAULT_PAGE_SIZE = 50;
export const CATALOG_SEARCH_MAX_PAGE = 2000;
export const CATALOG_SEARCH_MAX_QUERY_LENGTH = 255;
export const CATALOG_BARCODE_MAX_LENGTH = 80;

const pageSizeSchema = z.coerce
  .number()
  .int()
  .refine((value) => CATALOG_SEARCH_PAGE_SIZE_OPTIONS.some((size) => size === value));
const barcodeQuerySchema = z.string().trim().min(1).max(CATALOG_BARCODE_MAX_LENGTH);

export const catalogSearchQuerySchema = z.object({
  /** 指定货主；省略时仅兼容旧全局目录只读（写路径/新 Web 必须显式传 ownerCode）。 */
  ownerCode: catalogOwnerCodeSchema.optional(),
  q: z.string().trim().max(CATALOG_SEARCH_MAX_QUERY_LENGTH).default(''),
  page: z.coerce.number().int().min(1).max(CATALOG_SEARCH_MAX_PAGE).default(1),
  pageSize: pageSizeSchema.default(CATALOG_SEARCH_DEFAULT_PAGE_SIZE),
});
export const catalogBarcodeQuerySchema = z.object({
  barcode: barcodeQuerySchema,
  /** 指定货主；省略时查码/轨迹仅回放旧全局目录，不跨货主。 */
  ownerCode: catalogOwnerCodeSchema.optional(),
});

export const catalogVersionContextSchema = z.object({
  versionId: catalogVersionId,
  status: z.literal('published'),
  revision: z.number().int().nonnegative(),
  publishKind: catalogPublishKindSchema.nullable().optional(),
});
const catalogQueryEntrySchema = z.object({
  barcode: z.string(),
  sourceSpec: z.string().nullable(),
  weightGrams: z.number().int().positive().max(1_000_000_000).multipleOf(100),
  // P24 加性可选：映射状态与商品/来源组快照（旧版本/旧接口不返回）。
  mappingStatus: catalogEntryMappingStatusSchema.nullable().optional(),
  productCode: z.string().nullable().optional(),
  productName: z.string().nullable().optional(),
  productModel: z.string().nullable().optional(),
  productExternalCode: z.string().nullable().optional(),
  sourceGroupKey: z.string().nullable().optional(),
});

export const catalogSearchResultSchema = z.object({
  version: catalogVersionContextSchema.nullable(),
  items: z.array(catalogQueryEntrySchema),
  total: z.number().int().nonnegative(),
  page: z.number().int().positive(),
  pageSize: pageSizeSchema,
});

const catalogSummaryWeightSchema = z.number().int().positive();
export const catalogSpecSummaryResultSchema = z.object({
  version: catalogVersionContextSchema.nullable(),
  items: z.array(
    z.object({
      sourceSpec: z.string().nullable(),
      barcodeCount: z.number().int().positive(),
      totalWeightGrams: catalogSummaryWeightSchema,
      minWeightGrams: catalogSummaryWeightSchema,
      maxWeightGrams: catalogSummaryWeightSchema,
      averageWeightGrams: catalogSummaryWeightSchema,
    }),
  ),
});

export const catalogBarcodeTraceResultSchema = z.object({
  barcode: z.string(),
  versions: z.array(
    z.object({
      versionId: catalogVersionId,
      status: z.enum(['validated', 'published', 'abandoned']),
      /**
       * P23-14（K1，加性可选/可空；服务端总返回）：货主内版本号（catalog_versions.owner_version_no）；
       * 旧全局版本/无法归属时为 null，不得用全局自增 version_id 替代。
       */
      ownerVersionNo: z.number().int().positive().nullable().optional(),
      sourceSpec: z.string().nullable(),
      /** 单位未确认的 P24 候选草稿（未发布）重量为 null；已发布版本仍为精确克重。 */
      weightGrams: catalogQueryEntrySchema.shape.weightGrams.nullable(),
      publishKind: catalogPublishKindSchema.nullable().optional(),
      contentSchemaVersion: z.string().nullable().optional(),
      mappingStatus: catalogEntryMappingStatusSchema.nullable().optional(),
      productName: z.string().nullable().optional(),
      productModel: z.string().nullable().optional(),
      productCode: z.string().nullable().optional(),
      productExternalCode: z.string().nullable().optional(),
      /** 当前档案是否已更名/停用（历史快照保持当时证据，不被当前名称替换）。 */
      currentProductName: z.string().nullable().optional(),
      currentProductModel: z.string().nullable().optional(),
      currentProductCode: z.string().nullable().optional(),
      currentProductActive: z.boolean().nullable().optional(),
      /** ISO-8601（UTC）；P23-14（K1b）起由服务端 isoDate 归一（K1b 契约 z.iso.datetime），前端用 listTime 展示。 */
      createdAt: z.iso.datetime(),
      publishedAt: z.iso.datetime().nullable(),
    }),
  ),
  firstVersionId: catalogVersionId.nullable(),
  lastVersionId: catalogVersionId.nullable(),
});

export const catalogLookupResultSchema = z.discriminatedUnion('found', [
  z.object({
    found: z.literal(true),
    barcode: z.string(),
    version: catalogVersionContextSchema,
    entry: catalogQueryEntrySchema.pick({
      sourceSpec: true,
      weightGrams: true,
      mappingStatus: true,
      productCode: true,
      productName: true,
      productModel: true,
      productExternalCode: true,
      sourceGroupKey: true,
    }),
    ownerCode: z.string().max(80).nullable().default(null),
    attribution: z.enum(['catalog', 'unmapped']).default('catalog'),
    product: z
      .object({
        id: z.uuid(),
        code: z.string().optional(),
        name: z.string(),
        model: z.string().nullable().optional(),
        externalCode: z.string().nullable(),
        active: z.boolean().optional(),
      })
      .nullable()
      .default(null),
    mappingStatus: catalogEntryMappingStatusSchema.nullable().optional(),
    sourceGroupKey: z.string().nullable().optional(),
    sourceFields: z.record(z.string(), z.string().nullable()).optional(),
    rawWeightValue: z.string().nullable().optional(),
    weightUnit: z.enum(['kg', 'g', 't']).nullable().optional(),
  }),
  z.object({
    found: z.literal(false),
    barcode: z.string(),
    version: catalogVersionContextSchema.nullable(),
    entry: z.null(),
    ownerCode: z.string().max(80).nullable().default(null),
    otherOwner: z.boolean().default(false),
  }),
]);

export type CatalogSearchQuery = z.infer<typeof catalogSearchQuerySchema>;
export type CatalogSearchResult = z.infer<typeof catalogSearchResultSchema>;
export type CatalogSpecSummaryResult = z.infer<typeof catalogSpecSummaryResultSchema>;
export type CatalogBarcodeTraceResult = z.infer<typeof catalogBarcodeTraceResultSchema>;
export type CatalogLookupResult = z.infer<typeof catalogLookupResultSchema>;
