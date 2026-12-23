import { z } from 'zod';

/**
 * P3-3b2b-3 聚合库存切桶（切换运行）契约。
 * 只处理 live 聚合 cell（source_del_flag=0）；影子桶 is_shadow=1 不计入任何库存口径；
 * 提升只写同一 stock.bucket_switch 操作的成对流水，聚合 cell 置 0、总量守恒。
 */
const quantity = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
const grams = z.number().int().positive().multipleOf(100).max(9_999_999_999);
const intMax = 2_147_483_647;

export const bucketSwitchRunStatusSchema = z.enum(['shadow', 'promoted', 'aborted', 'superseded']);
export type BucketSwitchRunStatus = z.infer<typeof bucketSwitchRunStatusSchema>;
export const bucketSwitchSourceTypeSchema = z.enum(['rebuild', 'count']);
export type BucketSwitchSourceType = z.infer<typeof bucketSwitchSourceTypeSchema>;

export const bucketSwitchStatusLabels: Record<BucketSwitchRunStatus, string> = {
  shadow: '临时记录核对中',
  promoted: '已转换',
  aborted: '已中止',
  superseded: '已被重新处理',
};
export const bucketSwitchSourceLabels: Record<BucketSwitchSourceType, string> = {
  rebuild: '可重建（按件重入库证据）',
  count: '需实盘（按现场件数）',
};

/** 可切 live 聚合 cell 列表：keyset 游标按 仓 + 货主 + 商品 升序。 */
export const bucketSwitchCellQuerySchema = z.strictObject({
  warehouseCode: z.string().trim().max(80).default(''),
  ownerCode: z.string().trim().max(80).default(''),
  productKeyword: z.string().trim().max(200).default(''),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  cursor: z.string().max(400).optional(),
});
export type BucketSwitchCellQuery = z.infer<typeof bucketSwitchCellQuerySchema>;

export const bucketSwitchRunRefSchema = z.strictObject({
  id: z.uuid(),
  status: bucketSwitchRunStatusSchema,
});
export type BucketSwitchRunRef = z.infer<typeof bucketSwitchRunRefSchema>;

export const bucketSwitchCellSchema = z.strictObject({
  warehouseCode: z.string(),
  warehouseName: z.string(),
  ownerCode: z.string(),
  ownerName: z.string(),
  productCode: z.string(),
  productName: z.string(),
  productModel: z.string().nullable(),
  packages: quantity,
  weightGrams: quantity,
  canRebuild: z.boolean(),
  rebuildBlockers: z.array(z.string()),
  run: bucketSwitchRunRefSchema.nullable(),
  stocktakePaused: z.boolean(),
});
export type BucketSwitchCell = z.infer<typeof bucketSwitchCellSchema>;

export const bucketSwitchCellListSchema = z.strictObject({
  items: z.array(bucketSwitchCellSchema),
  nextCursor: z.string().nullable(),
});
export type BucketSwitchCellList = z.infer<typeof bucketSwitchCellListSchema>;

/** 候选桶键：完整桶键 = 批次（可空）+ 等级（可空，无批号=无等级）+ 具体单件重量（100g）。 */
export const bucketSwitchCandidateSchema = z
  .strictObject({
    batchId: z.uuid().nullable(),
    grade: z.string().trim().min(1).max(32).nullable(),
    pieceWeightGrams: grams,
    pieces: z.number().int().positive().max(intMax),
  })
  .refine((value) => value.batchId !== null || value.grade === null, '无批次时不能填写等级');
export type BucketSwitchCandidate = z.infer<typeof bucketSwitchCandidateSchema>;
export const bucketSwitchCandidatesSchema = z.array(bucketSwitchCandidateSchema).max(500);

export const bucketSwitchCandidateRowSchema = z.strictObject({
  batchId: z.uuid().nullable(),
  batchNo: z.string().nullable(),
  grade: z.string().nullable(),
  pieceWeightGrams: grams,
  pieces: quantity,
  weightGrams: quantity,
});
export type BucketSwitchCandidateRow = z.infer<typeof bucketSwitchCandidateRowSchema>;

export const bucketSwitchBlockerSchema = z.strictObject({
  code: z.string(),
  message: z.string(),
});
export type BucketSwitchBlocker = z.infer<typeof bucketSwitchBlockerSchema>;

export const bucketSwitchPreviewInputSchema = z.strictObject({
  warehouseCode: z.string().min(1).max(80),
  ownerCode: z.string().min(1).max(80),
  productCode: z.string().min(1).max(80),
  sourceType: bucketSwitchSourceTypeSchema,
  candidates: bucketSwitchCandidatesSchema.default([]),
});
export type BucketSwitchPreviewInput = z.infer<typeof bucketSwitchPreviewInputSchema>;

export const bucketSwitchCellDetailSchema = z.strictObject({
  warehouseCode: z.string(),
  warehouseName: z.string(),
  ownerCode: z.string(),
  ownerName: z.string(),
  productCode: z.string(),
  productName: z.string(),
  productModel: z.string().nullable(),
  packages: quantity,
  weightGrams: quantity,
});
export type BucketSwitchCellDetail = z.infer<typeof bucketSwitchCellDetailSchema>;

export const bucketSwitchPreviewSchema = z.strictObject({
  cell: bucketSwitchCellDetailSchema,
  watermark: quantity,
  sourceType: bucketSwitchSourceTypeSchema,
  candidates: z.array(bucketSwitchCandidateRowSchema),
  totals: z.strictObject({ pieces: quantity, weightGrams: quantity }),
  reconciliation: z.strictObject({
    expectedPackages: quantity,
    expectedWeightGrams: quantity,
    candidatePieces: quantity,
    candidateWeightGrams: quantity,
    packagesDiff: z.number().int(),
    weightGramsDiff: z.number().int(),
    matches: z.boolean(),
  }),
  blockers: z.array(bucketSwitchBlockerSchema),
  run: bucketSwitchRunRefSchema.nullable(),
  stocktakePaused: z.boolean(),
});
export type BucketSwitchPreview = z.infer<typeof bucketSwitchPreviewSchema>;

/** 建影子 run：expected 为预检时的乐观值；服务端在锁内重新校验，变化即 409 BUCKET_SWITCH_STALE。 */
export const bucketSwitchCreateSchema = z.strictObject({
  warehouseCode: z.string().min(1).max(80),
  ownerCode: z.string().min(1).max(80),
  productCode: z.string().min(1).max(80),
  sourceType: bucketSwitchSourceTypeSchema,
  candidates: bucketSwitchCandidatesSchema.default([]),
  expectedPackages: quantity,
  expectedWeightGrams: quantity,
  reason: z.string().trim().min(1, '切换原因必填').max(500),
});
export type BucketSwitchCreate = z.infer<typeof bucketSwitchCreateSchema>;

export const bucketSwitchRunSchema = z.strictObject({
  id: z.uuid(),
  status: bucketSwitchRunStatusSchema,
  warehouseCode: z.string(),
  warehouseName: z.string(),
  ownerCode: z.string(),
  ownerName: z.string(),
  productCode: z.string(),
  productName: z.string(),
  productModel: z.string().nullable(),
  expectedPackages: quantity,
  expectedWeightGrams: quantity,
  watermark: quantity,
  createdBy: z.string(),
  createdAt: z.string(),
  promotedAt: z.string().nullable(),
  reopenedFromRunId: z.uuid().nullable(),
  supersededByRunId: z.uuid().nullable(),
  supersededAt: z.string().nullable(),
  supersededBy: z.string().nullable(),
  shadow: z.strictObject({ pieces: quantity, weightGrams: quantity }),
});
export type BucketSwitchRun = z.infer<typeof bucketSwitchRunSchema>;

export const bucketSwitchEventSchema = z.strictObject({
  action: z.string(),
  actor: z.string(),
  createdAt: z.string(),
  reason: z.string().nullable(),
});

export const bucketSwitchRunDetailSchema = z.strictObject({
  run: bucketSwitchRunSchema,
  shadowRows: z.array(bucketSwitchCandidateRowSchema),
  events: z.array(bucketSwitchEventSchema),
});
export type BucketSwitchRunDetail = z.infer<typeof bucketSwitchRunDetailSchema>;

export const bucketSwitchRunQuerySchema = z.strictObject({
  status: bucketSwitchRunStatusSchema.optional(),
  warehouseCode: z.string().trim().max(80).default(''),
  ownerCode: z.string().trim().max(80).default(''),
  productCode: z.string().trim().max(80).default(''),
  page: z.coerce.number().int().min(1).max(100000).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(50),
});
export type BucketSwitchRunQuery = z.infer<typeof bucketSwitchRunQuerySchema>;

export const bucketSwitchRunListSchema = z.strictObject({
  items: z.array(bucketSwitchRunSchema),
  total: quantity,
  page: z.number().int().positive(),
  pageSize: z.number().int().positive(),
});
export type BucketSwitchRunList = z.infer<typeof bucketSwitchRunListSchema>;

export const bucketSwitchReconcileSchema = z.strictObject({
  run: bucketSwitchRunSchema,
  current: z.strictObject({ packages: quantity, weightGrams: quantity }),
  watermark: quantity,
  shadow: z.strictObject({ pieces: quantity, weightGrams: quantity }),
  blockers: z.array(bucketSwitchBlockerSchema),
  canPromote: z.boolean(),
});
export type BucketSwitchReconcile = z.infer<typeof bucketSwitchReconcileSchema>;

export const bucketSwitchReasonSchema = z.strictObject({
  reason: z.string().trim().min(1, '原因必填').max(500),
});
export type BucketSwitchReason = z.infer<typeof bucketSwitchReasonSchema>;

export const bucketSwitchPromoteResultSchema = z.strictObject({
  run: bucketSwitchRunSchema,
  operationId: z.uuid(),
  aggregate: z.strictObject({ packages: quantity, weightGrams: quantity }),
  bucket: z.strictObject({ pieces: quantity, weightGrams: quantity }),
  conserved: z.boolean(),
});
export type BucketSwitchPromoteResult = z.infer<typeof bucketSwitchPromoteResultSchema>;

/** 接管（重开）：旧 run 必须是 aborted，或 shadow 且 abandonShadow=true；expected 按当前 live cell 重算。 */
export const bucketSwitchRetrySchema = z.strictObject({
  sourceType: bucketSwitchSourceTypeSchema,
  candidates: bucketSwitchCandidatesSchema.default([]),
  abandonShadow: z.boolean().default(false),
  reason: z.string().trim().min(1, '重新处理原因必填').max(500),
});
export type BucketSwitchRetry = z.infer<typeof bucketSwitchRetrySchema>;
