import { z } from 'zod';
import { businessDateSchema } from './business-date.ts';
import { stockBalanceSchema } from './inventory-posting.ts';
import { stockNextUnrecordedSchema, weightSourceSchema } from './stocktake.ts';

const code = z.string().min(1).max(80);
const integer = z.number().int().safe();
export const cycleTypeSchema = z.enum(['weekly', 'monthly', 'quarterly']);
export const cycleCountScopeKindSchema = z.enum(['area', 'products', 'sample']);
export const cycleCountStatusSchema = z.enum(['counting', 'completed', 'voided']);
export const cycleCountLayerSchema = z.enum(['aggregate', 'bucket']);
/** 明细读数筛选（P17-8）：服务端分页前过滤，整单统计与回写范围不变。 */
export const cycleCountReadingFilterSchema = z.enum(['all', 'unrecorded', 'changed']);
export const CYCLE_COUNT_MAX_PRODUCTS = 200;
export const CYCLE_COUNT_MAX_LINES = 2_000;
export const cycleTypeLabels = { weekly: '周盘', monthly: '月盘', quarterly: '季盘' } as const;
export const cycleCountScopeLabels = { area: '按区域', products: '指定商品', sample: '随机抽盘' } as const;
export const cycleCountStatusLabels = { counting: '盘点中', completed: '已完成', voided: '已作废' } as const;
export const cycleCountCopy = {
  title: '循环盘点',
  description: '按周、月、季抽盘库存；只暂停抽中的库存格，不锁全仓，差异按盘点结果记入库存。',
  create: '新建循环盘点',
  post: '记入库存',
  void: '作废',
  postTitle: '确认将实盘差异记入库存？',
  postDescription: '只对差异行写入库存与流水；零差异不写流水；记入库存后释放本次抽中的库存格。',
  voidTitle: '确认作废该循环盘点？',
  voidDescription: '作废不改库存、保留盘点开始时的库存与已录数据，并释放本次抽中的库存格。',
  layer: '库存层',
  layerAggregate: '按包数和吨数盘点',
  layerBucket: '按件重盘点',
  aggregateHint: '本次只抽盘按包数和吨数登记的库存，不盘按件重登记的库存。',
  bucketHint: '请按批号、等级和单件重量分别清点件数。本次只盘点按件重登记的库存。',
  bucketBlindUnsupported: '按件重抽盘暂不支持盲盘，请选择明盘。',
  bucketEmpty: '所选范围暂无按件重登记的库存，请核对仓库和商品。',
  bucket: '批号 / 等级 / 单件重量',
  pieces: '件数',
  bookPieces: '账面件数',
  actualPieces: '实盘件数',
  deltaPieces: '差异件数',
  areaRequired: '按区域抽盘必须选择区域',
  areaOnlyHint: '区域来自库存行「更新粗位置」填写；未填写区域的行不参与。',
  sampleHint: '随机抽盘按比例从该仓仍有余额的按包数和吨数登记库存中抽取，同一单可复算。',
  productsHint: '指定商品允许零账面行（用于发现盘盈）；停用但有库存的商品也可盘。',
  emptyScope: '所选范围在该仓库没有可盘库存，请调整范围',
  empty: '暂无循环盘点',
  lockedHint: '本次抽中的库存格在记入库存或作废前，暂停对按包数和吨数登记的库存进行确认、调整、撤销与更正；其他库存格不受影响。',
  stale: '盘点已变化，请刷新核对后重试；输入保留',
} as const;

export const cycleCountRowSchema = z.strictObject({
  id: z.string(),
  number: z.string(),
  warehouseCode: code,
  warehouseName: z.string(),
  inventoryLayer: cycleCountLayerSchema,
  cycleType: cycleTypeSchema,
  scopeKind: cycleCountScopeKindSchema,
  scopeArea: z.string().max(64).nullable(),
  samplePercent: integer.nullable(),
  businessDate: z.string(),
  status: cycleCountStatusSchema,
  snapshotAt: z.string(),
  snapshotHash: z.string(),
  revision: integer.nonnegative(),
  lineCount: integer.nonnegative(),
  recordedCount: integer.nonnegative(),
  /** 整单未盘行数 = lineCount − recordedCount；不受明细筛选影响。 */
  unrecordedCount: integer.nonnegative().optional(),
  changedCount: integer.nonnegative(),
  lockedCellCount: integer.nonnegative(),
  snapshotPackages: integer.nonnegative(),
  snapshotWeightGrams: integer.nonnegative(),
  actualPackages: integer.nonnegative(),
  actualWeightGrams: integer.nonnegative(),
  packagesDelta: integer,
  weightDeltaGrams: integer,
  createdBy: z.string(),
  createdAt: z.string(),
  closedAt: z.string().nullable(),
  closeReason: z.string().nullable(),
  operationId: z.string().nullable(),
  nextDueOn: z.string().nullable(),
});
export type CycleCountRow = z.infer<typeof cycleCountRowSchema>;

export const cycleCountLineSchema = z.strictObject({
  ownerCode: code,
  ownerName: z.string(),
  productCode: code,
  productName: z.string(),
  productModel: z.string().max(200).nullable(),
  /** 件重桶层行身份；聚合层行不返回。 */
  bucket: z
    .object({
      batchId: z.uuid().nullable(),
      batchNo: z.string().max(64).nullable(),
      grade: z.string().max(32).nullable(),
      pieceWeightGrams: z.number().int().positive(),
    })
    .optional(),
  snapshot: stockBalanceSchema,
  actual: stockBalanceSchema.nullable(),
  revision: integer.nonnegative(),
  packagesDelta: integer.nullable(),
  weightDeltaGrams: integer.nullable(),
  zeroBook: z.boolean(),
  /** P19：聚合层重量来源 estimated|manual；历史 NULL / 桶层不适用为 null/缺省。 */
  weightSource: weightSourceSchema.nullable().optional(),
});
export type CycleCountLine = z.infer<typeof cycleCountLineSchema>;

export const cycleCountQuerySchema = z.strictObject({
  page: z.coerce.number().int().min(1).max(100000).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(20),
  status: cycleCountStatusSchema.optional(),
  warehouseCode: code.optional(),
  inventoryLayer: cycleCountLayerSchema.optional(),
  cycleType: cycleTypeSchema.optional(),
  dateFrom: businessDateSchema.optional(),
  dateTo: businessDateSchema.optional(),
  keyword: z.string().trim().max(80).default(''),
  filter: cycleCountReadingFilterSchema.optional(),
});
/**
 * P6-4 只读精确行查询：聚合层按 ownerCode+productCode，桶层再加完整桶键。
 * 层与参数是否匹配由 API 按单据层校验（422 CYCLE_COUNT_LAYER_MISMATCH）。
 */
export const cycleCountLineKeyQuerySchema = z.strictObject({
  ownerCode: code,
  productCode: code,
  batchId: z.uuid().optional(),
  grade: z.string().trim().min(1).max(32).optional(),
  pieceWeightGrams: z.coerce.number().int().positive().multipleOf(100).optional(),
});
export const cycleCountListSchema = z.strictObject({ items: z.array(cycleCountRowSchema), total: integer.nonnegative() });
export const cycleCountLinesSchema = z.strictObject({
  items: z.array(cycleCountLineSchema),
  /** 兼容旧字段：当前筛选下的行数（含 keyword/filter）。 */
  total: integer.nonnegative(),
  /** 当前筛选（keyword + filter）命中行数；整单统计仍用详情字段。 */
  filteredTotal: integer.nonnegative(),
  /** P19：整单下一未盘定位；没有未盘行为 null。 */
  nextUnrecorded: stockNextUnrecordedSchema.nullable(),
});
export const createCycleCountSchema = z.strictObject({
  warehouseCode: code,
  inventoryLayer: cycleCountLayerSchema.default('aggregate'),
  cycleType: cycleTypeSchema,
  scopeKind: cycleCountScopeKindSchema,
  scopeArea: z.string().trim().max(64).nullable().default(null),
  samplePercent: z.number().int().min(1).max(100).nullable().default(null),
  productCodes: z
    .array(code)
    .min(1)
    .max(CYCLE_COUNT_MAX_PRODUCTS)
    .refine((values) => new Set(values).size === values.length, '商品不能重复')
    .optional(),
  businessDate: businessDateSchema.optional(),
});
export const saveCycleReadingSchema = z.strictObject({
  ownerCode: code,
  productCode: code,
  actual: stockBalanceSchema.strict(),
  expectedRevision: z.number().int().nonnegative(),
  /** P19：可选；缺省 manual；estimated 必须与服务端按快照公式重算一致。 */
  weightSource: weightSourceSchema.optional(),
});
/** 件重桶层逐桶录入：完整桶键由快照决定，客户端只报送件数与行版本。 */
export const saveCycleBucketReadingSchema = z.strictObject({
  ownerCode: code,
  productCode: code,
  batchId: z.uuid().nullable(),
  grade: z.string().trim().min(1).max(32).nullable(),
  pieceWeightGrams: z.number().int().positive().multipleOf(100),
  pieces: z.number().int().min(0).max(2_147_483_647),
  expectedRevision: z.number().int().nonnegative(),
});
export const cycleCountPreviewSchema = z.strictObject({
  cycleCount: cycleCountRowSchema,
  token: z.string(),
  blockers: z.array(z.strictObject({ code: z.string(), message: z.string() })),
});
export const postCycleCountSchema = z.strictObject({
  expectedToken: z.string().length(64),
  expectedRevision: z.number().int().nonnegative(),
  reason: z.string().trim().min(1, '记入库存原因必填').max(500),
});
export const voidCycleCountSchema = z.strictObject({
  expectedRevision: z.number().int().nonnegative(),
  reason: z.string().trim().min(1, '作废原因必填').max(500),
});
export const cycleCountDueSchema = z.strictObject({
  items: z.array(
    z.strictObject({
      warehouseCode: code,
      warehouseName: z.string(),
      cycleType: cycleTypeSchema.nullable(),
      lastCountedOn: z.string().nullable(),
      nextDueOn: z.string().nullable(),
      overdue: z.boolean(),
    }),
  ),
});
export type CycleCountQuery = z.infer<typeof cycleCountQuerySchema>;
export type CycleCountLineKeyQuery = z.infer<typeof cycleCountLineKeyQuerySchema>;
export type CreateCycleCount = z.input<typeof createCycleCountSchema>;
export type CycleCountPayload = z.output<typeof createCycleCountSchema>;
export type SaveCycleReading = z.infer<typeof saveCycleReadingSchema>;
export type SaveCycleBucketReading = z.infer<typeof saveCycleBucketReadingSchema>;
export type CycleCountPreview = z.infer<typeof cycleCountPreviewSchema>;
export type PostCycleCount = z.infer<typeof postCycleCountSchema>;
export type VoidCycleCount = z.infer<typeof voidCycleCountSchema>;
export type CycleCountDue = z.infer<typeof cycleCountDueSchema>;
