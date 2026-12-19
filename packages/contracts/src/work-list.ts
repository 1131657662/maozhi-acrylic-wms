import { z } from 'zod';
import {
  lineGradeRequiresBatch,
  lineGradeSchema,
  pieceWeightGramsSchema,
} from './line-measure.ts';

/**
 * P4-1 出库作业清单（三端共用）契约（`WEB_UX_SPEC` §7.1「首版 P4-1 作业清单」、
 * `DEVICE_ENDPOINT_SPEC` §5.1）。
 *
 * 口径：
 * - 清单只表示「本次准备发货」的作业结果，不确认、不扣库存；库存只认 Web 人工实发。
 * - 作业项要么有包装条码（原文，保留前导零；一件一条码），要么无条码时记录
 *   具体单件净重（100 克精度）与件数；两者不混填。
 * - 来源端 web/pda/miniapp 由服务端按会话渠道落库；端侧不能伪造其他来源。
 * - 撤回/替换都保留原项与操作人、时间；PDA 重传原扫码 UUID 不得复活已撤回/已替换项。
 */
export const WORK_LIST_LIMITS = {
  /** 单会话有效作业项上限：覆盖一车多单的现场量，超出要求先保存清点结果。 */
  maxActiveItems: 5_000,
  /** 一次整单保存的操作条数上限。 */
  maxSaveOperations: 200,
  barcodeMaxLength: 80,
  clientKeyMaxLength: 80,
  reasonMaxLength: 200,
  pieceCountMax: 10_000,
} as const;

export const workSourceSchema = z.enum(['web', 'pda', 'miniapp']);
export type WorkSource = z.infer<typeof workSourceSchema>;

/** 录入方式：扫码、手工登记、按产品信息选择（批号→等级→具体件重）。 */
export const workEntryMethodSchema = z.enum(['scan', 'manual', 'select']);
export type WorkEntryMethod = z.infer<typeof workEntryMethodSchema>;

/** 件重来源：目录参考重量、本行可靠资料、现场实际净重。 */
export const workWeightSourceSchema = z.enum(['catalog', 'line', 'manual']);
export type WorkWeightSource = z.infer<typeof workWeightSourceSchema>;

export const workItemStatusSchema = z.enum(['active', 'revoked', 'replaced']);
export type WorkItemStatus = z.infer<typeof workItemStatusSchema>;

/** 同步状态只描述端侧事实：服务端接收后统一为 uploaded；local/pending 留给 P4-2 离线队列回显。 */
export const workSyncStatusSchema = z.enum(['local', 'pending', 'uploaded']);
export type WorkSyncStatus = z.infer<typeof workSyncStatusSchema>;

export const workSourceLabels: Record<WorkSource, string> = {
  web: '网页端',
  pda: '手持终端',
  miniapp: '小程序',
};
export const workEntryMethodLabels: Record<WorkEntryMethod, string> = {
  scan: '扫码',
  manual: '手工登记',
  select: '按产品信息选择',
};
export const workWeightSourceLabels: Record<WorkWeightSource, string> = {
  catalog: '目录参考重量',
  line: '本行可靠资料',
  manual: '现场实际净重',
};
export const workItemStatusLabels: Record<WorkItemStatus, string> = {
  active: '有效',
  revoked: '已撤回',
  replaced: '已被替换',
};
export const workSyncStatusLabels: Record<WorkSyncStatus, string> = {
  local: '本地保存',
  pending: '待上传',
  uploaded: '已上传',
};

export const workListCopy = {
  barcodeRequiresSinglePiece: '一个包装条码只对应一件，件数必须为 1',
  barcodeWeightFromCatalog: '有包装条码时以目录或扫码记录重量为准，不要重复填写单件净重',
  weightRequiredWithoutBarcode: '无包装条码时必须填写具体单件净重',
  weightForbiddenWithBarcode: '有包装条码时不能改用现场净重口径',
  catalogWeightNeedsBarcode: '无包装条码时不能使用目录重量',
  scanFactNeedsBarcode: '扫码记录必须带包装条码',
  duplicateBarcode: '该条码已在本次作业清单中',
  duplicateInOtherAttempt: '该条码已在本次出库单的其他作业次登记',
  duplicateClientKey: '同一离线记录不能重复登记',
  itemNotActive: '该作业项已撤回或已被替换，请刷新清单',
  conflict: '作业清单已被其他端修改，请刷新核对后再保存',
  lineClosed: '该出库单已发货或已关闭，作业清单只读',
  lineNotInOrder: '该行不属于当前出库单，请刷新后重试',
  listFull: '本次作业清单已满，请先保存清点结果',
  replaceNeedsDifferentItem: '换包必须登记不同的包装条码或不同的件重',
  factMismatch: '扫码记录与作业项条码不一致',
  factOrderMismatch: '扫码记录不属于当前出库单',
  sessionClosed: '本次作业已结束，请开新作业次',
  bucketRequiredForSelect: '按产品信息选择件重必须指定实际库存桶',
  bucketForbiddenWithBarcode: '有包装条码的扫码或手输记录不能指定实际件重桶',
  bucketOnlyForSelect: '只有按产品信息选择件重时才能指定实际库存桶',
  bucketWeightMismatch: '单件净重必须与实际库存桶件重一致',
  bucketGradeRequiresBatch: '无批次的实际库存桶不能填写等级',
  clientKeyConflict: '该记录标识已用于不同的作业内容，请刷新核对后再提交',
  /** P13-WX R3（§9.3）：原作业趟身份已变化（换车/换趟/已确认/已取消）时拒绝写入。 */
  tripChanged: '原作业趟次已变化（可能已换车、换趟或已确认/取消），请刷新核对后重新确认',
  tripGuardIncomplete: '作业上下文校验参数不完整（expectedTripId 与 expectedTripVehicleNo 必须同时提供），请刷新后重试',
} as const;

/** 服务端在读取清单时附带的单据行快照（行号、商品、批次/等级、计量模式）。 */
export const workListLineSchema = z.object({
  id: z.string(),
  lineNo: z.number().int().positive(),
  productCode: z.string(),
  productName: z.string(),
  productModel: z.string().nullable(),
  contractNo: z.string().nullable(),
  memo: z.string().nullable(),
  batchId: z.uuid().nullable(),
  batchNo: z.string().nullable(),
  grade: z.string().nullable(),
  measureMode: z.enum(['package_tonne', 'piece_weight']),
  plannedPackages: z.number().int(),
  plannedWeightGrams: z.number().int(),
});

export const workListOrderSchema = z.object({
  id: z.string(),
  orderNo: z.string(),
  status: z.string(),
  ownerCode: z.string(),
  ownerName: z.string().nullable(),
  warehouseCode: z.string(),
  /** P13-WX R3（§9.3）：现场辨单显示：仓库名称（缺失时回退仓库编码）。 */
  warehouseName: z.string(),
  customerName: z.string(),
  /** P13-WX R3（§9.3）：单据当前车号（表头默认车号；当前趟车号见 session.tripVehicleNo）。 */
  vehicleNo: z.string(),
});
export type WorkListLine = z.infer<typeof workListLineSchema>;
export type WorkListOrder = z.infer<typeof workListOrderSchema>;

export const workListTripStatusSchema = z.enum(['loading', 'weight_pending', 'confirmed', 'cancelled']);
export type WorkListTripStatus = z.infer<typeof workListTripStatusSchema>;

export const workListSessionSchema = z.object({
  id: z.uuid(),
  orderId: z.string(),
  /** P5-1：作业会话归属一趟；历史会话可为空。 */
  tripId: z.uuid().nullable().default(null),
  tripNo: z.number().int().positive().nullable().default(null),
  /** P13-WX R3（§9.3）：该作业次所属趟的当前车号（旧无 trip 数据为 null）。 */
  tripVehicleNo: z.string().nullable().default(null),
  /** P13-WX R3（§9.3）：该作业次所属趟的状态（旧无 trip 数据为 null）。 */
  tripStatus: workListTripStatusSchema.nullable().default(null),
  attemptNo: z.number().int().positive(),
  version: z.number().int().nonnegative(),
  status: z.enum(['open', 'closed']),
  createdBy: z.string(),
  createdAt: z.string(),
  closedBy: z.string().nullable(),
  closedAt: z.string().nullable(),
  updatedAt: z.string(),
});

export const workListItemSchema = z.object({
  id: z.uuid(),
  sessionId: z.uuid(),
  orderId: z.string(),
  lineId: z.string(),
  lineNo: z.number().int().positive(),
  ownerCode: z.string(),
  ownerName: z.string().nullable(),
  productCode: z.string(),
  productName: z.string(),
  productModel: z.string().nullable(),
  batchId: z.uuid().nullable(),
  batchNo: z.string().nullable(),
  grade: z.string().nullable(),
  barcode: z.string().nullable(),
  unitWeightGrams: z.number().int(),
  pieceCount: z.number().int(),
  weightGrams: z.number().int(),
  weightSource: workWeightSourceSchema,
  catalogVersion: z.number().int().nullable(),
  catalogWeightGrams: z.number().int().nullable(),
  scanFactId: z.uuid().nullable(),
  source: workSourceSchema,
  entryMethod: workEntryMethodSchema,
  status: workItemStatusSchema,
  syncStatus: workSyncStatusSchema,
  replacesItemId: z.uuid().nullable(),
  replacedByItemId: z.uuid().nullable(),
  clientKey: z.string().nullable(),
  revokeReason: z.string().nullable(),
  recordedBy: z.string(),
  recordedAt: z.string(),
  endedBy: z.string().nullable(),
  endedAt: z.string().nullable(),
  /** P24：待核对（目录纠错/改单/取消行）；保留原项，不计入有效作业统计与装车口径。 */
  reviewStatus: z.literal('pending').nullable().optional(),
  reviewReasons: z.array(z.string()).optional(),
  reviewNote: z.string().nullable().optional(),
});

export const workListEventSchema = z.object({
  id: z.uuid(),
  action: z.enum([
    'session.created',
    'session.closed',
    'item.added',
    'item.revoked',
    'item.replaced',
    'list.saved',
  ]),
  itemId: z.uuid().nullable(),
  actor: z.string(),
  channel: workSourceSchema,
  detail: z.record(z.string(), z.unknown()).nullable(),
  createdAt: z.string(),
});

export const workListSummarySchema = z.object({
  /** 只统计有效项；撤回/替换项不计入本次准备发货数量。 */
  itemCount: z.number().int(),
  packages: z.number().int(),
  weightGrams: z.number().int(),
  /** P24：待核对项单列，不计入有效数量。 */
  pendingReview: z
    .object({ itemCount: z.number().int(), packages: z.number().int(), weightGrams: z.number().int() })
    .default({ itemCount: 0, packages: 0, weightGrams: 0 }),
});

/**
 * P13-WX R3（§9.1）：服务端按「同趟 + 同原行 + 唯一作业版本」计算的有效确认实发。
 * - 仅当 session.tripId 非空、该趟已确认且有该趟确认发货、session.status='closed'、
 *   且该趟只有一个工作会话（作业版本可唯一归因）时 matched=true；
 * - 数量只取有效更正后的值（原发货 + 有效更正差额；offset 更正不计），不读原始 actual 整单累计；
 * - matched=false 时订单级与行级数量全部为 null（不是 0），前端显示「待确认」；
 * - lines 始终按订单原行列齐（lineId = 原行 id），matched=false 时各行数量为 null。
 */
export const workListConfirmedLineSchema = z.object({
  lineId: z.string(),
  packages: z.number().int().nonnegative().nullable(),
  weightGrams: z.number().int().nonnegative().nullable(),
});
export type WorkListConfirmedLine = z.infer<typeof workListConfirmedLineSchema>;

export const workListConfirmedSchema = z.object({
  matched: z.boolean(),
  packages: z.number().int().nonnegative().nullable(),
  weightGrams: z.number().int().nonnegative().nullable(),
  lines: z.array(workListConfirmedLineSchema),
});
export type WorkListConfirmed = z.infer<typeof workListConfirmedSchema>;

/** 当前活动趟/最新作业次：供客户端发现上下文变化后刷新提示（不参与写校验，写校验用 expectedTripId/expectedTripVehicleNo）。 */
export const workListContextTripSchema = z.object({
  id: z.uuid(),
  tripNo: z.number().int().positive(),
  vehicleNo: z.string(),
  status: workListTripStatusSchema,
});
export const workListContextSessionSchema = z.object({
  id: z.uuid(),
  attemptNo: z.number().int().positive(),
  status: z.enum(['open', 'closed']),
  tripId: z.uuid().nullable(),
  tripNo: z.number().int().positive().nullable(),
  tripVehicleNo: z.string().nullable(),
});
export const workListContextSchema = z.object({
  /** 当前活动趟（loading/weight_pending）；已确认、已取消或未开趟时为 null。 */
  activeTrip: workListContextTripSchema.nullable(),
  /** 本单最新作业次（按 attemptNo 最大）；尚无作业次时为 null。 */
  latestSession: workListContextSessionSchema.nullable(),
});
export type WorkListContext = z.infer<typeof workListContextSchema>;

export const workListSchema = z.object({
  session: workListSessionSchema.nullable(),
  order: workListOrderSchema,
  lines: z.array(workListLineSchema),
  items: z.array(workListItemSchema),
  events: z.array(workListEventSchema),
  summary: workListSummarySchema,
  confirmed: workListConfirmedSchema,
  context: workListContextSchema,
});
export type WorkList = z.infer<typeof workListSchema>;
export type WorkListItem = z.infer<typeof workListItemSchema>;
export type WorkListSession = z.infer<typeof workListSessionSchema>;

/**
 * P13-WX R3（§9.3）：原趟 guard（加性，成对提供）：
 * - 客户端入页先读 work-list 冻结 sessionId + 当前趟 tripId + 该趟车号，写入时带回；
 * - 服务端写事务内要求「当前活动趟存在且 id/车号与 expected 一致」，否则 409 WORK_TRIP_CHANGED，
 *   不创建/不修改任何作业项；
 * - P13-WX R4（§10.1）：写事务内先按原 actor+scope+Idempotency-Key 重放/核对——同键同正文命中
 *   直接返回原结果（不再校验 guard）；同键不同正文 409 IDEMPOTENCY_CONFLICT（data=null）；
 *   仅当查无原命令记录时才校验 guard，拒绝时 409 WORK_TRIP_CHANGED 的 data 带
 *   idempotencyChecked:true（已核对原 key 无记录、原请求未执行）；
 * - 旧调用两端都不带 → 保持原兼容规则（不校验 guard，按原活动趟/会话规则处理，PDA/旧 Web 测试不受影响）；
 * - 只带其中一个 → 422 校验失败（schema 拒绝，提示须成对提供）。
 */
const workListTripGuardShape = {
  expectedTripId: z.uuid().optional(),
  expectedTripVehicleNo: z.string().max(80).optional(),
};
function refineWorkListTripGuard(
  value: { expectedTripId?: string; expectedTripVehicleNo?: string },
  ctx: z.RefinementCtx,
) {
  if ((value.expectedTripId === undefined) !== (value.expectedTripVehicleNo === undefined))
    ctx.addIssue({ code: 'custom', path: ['expectedTripId'], message: workListCopy.tripGuardIncomplete });
}

export const workListSessionInputSchema = z
  .strictObject({
    /** true = 结束当前作业次并开下一作业次（一次出库计划可分次作业）；缺省返回当前作业次。 */
    newAttempt: z.boolean().default(false),
    ...workListTripGuardShape,
  })
  .superRefine(refineWorkListTripGuard);
export type WorkListSessionInput = z.infer<typeof workListSessionInputSchema>;

const barcodeSchema = z
  .string()
  .min(1)
  .max(WORK_LIST_LIMITS.barcodeMaxLength)
  .refine((value) => value.trim().length > 0, '条码不能为空白');

/**
 * P13-WX D3：`entryMethod='select'` 且无条码时指向实际库存桶的完整桶键。
 * 服务端只在写事务中按当前订单仓库/货主/商品与实桶库存重验，不信任客户端自报字段；
 * 计划行未指定的批号/等级维度不限制（通配），不是“只选未分批/未分级”。
 */
export const workListBucketInputSchema = z
  .strictObject({
    batchId: z.uuid().nullable().default(null),
    grade: lineGradeSchema.nullable().default(null),
    pieceWeightGrams: pieceWeightGramsSchema,
  })
  .superRefine((value, ctx) => {
    if (lineGradeRequiresBatch(value))
      ctx.addIssue({ code: 'custom', path: ['grade'], message: workListCopy.bucketGradeRequiresBatch });
  });
export type WorkListBucketInput = z.infer<typeof workListBucketInputSchema>;

/** 作业项输入：有包装条码时不填单件净重（以目录/扫码记录为准），无条码时必须填。 */
export const workListItemInputSchema = z
  .strictObject({
    lineId: z.string().min(1).max(64),
    barcode: barcodeSchema.nullable().default(null),
    unitWeightGrams: pieceWeightGramsSchema.nullable().default(null),
    pieceCount: z.number().int().min(1).max(WORK_LIST_LIMITS.pieceCountMax).default(1),
    weightSource: workWeightSourceSchema.optional(),
    scanFactId: z.uuid().nullable().default(null),
    entryMethod: workEntryMethodSchema.default('manual'),
    /** 仅无条码的 `entryMethod='select'` 可带；成功时以实际桶来源写入作业项。 */
    bucket: workListBucketInputSchema.nullable().optional(),
    clientKey: z.string().min(1).max(WORK_LIST_LIMITS.clientKeyMaxLength).nullable().default(null),
  })
  .superRefine((value, ctx) => {
    if (value.barcode != null) {
      if (value.pieceCount !== 1)
        ctx.addIssue({ code: 'custom', path: ['pieceCount'], message: workListCopy.barcodeRequiresSinglePiece });
      if (value.unitWeightGrams != null)
        ctx.addIssue({ code: 'custom', path: ['unitWeightGrams'], message: workListCopy.barcodeWeightFromCatalog });
      if (value.weightSource != null && value.weightSource !== 'catalog')
        ctx.addIssue({ code: 'custom', path: ['weightSource'], message: workListCopy.weightForbiddenWithBarcode });
    } else {
      if (value.unitWeightGrams == null)
        ctx.addIssue({ code: 'custom', path: ['unitWeightGrams'], message: workListCopy.weightRequiredWithoutBarcode });
      if (value.weightSource === 'catalog')
        ctx.addIssue({ code: 'custom', path: ['weightSource'], message: workListCopy.catalogWeightNeedsBarcode });
      if (value.scanFactId != null)
        ctx.addIssue({ code: 'custom', path: ['scanFactId'], message: workListCopy.scanFactNeedsBarcode });
    }
    if (value.bucket != null) {
      if (value.barcode != null)
        ctx.addIssue({ code: 'custom', path: ['bucket'], message: workListCopy.bucketForbiddenWithBarcode });
      if (value.entryMethod !== 'select')
        ctx.addIssue({ code: 'custom', path: ['bucket'], message: workListCopy.bucketOnlyForSelect });
      if (value.unitWeightGrams != null && value.unitWeightGrams !== value.bucket.pieceWeightGrams)
        ctx.addIssue({ code: 'custom', path: ['unitWeightGrams'], message: workListCopy.bucketWeightMismatch });
    } else if (value.barcode == null && value.entryMethod === 'select') {
      ctx.addIssue({ code: 'custom', path: ['bucket'], message: workListCopy.bucketRequiredForSelect });
    }
  });
export type WorkListItemInput = z.infer<typeof workListItemInputSchema>;

/** POST items 请求体 = 作业项输入 + 可选原趟 guard（成对）。 */
export const workListAddItemInputSchema = workListItemInputSchema
  .extend(workListTripGuardShape)
  .superRefine(refineWorkListTripGuard);
export type WorkListAddItemInput = z.infer<typeof workListAddItemInputSchema>;

const removeOperationSchema = z.strictObject({
  type: z.literal('remove'),
  itemId: z.uuid(),
  reason: z.string().max(WORK_LIST_LIMITS.reasonMaxLength).nullable().default(null),
});
const addOperationSchema = z.strictObject({
  type: z.literal('add'),
  item: workListItemInputSchema,
});
const replaceOperationSchema = z.strictObject({
  type: z.literal('replace'),
  itemId: z.uuid(),
  reason: z.string().max(WORK_LIST_LIMITS.reasonMaxLength).nullable().default(null),
  item: workListItemInputSchema,
});
export const workListOperationSchema = z.discriminatedUnion('type', [
  addOperationSchema,
  removeOperationSchema,
  replaceOperationSchema,
]);
export type WorkListOperation = z.infer<typeof workListOperationSchema>;

/** 整单保存：一次事务，版本不符 409；任一条失败整次回滚，原清单保留。 */
export const workListSaveInputSchema = z
  .strictObject({
    version: z.number().int().nonnegative(),
    operations: z.array(workListOperationSchema).min(1).max(WORK_LIST_LIMITS.maxSaveOperations),
    ...workListTripGuardShape,
  })
  .superRefine(refineWorkListTripGuard);
export type WorkListSaveInput = z.infer<typeof workListSaveInputSchema>;

export const workListReadQuerySchema = z.strictObject({ sessionId: z.uuid().optional() });
export const workListRemoveQuerySchema = z
  .strictObject({
    reason: z.string().max(WORK_LIST_LIMITS.reasonMaxLength).optional(),
    ...workListTripGuardShape,
  })
  .superRefine(refineWorkListTripGuard);
export const workListReplaceInputSchema = z
  .strictObject({
    reason: z.string().max(WORK_LIST_LIMITS.reasonMaxLength).nullable().default(null),
    item: workListItemInputSchema,
    ...workListTripGuardShape,
  })
  .superRefine(refineWorkListTripGuard);

export const workListWriteResultSchema = z.object({
  /** duplicate = 幂等重放或同键记录已存在；not_active = 原扫码 UUID 对应的项已撤回/替换。 */
  outcome: z.enum(['applied', 'duplicate', 'not_active']),
  list: workListSchema,
});
export type WorkListWriteResult = z.infer<typeof workListWriteResultSchema>;
