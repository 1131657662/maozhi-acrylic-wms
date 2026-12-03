import { z } from 'zod';
import { stockBalanceSchema } from './inventory-posting.ts';
import { discoveryMetadataSchema } from './stocktake-discovery.ts';

const code = z.string().min(1).max(80);
const status = z.enum(['counting', 'completed', 'voided']);
export const stocktakeModeSchema = z.enum(['open', 'blind']);
/** 盘点层：一张盘点单只盘一层，聚合层与桶层串行、互不覆盖。 */
export const inventoryLayerSchema = z.enum(['aggregate', 'bucket']);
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
  createdBy: z.string(),
  closedAt: z.string().nullable(),
  closeReason: z.string().nullable(),
  operationId: z.string().nullable(),
  snapshotPackages: z.number().int().safe(),
  snapshotWeightGrams: z.number().int().safe(),
  actualPackages: z.number().int().safe(),
  actualWeightGrams: z.number().int().safe(),
  packagesDelta: z.number().int().safe(),
  weightDeltaGrams: z.number().int().safe(),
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
export const stocktakeQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(100000).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(20),
  keyword: z.string().trim().max(80).default(''),
  status: status.optional(),
  warehouseCode: code.optional(),
  inventoryLayer: inventoryLayerSchema.optional(),
});
export const stocktakeListSchema = z.object({ items: z.array(stocktakeSchema), total: z.number().int() });
export const stocktakeLinesSchema = z.object({ items: z.array(stocktakeLineSchema), total: z.number().int() });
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
