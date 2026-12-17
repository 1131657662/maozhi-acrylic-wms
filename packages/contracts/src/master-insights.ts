import { z } from 'zod';
import { masterCatalogSchema } from './master-data.ts';

/**
 * P11-1 基础资料只读聚合：页签计数/数据质量（single request）、跨资料搜索、停用前引用摘要。
 * 全部只读、登录态、admin/operator 同权；不改库存/单据/审计写链。
 */
export const masterCountSchema = z.object({
  active: z.number().int().nonnegative(),
  inactive: z.number().int().nonnegative(),
});
export const masterQualitySchema = z.object({
  productsMissingCategory: z.number().int().nonnegative(),
  customersMissingContact: z.number().int().nonnegative(),
  ownersMissingContact: z.number().int().nonnegative(),
  duplicateNames: z.number().int().nonnegative(),
  /**
   * P23-09（K4，可选增量）：重名档案行数按客户/货主/仓库分项；三项之和等于 duplicateNames。
   * 汇总仍覆盖全部未删除档案（含停用商品/停用货主商品）；无法核实时可省略本字段并保留合计。
   */
  duplicateNamesBy: z
    .object({
      customers: z.number().int().nonnegative(),
      owners: z.number().int().nonnegative(),
      warehouses: z.number().int().nonnegative(),
    })
    .optional(),
  duplicateExternalCodes: z.number().int().nonnegative(),
});
export const masterSummarySchema = z.object({
  generatedAt: z.iso.datetime(),
  catalogs: z.object({
    products: masterCountSchema,
    categories: masterCountSchema,
    warehouses: masterCountSchema,
    customers: masterCountSchema,
    owners: masterCountSchema,
    vehicles: masterCountSchema,
  }),
  quality: masterQualitySchema,
});
export type MasterSummary = z.infer<typeof masterSummarySchema>;

export const MASTER_SEARCH_MAX_LENGTH = 50;
export const MASTER_SEARCH_DEFAULT_LIMIT = 5;
export const MASTER_SEARCH_MAX_LIMIT = 20;
export const masterSearchQuerySchema = z.strictObject({
  q: z.string().trim().min(1).max(MASTER_SEARCH_MAX_LENGTH),
  limit: z.coerce.number().int().min(1).max(MASTER_SEARCH_MAX_LIMIT).default(MASTER_SEARCH_DEFAULT_LIMIT),
});
/** 搜索/引用摘要的目录集合：6 类基础资料（含货主）之外的车辆。 */
export const masterInsightCatalogSchema = z.enum([
  'products',
  'categories',
  'warehouses',
  'customers',
  'owners',
  'suppliers',
  'vehicles',
]);
export type MasterInsightCatalog = z.infer<typeof masterInsightCatalogSchema>;
export const masterSearchHitSchema = z.object({
  /** 货主不返回编码（界面不展示）；商品编码是内部 UUID，也不返回。 */
  code: z.string().nullable().optional(),
  name: z.string(),
  contact: z.string().nullable().optional(),
  address: z.string().nullable().optional(),
  ownerName: z.string().nullable().optional(),
  /** P23-07（K3，可选增量）：商品规格；非商品省略。 */
  model: z.string().max(200).nullable().optional(),
  /** P23-07（K3，可选增量）：可显示的外部编码；空省略，非商品省略。 */
  externalCode: z.string().max(80).nullable().optional(),
  /**
   * P23-07（K3，可选增量）：仅供程序定位的稳定引用（商品为 product_id，客户/货主/仓库/分类为 code，
   * 车辆无业务编码，不返回 ref，车辆用现有 keyword/name（车牌）定位；不得用内部 id 冒充编码）。
   * 不得展示、导出或进入 DOM/日志/错误提示。
   */
  ref: z.string().max(200).nullable().optional(),
});
export type MasterSearchHit = z.infer<typeof masterSearchHitSchema>;
export const masterSearchGroupSchema = z.object({
  catalog: masterInsightCatalogSchema,
  total: z.number().int().nonnegative(),
  items: z.array(masterSearchHitSchema),
});
export const masterSearchResultSchema = z.object({
  q: z.string(),
  groups: z.array(masterSearchGroupSchema),
});
export type MasterSearchResult = z.infer<typeof masterSearchResultSchema>;

export const masterReferenceKinds = ['inbound', 'outbound', 'stocktake', 'cycle_count', 'adjustment'] as const;
export const masterReferenceDocumentSchema = z.object({
  kind: z.enum(masterReferenceKinds),
  documentNo: z.string(),
});
export const MASTER_REFERENCE_DOCUMENT_LIMIT = 20;
export const masterReferenceSummarySchema = z.object({
  catalog: masterCatalogSchema,
  code: z.string(),
  name: z.string(),
  documents: z.array(masterReferenceDocumentSchema),
  totalDocuments: z.number().int().nonnegative(),
  /** 单据超过展示上限时为 true（totalDocuments 仍为完整数）。 */
  truncated: z.boolean(),
  /** 分类：引用商品数；货主：该货主商品数。 */
  productCount: z.number().int().nonnegative().optional(),
  /** 仓库/货主：聚合库存包吨与实桶件数（无库存时不返回）。 */
  stock: z
    .object({
      packages: z.number().int(),
      weightTonnes: z.number(),
      pieces: z.number().int(),
    })
    .optional(),
  checkedAt: z.iso.datetime(),
});
export type MasterReferenceSummary = z.infer<typeof masterReferenceSummarySchema>;

/** 每页签导出 CSV：服务端生成，上限 20,000 行，超出 422 EXPORT_TOO_LARGE，不落库。 */
export const MASTER_EXPORT_MAX_ROWS = 20_000;
