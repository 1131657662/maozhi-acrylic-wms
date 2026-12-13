import { z } from 'zod';
import { stockBalanceSchema } from './inventory-posting.ts';
import { discoveryMetadataSchema } from './stocktake-discovery.ts';

const code = z.string().min(1).max(80);
const status = z.enum(['counting', 'completed', 'voided']);
export const stocktakeModeSchema = z.enum(['open', 'blind']);
/** 盘点层：一张盘点单只盘一层，聚合层与桶层串行、互不覆盖。 */
export const inventoryLayerSchema = z.enum(['aggregate', 'bucket']);
/**
 * 明细读数筛选（P17-8）：`all` 全部、`unrecorded` 未盘（空=未盘）、`changed` 有差异。
 * 只在服务端分页前过滤明细返回行；整单统计与回写范围不受影响。
 */
export const stocktakeReadingFilterSchema = z.enum(['all', 'unrecorded', 'changed']);
export const createStocktakeSchema = z.strictObject({
  warehouseCode: code,
  inventoryLayer: inventoryLayerSchema.default('aggregate'),
  mode: stocktakeModeSchema.default('open'),
  productCodes: z
    .array(code)
    .min(1)
    .max(100)
    .refine((v) => new Set(v).size === v.length, '商品不能重复')
    .optional(),
});
export const stocktakeSchema = z.object({
  id: z.uuid(),
  number: z.string(),
  warehouseCode: code,
  warehouseName: z.string(),
  scope: z.enum(['warehouse', 'products']),
  inventoryLayer: inventoryLayerSchema.default('aggregate'),
  mode: stocktakeModeSchema.default('open'),
  revealedAt: z.string().nullable().default(null),
  status,
  snapshotAt: z.string(),
  snapshotHash: z.string(),
  revision: z.number().int(),
  lineCount: z.number().int(),
  recordedCount: z.number().int(),
  changedCount: z.number().int(),
  /** 整单未盘行数 = lineCount − recordedCount；整单统计，不受明细筛选影响。 */
  unrecordedCount: z.number().int().nonnegative().optional(),
  createdBy: z.string(),
  closedAt: z.string().nullable(),
  closeReason: z.string().nullable(),
  /** 作废操作人（只读，来源为作废审计）；已完成/进行中为 null。 */
  voidedBy: z.string().nullable().optional(),
  operationId: z.string().nullable(),
  snapshotPackages: z.number().int().safe(),
  snapshotWeightGrams: z.number().int().safe(),
  actualPackages: z.number().int().safe(),
  actualWeightGrams: z.number().int().safe(),
  packagesDelta: z.number().int().safe(),
  weightDeltaGrams: z.number().int().safe(),
});
/** 进行中盘点摘要项：不受列表筛选影响；盲盘未揭示不返回差异行数（changedCount 缺省）。 */
export const stocktakeInProgressItemSchema = z.object({
  id: z.uuid(),
  number: z.string(),
  warehouseCode: code,
  warehouseName: z.string(),
  inventoryLayer: inventoryLayerSchema,
  mode: stocktakeModeSchema,
  startedAt: z.string(),
  pausedHours: z.number().nonnegative(),
  lineCount: z.number().int().nonnegative(),
  recordedCount: z.number().int().nonnegative(),
  unrecordedCount: z.number().int().nonnegative(),
  changedCount: z.number().int().nonnegative().optional(),
  overdue: z.boolean(),
});
export const stocktakeInProgressSummarySchema = z.object({
  status: z.enum(['ok', 'unavailable']),
  items: z.array(stocktakeInProgressItemSchema),
});
export const stocktakeLineSchema = z.object({
  discovery: discoveryMetadataSchema.optional(),
  productCode: code,
  productName: z.string(),
  /** 商品型号（桶层展示用；聚合层可缺省）。 */
  productModel: z.string().max(200).nullable().optional(),
  /** 桶层行身份；聚合层行不返回。 */
  bucket: z
    .object({
      ownerCode: code,
      ownerName: z.string(),
      batchId: z.uuid().nullable(),
      batchNo: z.string().nullable(),
      grade: z.string().max(32).nullable(),
      pieceWeightGrams: z.number().int().positive(),
    })
    .optional(),
  snapshot: stockBalanceSchema,
  actual: stockBalanceSchema.nullable(),
  revision: z.number().int(),
  packagesDelta: z.number().int().nullable(),
  weightDeltaGrams: z.number().int().nullable(),
});
/** F-11：盘点查询改为严格对象，未知参数 422（中文），不再静默忽略。 */
export const stocktakeQuerySchema = z.strictObject({
  page: z.coerce.number().int().min(1).max(100000).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(20),
  keyword: z.string().trim().max(80).default(''),
  status: status.optional(),
  warehouseCode: code.optional(),
  inventoryLayer: inventoryLayerSchema.optional(),
  filter: stocktakeReadingFilterSchema.optional(),
});
export const stocktakeListSchema = z.object({
  items: z.array(stocktakeSchema),
  /** 计数失败时省略（总数未知），不得用本页行数伪装总数。 */
  total: z.number().int().optional(),
  countStatus: z.enum(['ok', 'unavailable']).default('ok'),
  /** 进行中摘要不受筛选影响；失败时 status=unavailable 且 items=[]，不阻断列表。 */
  inProgressSummary: stocktakeInProgressSummarySchema,
});
export const stocktakeLinesSchema = z.object({
  items: z.array(stocktakeLineSchema),
  /** 兼容旧字段：当前筛选下的行数（含 keyword/filter）。 */
  total: z.number().int(),
  /** 当前筛选（keyword + filter）命中行数；整单统计仍用详情/预览字段。 */
  filteredTotal: z.number().int(),
});
export const saveReadingSchema = z.strictObject({
  expectedRevision: z.number().int().nonnegative(),
  actual: stockBalanceSchema.strict(),
});
/** 桶层逐桶录入：完整桶键由快照决定，客户端只报送件数与行版本。 */
export const saveBucketReadingSchema = z.strictObject({
  ownerCode: code,
  productCode: code,
  batchId: z.uuid().nullable(),
  grade: z.string().trim().min(1).max(32).nullable(),
  pieceWeightGrams: z.number().int().positive().multipleOf(100),
  pieces: z.number().int().min(0).max(2_147_483_647),
  expectedRevision: z.number().int().nonnegative(),
});
export const unpostedDocumentSchema = z.object({
  kind: z.enum(['inbound', 'outbound']),
  id: z.string(),
  number: z.string(),
  status: z.string(),
  packages: z.number().int(),
  weightGrams: z.number().int(),
  scannedPackages: z.number().int().nullable(),
  scannedWeightGrams: z.number().int().nullable(),
  receivedRecords: z.number().int().nonnegative().nullable().default(null),
  lastReceivedAt: z.iso.datetime().nullable().default(null),
  unreceivedRecords: z.number().int().nonnegative().nullable().default(null),
  revision: z.number().int(),
});
export const stocktakePreviewSchema = z.object({
  stocktake: stocktakeSchema,
  token: z.string(),
  unposted: z.array(unpostedDocumentSchema),
  blockers: z.array(z.object({ code: z.string(), message: z.string() })),
});
export const stocktakePostSchema = z.strictObject({
  expectedToken: z.string().length(64),
  reason: z.string().trim().min(1, '回写原因必填').max(500),
  acknowledgeSnapshotBasis: z.boolean().default(false),
});
export const voidStocktakeSchema = z.strictObject({
  expectedRevision: z.number().int().nonnegative(),
  reason: z.string().trim().min(1, '作废原因必填').max(500),
});
export type Stocktake = z.infer<typeof stocktakeSchema>;
export type StocktakeLine = z.infer<typeof stocktakeLineSchema>;
export type StocktakePreview = z.infer<typeof stocktakePreviewSchema>;
export type CreateStocktake = z.input<typeof createStocktakeSchema>;
export type SaveReading = z.infer<typeof saveReadingSchema>;
export type SaveBucketReading = z.infer<typeof saveBucketReadingSchema>;
export type StocktakePost = z.infer<typeof stocktakePostSchema>;
export type StocktakeQuery = z.infer<typeof stocktakeQuerySchema>;
