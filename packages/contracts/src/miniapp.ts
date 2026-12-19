import { z } from 'zod';
import { catalogEntryMappingStatusSchema } from './catalog-p24-common.ts';
import { accountRoleSchema } from './identity.ts';
import { ownerCodesSchema } from './owner-filter.ts';
import { workEntryMethodSchema, workItemStatusSchema, workSourceSchema } from './work-list.ts';

/**
 * P13-WX（D1/D5/D6）：微信小程序只读投影。
 * - `/miniapp/me` 只返回账号/显示名/角色/绑定状态，绝不返回 OpenID、appid 或令牌。
 * - `/miniapp/work-history` 只读取当前账号自己的 `outbound_work_items.recorded_by`，
 *   不新建回执表；每条回执即同一作业项的服务端状态/时间。
 * - `/miniapp/catalog-lookup` 只查当前货主当前发布目录的单条条码，不返回内部 UUID/来源组键。
 */
export const MINIAPP_HISTORY_LIMITS = {
  defaultPageSize: 20,
  maxPageSize: 50,
  maxPage: 10_000,
} as const;

export const miniappMeSchema = z.strictObject({
  username: z.string(),
  displayName: z.string().nullable(),
  role: accountRoleSchema,
  miniappBound: z.boolean(),
  miniappLastLoginAt: z.iso.datetime().nullable(),
});
export type MiniappMe = z.infer<typeof miniappMeSchema>;

export const miniappWorkHistoryQuerySchema = z.strictObject({
  page: z.coerce.number().int().min(1).max(MINIAPP_HISTORY_LIMITS.maxPage).default(1),
  pageSize: z.coerce
    .number()
    .int()
    .min(1)
    .max(MINIAPP_HISTORY_LIMITS.maxPageSize)
    .default(MINIAPP_HISTORY_LIMITS.defaultPageSize),
});
export type MiniappWorkHistoryQuery = z.infer<typeof miniappWorkHistoryQuerySchema>;

export const miniappWorkHistoryItemSchema = z.strictObject({
  id: z.uuid(),
  orderId: z.string(),
  orderNo: z.string(),
  orderStatus: z.string(),
  ownerName: z.string().nullable(),
  warehouseCode: z.string(),
  customerName: z.string(),
  sessionId: z.uuid(),
  tripNo: z.number().int().positive().nullable(),
  attemptNo: z.number().int().positive(),
  sessionStatus: z.enum(['open', 'closed']),
  lineId: z.string(),
  lineNo: z.number().int().positive(),
  productName: z.string(),
  productModel: z.string().nullable(),
  barcode: z.string().nullable(),
  pieceCount: z.number().int(),
  weightGrams: z.number().int(),
  batchNo: z.string().nullable(),
  grade: z.string().nullable(),
  pieceWeightGrams: z.number().int(),
  source: workSourceSchema,
  entryMethod: workEntryMethodSchema,
  status: workItemStatusSchema,
  reviewStatus: z.literal('pending').nullable(),
  reviewReasons: z.array(z.string()),
  recordedAt: z.iso.datetime(),
  endedAt: z.iso.datetime().nullable(),
  /** 仅用于恢复/关联同一动作，不在界面显示内部值。 */
  clientKey: z.string().nullable(),
});
export type MiniappWorkHistoryItem = z.infer<typeof miniappWorkHistoryItemSchema>;

export const miniappWorkHistorySchema = z.strictObject({
  items: z.array(miniappWorkHistoryItemSchema),
  total: z.number().int().nonnegative(),
  page: z.number().int().positive(),
  pageSize: z.number().int().positive(),
});
export type MiniappWorkHistory = z.infer<typeof miniappWorkHistorySchema>;

export const miniappCatalogLookupQuerySchema = z.strictObject({
  ownerCode: z.string().trim().min(1).max(80),
  barcode: z
    .string()
    .min(1)
    .max(80)
    .refine((value) => value.trim().length > 0, '条码不能为空白'),
});
export type MiniappCatalogLookupQuery = z.infer<typeof miniappCatalogLookupQuerySchema>;

/** 最小只读投影：显示所需字段与重量/映射状态；不含任何内部 UUID、版本/来源组键或原始行。 */
export const miniappCatalogLookupSchema = z.strictObject({
  found: z.boolean(),
  barcode: z.string(),
  ownerCode: z.string(),
  sourceSpec: z.string().nullable(),
  weightGrams: z.number().int().positive().nullable(),
  mappingStatus: catalogEntryMappingStatusSchema.nullable(),
  productName: z.string().nullable(),
  productModel: z.string().nullable(),
  productCode: z.string().nullable(),
  productExternalCode: z.string().nullable(),
});
export type MiniappCatalogLookup = z.infer<typeof miniappCatalogLookupSchema>;

/**
 * P13-WX R3（§9.2）：小程序只读双层库存查询 `GET /api/v1/miniapp/stock`（仅 miniapp 会话）。
 * - `aggregate` 层来自聚合库存（按包/吨，Web 库存口径：`stock_aggregate`，旧库回退 `stock`）；
 * - `buckets` 层来自件重实桶 `stock_buckets`（`is_shadow=0` 且 `pieces>0`；排除影子桶与零库存桶，
 *   与 Web 库存列表桶层同口径；聚合层按 Web 同口径保留零库存行）；
 * - 两层各自独立分页/计数/汇总（`total` 为该层筛选后的总行数，`summary` 为该层全筛选集合计），
 *   不混层相加、不重复计算；同商品可同时出现在两层；
 * - 筛选 `owner`（逗号分隔货主编码，与既有列表 `owner` 参数同口径）、`warehouse`（仓库编码/名称包含）、
 *   `product`（商品编码/名称包含）、`keyword`（货主名称/仓库名称/商品编码/名称/型号，实桶层另含批号）。
 */
const miniappText = (max: number) => z.string().trim().max(max).default('');
const nonnegativeInteger = z.number().int().nonnegative();
export const MINIAPP_STOCK_LIMITS = {
  defaultPageSize: 20,
  maxPageSize: 100,
  maxPage: 10_000,
} as const;

export const miniappStockQuerySchema = z.strictObject({
  page: z.coerce.number().int().min(1).max(MINIAPP_STOCK_LIMITS.maxPage).default(1),
  pageSize: z.coerce
    .number()
    .int()
    .min(1)
    .max(MINIAPP_STOCK_LIMITS.maxPageSize)
    .default(MINIAPP_STOCK_LIMITS.defaultPageSize),
  owner: ownerCodesSchema,
  warehouse: miniappText(200),
  product: miniappText(200),
  keyword: miniappText(200),
});
export type MiniappStockQuery = z.infer<typeof miniappStockQuerySchema>;

/** 聚合层行（按包/吨）：字段与 Web 库存列表同名同口径；`layer='aggregate'` 标明来源层。 */
export const miniappStockAggregateRowSchema = z.strictObject({
  layer: z.literal('aggregate'),
  key: z.string(),
  warehouseCode: z.string(),
  warehouseName: z.string(),
  ownerCode: z.string(),
  ownerName: z.string(),
  productCode: z.string(),
  productName: z.string(),
  productModel: z.string().nullable(),
  packages: z.number().int().safe(),
  weightGrams: z.number().int().safe(),
});
export type MiniappStockAggregateRow = z.infer<typeof miniappStockAggregateRowSchema>;

/** 件重实桶层行（is_shadow=0）：`pieces` 为件数（1 件 = 1 包），`weightGrams = pieces × pieceWeightGrams`。 */
export const miniappStockBucketRowSchema = z.strictObject({
  layer: z.literal('bucket'),
  key: z.string(),
  warehouseCode: z.string(),
  warehouseName: z.string(),
  ownerCode: z.string(),
  ownerName: z.string(),
  productCode: z.string(),
  productName: z.string(),
  productModel: z.string().nullable(),
  batchNo: z.string().nullable(),
  grade: z.string().nullable(),
  pieceWeightGrams: z.number().int().positive(),
  pieces: z.number().int().safe(),
  weightGrams: z.number().int().safe(),
});
export type MiniappStockBucketRow = z.infer<typeof miniappStockBucketRowSchema>;

export const miniappStockAggregateSchema = z.strictObject({
  items: z.array(miniappStockAggregateRowSchema),
  total: nonnegativeInteger,
  page: z.number().int().positive(),
  pageSize: z.number().int().positive(),
  summary: z.strictObject({
    packages: z.number().int().safe(),
    weightGrams: z.number().int().safe(),
    productCount: nonnegativeInteger,
  }),
});
export const miniappStockBucketSchema = z.strictObject({
  items: z.array(miniappStockBucketRowSchema),
  total: nonnegativeInteger,
  page: z.number().int().positive(),
  pageSize: z.number().int().positive(),
  summary: z.strictObject({
    pieces: z.number().int().safe(),
    weightGrams: z.number().int().safe(),
    productCount: nonnegativeInteger,
  }),
});
export const miniappStockSchema = z.strictObject({
  asOf: z.iso.datetime(),
  aggregate: miniappStockAggregateSchema,
  buckets: miniappStockBucketSchema,
});
export type MiniappStock = z.infer<typeof miniappStockSchema>;

/**
 * P13-WX R3（§9.6）：已发布目录的货主候选 `GET /api/v1/miniapp/catalog-owners`（仅 miniapp 会话）。
 * 来源 = 目录货主当前发布指针（catalog_owner_heads → 已发布 catalog_versions）；
 * 只含已发布目录的货主（可无库存/无出库单），不返回未发布目录或无目录货主；UI 只显示 ownerName，不显示编码/UUID。
 */
export const MINIAPP_CATALOG_OWNERS_LIMITS = {
  defaultPageSize: 50,
  maxPageSize: 200,
  maxPage: 10_000,
} as const;
export const miniappCatalogOwnersQuerySchema = z.strictObject({
  keyword: miniappText(80),
  page: z.coerce.number().int().min(1).max(MINIAPP_CATALOG_OWNERS_LIMITS.maxPage).default(1),
  pageSize: z.coerce
    .number()
    .int()
    .min(1)
    .max(MINIAPP_CATALOG_OWNERS_LIMITS.maxPageSize)
    .default(MINIAPP_CATALOG_OWNERS_LIMITS.defaultPageSize),
});
export type MiniappCatalogOwnersQuery = z.infer<typeof miniappCatalogOwnersQuerySchema>;
export const miniappCatalogOwnerSchema = z.strictObject({
  ownerCode: z.string(),
  ownerName: z.string(),
});
export const miniappCatalogOwnersSchema = z.strictObject({
  items: z.array(miniappCatalogOwnerSchema),
  total: nonnegativeInteger,
  page: z.number().int().positive(),
  pageSize: z.number().int().positive(),
});
export type MiniappCatalogOwners = z.infer<typeof miniappCatalogOwnersSchema>;
