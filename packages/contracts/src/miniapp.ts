import { z } from 'zod';
import { catalogEntryMappingStatusSchema } from './catalog-p24-common.ts';
import { accountRoleSchema } from './identity.ts';
import { lineMeasureModeSchema } from './line-measure.ts';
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

/**
 * P13-WX S2（阶段 2）：按仓双层的服务端只读汇总 `GET /api/v1/miniapp/stock/warehouses`（仅 miniapp 会话）。
 * 与 `/miniapp/stock` 同源同口径：aggregate = stockReadTable（旧库回退 stock），buckets = stock_buckets
 * （is_shadow=0 且 pieces>0）；两层分别汇总、绝不相加。只返回至少一层有非零库存的仓库，按仓库编码排序。
 */
export const miniappStockAggregateSummarySchema = z.strictObject({
  packages: z.number().int().safe(),
  weightGrams: z.number().int().safe(),
  productCount: nonnegativeInteger,
});
export const miniappStockBucketSummarySchema = z.strictObject({
  pieces: z.number().int().safe(),
  weightGrams: z.number().int().safe(),
  productCount: nonnegativeInteger,
});
export const miniappStockWarehouseSchema = z.strictObject({
  warehouseCode: z.string(),
  warehouseName: z.string(),
  aggregate: miniappStockAggregateSummarySchema,
  buckets: miniappStockBucketSummarySchema,
});
export const miniappStockWarehousesSchema = z.strictObject({
  asOf: z.iso.datetime(),
  aggregate: miniappStockAggregateSummarySchema,
  buckets: miniappStockBucketSummarySchema,
  warehouses: z.array(miniappStockWarehouseSchema),
});
export type MiniappStockWarehouses = z.infer<typeof miniappStockWarehousesSchema>;

/**
 * P13-WX S2（阶段 2）：单据只读查询 `GET /api/v1/miniapp/docs/outbound|inbound`（仅 miniapp 会话）。
 * - 独立 miniapp 只读投影：不改旧 `/outbound`、`/inbound` 或 Web/PDA 列表语义；
 * - `keyword` 综合搜索：trim 后忽略大小写包含匹配（单头字段 OR 行字段），不搜 UUID/内部 ID/原始枚举；
 * - `owner` 逗号分隔货主编码精确 IN；`warehouse` 编码/名称包含；`status` 原始业务状态精确；
 * - `dateField=business`（默认）：业务日期 = effectiveBusinessDate（已含日期更正，回退 businessDate）；
 *   `dateField=created`：建单时间的 Asia/Shanghai 自然日。`dateFrom`/`dateTo` 为闭区间 YYYY-MM-DD；
 * - 出库无独立“计划日期”字段：不返回/不虚构 planDate，仅返回 businessDate/effectiveBusinessDate/createdAt；
 * - `matchedLines` 为命中 keyword 的行（服务端判定，避免前后端归一化不一致）；keyword 为空或仅命中单头时为 []。
 */
export const MINIAPP_DOC_LIMITS = {
  defaultPageSize: 10,
  maxPageSize: 50,
  maxPage: 10_000,
  keywordMaxLength: 80,
} as const;
const miniappDocText = (max: number) => z.string().trim().max(max).default('');
export const miniappDocsQuerySchema = z
  .strictObject({
    page: z.coerce.number().int().min(1).max(MINIAPP_DOC_LIMITS.maxPage).default(1),
    pageSize: z.coerce
      .number()
      .int()
      .min(1)
      .max(MINIAPP_DOC_LIMITS.maxPageSize)
      .default(MINIAPP_DOC_LIMITS.defaultPageSize),
    keyword: miniappDocText(MINIAPP_DOC_LIMITS.keywordMaxLength),
    owner: ownerCodesSchema,
    warehouse: miniappDocText(80),
    status: z.string().trim().min(1).max(32).optional(),
    dateField: z.enum(['business', 'created']).default('business'),
    dateFrom: z.iso.date().optional(),
    dateTo: z.iso.date().optional(),
  })
  .refine((value) => !(value.dateFrom && value.dateTo && value.dateFrom > value.dateTo), {
    message: '开始日期不能晚于结束日期',
    path: ['dateTo'],
  });
export type MiniappDocsQuery = z.infer<typeof miniappDocsQuerySchema>;

export const miniappDocOwnerFacetSchema = z.strictObject({
  ownerCode: z.string(),
  ownerName: z.string(),
});
export const miniappDocWarehouseFacetSchema = z.strictObject({
  warehouseCode: z.string(),
  warehouseName: z.string(),
});
export const miniappDocsFacetsSchema = z.strictObject({
  owners: z.array(miniappDocOwnerFacetSchema),
  warehouses: z.array(miniappDocWarehouseFacetSchema),
  statuses: z.array(z.string()),
});
export type MiniappDocsFacets = z.infer<typeof miniappDocsFacetsSchema>;

export const miniappDocOutboundLineSchema = z.strictObject({
  lineId: z.string(),
  lineNo: z.number().int().positive(),
  productCode: z.string(),
  productName: z.string(),
  productModel: z.string().nullable(),
  contractNo: z.string().nullable(),
  measureMode: lineMeasureModeSchema,
  batchNo: z.string().nullable(),
  grade: z.string().nullable(),
  packageType: z.string().nullable(),
  plannedPackages: z.number().int(),
  plannedWeightGrams: z.number().int(),
  scanPackages: z.number().int().nullable(),
  scanWeightGrams: z.number().int().nullable(),
  actualPackages: z.number().int(),
  actualWeightGrams: z.number().int(),
  remainingPackages: z.number().int(),
  remainingWeightGrams: z.number().int(),
  cancelledPackages: z.number().int(),
  cancelledWeightGrams: z.number().int(),
});
export type MiniappDocOutboundLine = z.infer<typeof miniappDocOutboundLineSchema>;

export const miniappDocOutboundItemSchema = z.strictObject({
  id: z.string(),
  orderNo: z.string(),
  status: z.string(),
  vehicleNo: z.string(),
  customerName: z.string(),
  ownerCode: z.string().nullable(),
  ownerName: z.string().nullable(),
  warehouseCode: z.string(),
  warehouseName: z.string().nullable(),
  businessDate: z.string().nullable(),
  effectiveBusinessDate: z.string().nullable(),
  createdAt: z.iso.datetime(),
  lineCount: nonnegativeInteger,
  plannedPackages: z.number().int(),
  plannedWeightGrams: z.number().int(),
  scanPackages: z.number().int().nullable(),
  scanWeightGrams: z.number().int().nullable(),
  actualPackages: z.number().int(),
  actualWeightGrams: z.number().int(),
  lines: z.array(miniappDocOutboundLineSchema),
  matchedLines: z.array(miniappDocOutboundLineSchema),
});
export type MiniappDocOutboundItem = z.infer<typeof miniappDocOutboundItemSchema>;

export const miniappDocsOutboundListSchema = z.strictObject({
  items: z.array(miniappDocOutboundItemSchema),
  total: nonnegativeInteger,
  page: z.number().int().positive(),
  pageSize: z.number().int().positive(),
  facets: miniappDocsFacetsSchema,
});
export type MiniappDocsOutboundList = z.infer<typeof miniappDocsOutboundListSchema>;

export const miniappDocInboundLineSchema = z.strictObject({
  lineId: z.string(),
  lineNo: z.number().int().positive(),
  productCode: z.string(),
  productName: z.string(),
  productModel: z.string().nullable(),
  batchNo: z.string().nullable(),
  grade: z.string().nullable(),
  measureMode: lineMeasureModeSchema,
  packageType: z.string().nullable(),
  packages: z.number().int(),
  weightGrams: z.number().int(),
});
export type MiniappDocInboundLine = z.infer<typeof miniappDocInboundLineSchema>;

export const miniappDocInboundItemSchema = z.strictObject({
  id: z.string(),
  receiptNo: z.string(),
  status: z.string().nullable(),
  postingState: z.string(),
  vehicleNo: z.string().nullable(),
  deliveryNo: z.string().nullable(),
  ownerCode: z.string(),
  ownerName: z.string(),
  warehouseCode: z.string(),
  warehouseName: z.string(),
  businessDate: z.string().nullable(),
  effectiveBusinessDate: z.string().nullable(),
  createdAt: z.iso.datetime(),
  lineCount: nonnegativeInteger,
  packages: z.number().int(),
  weightGrams: z.number().int(),
  lines: z.array(miniappDocInboundLineSchema),
  matchedLines: z.array(miniappDocInboundLineSchema),
});
export type MiniappDocInboundItem = z.infer<typeof miniappDocInboundItemSchema>;

export const miniappDocsInboundListSchema = z.strictObject({
  items: z.array(miniappDocInboundItemSchema),
  total: nonnegativeInteger,
  page: z.number().int().positive(),
  pageSize: z.number().int().positive(),
  facets: miniappDocsFacetsSchema,
});
export type MiniappDocsInboundList = z.infer<typeof miniappDocsInboundListSchema>;
