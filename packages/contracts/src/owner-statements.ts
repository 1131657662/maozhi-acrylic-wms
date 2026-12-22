import { z } from 'zod';
import { accountingPeriodSchema } from './accounting-periods.ts';

/** P5-2 货主月单：一个货主 + 一个业务月一份文档，版本只增不改。 */
export const STATEMENT_REASON_MIN = 2;
export const STATEMENT_REASON_MAX = 500;
export const STATEMENT_LIST_DEFAULT_PAGE_SIZE = 20;
export const STATEMENT_LIST_MAX_PAGE_SIZE = 100;
export const STATEMENT_BATCH_LIMIT = 100;
export const STATEMENT_UNATTRIBUTED_LIMIT = 50;

export const statementText = {
  notMigrated: '当前系统暂不支持货主对账单。请联系管理员升级后再试。',
  notFound: '货主对账单不存在',
  ownerNotFound: '货主不存在，无法生成月单',
  ownerInactive: '货主已停用，不能生成月单；请先启用货主',
  reasonRequired: '更正版必须填写 2–500 字原因',
  noChanges: '本月明细与上一版相同，无需生成更正版。请核对业务月份和更正记录。',
  correctionRequiresOriginal: '该货主本业务月还没有原版月单，不能直接生成更正版',
  originalMissing: '原版月度对账单不存在或未保留，不能打开；请重新生成原版月度对账单。',
  versionConflict: '这份月单已有新版本。请刷新查看最新版，核对后再决定是否生成更正版。',
  busy: '该货主本月月单正在生成，请稍后重试',
  batchLimit: `批量生成最多 ${STATEMENT_BATCH_LIMIT} 个货主`,
  invalidTarget: '生成月单必须且只能指定一个货主、货主列表或本月有数据货主',
  skippedInactive: '货主已停用，批量生成已跳过',
  skippedNoData: '本业务月无已确认收发，批量生成已跳过',
  missingOwner: '历史未记录',
  emptyMonth: '本业务月无已确认收发',
  referenceUnavailable: '历史库存链不完整，无法计算参考库存',
  printReason: '补打原因最多 500 字',
} as const;

export const statementStatusLabels = {
  original: '原版',
  correction: '更正版',
} as const;
export const statementDirectionLabels = {
  inbound: '入库',
  outbound: '出库',
} as const;
export const statementLineKindLabels = {
  fact: '事实',
  correction: '更正',
} as const;
export const statementResultLabels = {
  created: '已生成',
  unchanged: '无变化',
  skipped: '已跳过',
  failed: '失败',
} as const;

export const statementStatusSchema = z.enum(['original', 'correction']);
export const statementDirectionSchema = z.enum(['inbound', 'outbound']);
export const statementLineKindSchema = z.enum(['fact', 'correction']);
export const statementSourceKindSchema = z.enum([
  'outbound_trip',
  'inbound_receipt',
  'outbound_correction',
  'inbound_correction',
]);
export const statementGenerateModeSchema = z.enum(['original', 'correction']);
export const statementGenerateResultSchema = z.enum(['created', 'unchanged', 'skipped', 'failed']);
export const statementChangeKindSchema = z.enum(['added', 'removed', 'changed']);

const count = z.number().int().nonnegative();
const packages = z.number().int();
const weightGrams = z.number().int();
const quantity = z.strictObject({ packages, weightGrams });

export const statementLineSchema = z.strictObject({
  id: z.uuid(),
  lineNo: z.number().int().positive(),
  direction: statementDirectionSchema,
  lineKind: statementLineKindSchema,
  sourceKind: statementSourceKindSchema,
  sourceId: z.string().min(1).max(80),
  sourceNo: z.string().min(1).max(100),
  documentNo: z.string().min(1).max(100),
  tripId: z.uuid().nullable(),
  tripNo: z.number().int().positive().nullable(),
  businessDate: z.iso.date(),
  vehicleNo: z.string().nullable(),
  customerName: z.string().nullable(),
  warehouseCode: z.string(),
  warehouseName: z.string(),
  productCode: z.string(),
  productName: z.string(),
  productModel: z.string().nullable(),
  batchNo: z.string().nullable(),
  grade: z.string().nullable(),
  packages,
  weightGrams,
  reason: z.string().nullable(),
});
export type StatementLine = z.infer<typeof statementLineSchema>;

export const statementTotalsSchema = z.strictObject({ inbound: quantity, outbound: quantity });
export type StatementTotals = z.infer<typeof statementTotalsSchema>;

export const statementReferencePointSchema = z.strictObject({
  /** 参考库存的截止业务日（YYYY-MM-DD）。 */
  date: z.iso.date(),
  packages: z.number().int().nullable(),
  weightGrams: z.number().int().nullable(),
  unavailableReason: z.string().nullable(),
});
export type StatementReferencePoint = z.infer<typeof statementReferencePointSchema>;
export const statementReferenceSchema = z.strictObject({
  opening: statementReferencePointSchema,
  closing: statementReferencePointSchema,
});
export type StatementReference = z.infer<typeof statementReferenceSchema>;

export const statementUnattributedItemSchema = z.strictObject({
  sourceKind: statementSourceKindSchema,
  sourceNo: z.string(),
  businessDate: z.iso.date().nullable(),
});
export const statementWarningsSchema = z.strictObject({
  unattributed: z.strictObject({
    count,
    items: z.array(statementUnattributedItemSchema),
  }),
});
export type StatementWarnings = z.infer<typeof statementWarningsSchema>;

export const statementChangeSchema = z.strictObject({
  id: z.uuid(),
  changeNo: z.number().int().positive(),
  changeKind: statementChangeKindSchema,
  direction: statementDirectionSchema,
  sourceKind: statementSourceKindSchema,
  sourceId: z.string().min(1).max(80),
  sourceNo: z.string().min(1).max(100),
  documentNo: z.string().min(1).max(100),
  tripNo: z.number().int().positive().nullable(),
  businessDate: z.iso.date(),
  packagesBefore: packages,
  weightGramsBefore: weightGrams,
  packagesAfter: packages,
  weightGramsAfter: weightGrams,
  packagesDelta: packages,
  weightGramsDelta: weightGrams,
  reason: z.string().min(1).max(500),
});
export type StatementChange = z.infer<typeof statementChangeSchema>;

export const statementSummarySchema = z.strictObject({
  documentId: z.uuid(),
  statementId: z.uuid(),
  statementNo: z.string(),
  period: accountingPeriodSchema,
  ownerCode: z.string(),
  ownerName: z.string(),
  version: z.number().int().positive(),
  status: statementStatusSchema,
  versionCount: z.number().int().positive(),
  generatedAt: z.string(),
  generatedBy: z.string(),
  generatedByName: z.string(),
  lineCount: count,
  totals: statementTotalsSchema,
  unattributedCount: count,
});
export type StatementSummary = z.infer<typeof statementSummarySchema>;

export const statementVersionLinkSchema = z.strictObject({
  id: z.uuid(),
  version: z.number().int().positive(),
  status: statementStatusSchema,
  generatedAt: z.string(),
  generatedBy: z.string(),
  generatedByName: z.string(),
  reason: z.string().nullable(),
});

export const statementDetailSchema = statementSummarySchema.extend({
  supersedesVersion: z.number().int().positive().nullable(),
  reason: z.string().nullable(),
  reference: statementReferenceSchema,
  warnings: statementWarningsSchema,
  lines: z.array(statementLineSchema),
  changes: z.array(statementChangeSchema),
  versionChain: z.array(statementVersionLinkSchema),
});
export type StatementDetail = z.infer<typeof statementDetailSchema>;

export const statementListQuerySchema = z.strictObject({
  period: accountingPeriodSchema.optional(),
  ownerCode: z.string().trim().min(1).max(80).optional(),
  status: statementStatusSchema.optional(),
  page: z.coerce.number().int().min(1).max(10000).default(1),
  pageSize: z.coerce.number().int().min(1).max(STATEMENT_LIST_MAX_PAGE_SIZE).default(STATEMENT_LIST_DEFAULT_PAGE_SIZE),
});
export type StatementListQuery = z.infer<typeof statementListQuerySchema>;

export const statementListSchema = z.strictObject({
  items: z.array(statementSummarySchema),
  total: count,
  page: z.number().int().positive(),
  pageSize: z.number().int().positive(),
});
export type StatementList = z.infer<typeof statementListSchema>;

/**
 * 生成输入：单货主、显式货主列表或「本月有收发数据的启用货主」三选一。
 * 更正版原因在服务端再校验 2–500 字（便于返回统一中文错误）。
 */
export const statementGenerateInputSchema = z
  .strictObject({
    period: accountingPeriodSchema,
    ownerCode: z.string().trim().min(1).max(80).optional(),
    ownerCodes: z.array(z.string().trim().min(1).max(80)).min(1).max(STATEMENT_BATCH_LIMIT).optional(),
    allOwnersWithData: z.literal(true).optional(),
    mode: statementGenerateModeSchema,
    reason: z.string().trim().max(STATEMENT_REASON_MAX).optional(),
    expectedLatestVersion: z.number().int().nonnegative().optional(),
  })
  .superRefine((value, ctx) => {
    const targets = [
      value.ownerCode !== undefined,
      value.ownerCodes !== undefined,
      value.allOwnersWithData === true,
    ].filter(Boolean).length;
    if (targets !== 1) ctx.addIssue({ code: 'custom', message: statementText.invalidTarget, path: ['ownerCode'] });
    if (value.mode === 'correction' && (!value.reason || value.reason.length < STATEMENT_REASON_MIN))
      ctx.addIssue({ code: 'custom', message: statementText.reasonRequired, path: ['reason'] });
  });
export type StatementGenerateInput = z.infer<typeof statementGenerateInputSchema>;

export const statementGenerateOutcomeSchema = z.strictObject({
  ownerCode: z.string(),
  ownerName: z.string(),
  result: statementGenerateResultSchema,
  statementId: z.uuid().nullable(),
  statementNo: z.string().nullable(),
  version: z.number().int().positive().nullable(),
  reason: z.string().nullable(),
});
export type StatementGenerateOutcome = z.infer<typeof statementGenerateOutcomeSchema>;
export const statementGenerateResponseSchema = z.strictObject({
  items: z.array(statementGenerateOutcomeSchema),
});
export type StatementGenerateResponse = z.infer<typeof statementGenerateResponseSchema>;
export const statementGenerateStoredSchema = z.strictObject({
  outcome: statementGenerateOutcomeSchema,
  statement: statementDetailSchema,
});
export type StatementGenerateStored = z.infer<typeof statementGenerateStoredSchema>;

export const statementPrintInputSchema = z.strictObject({
  reason: z.string().trim().max(STATEMENT_REASON_MAX).nullable().optional(),
});
export type StatementPrintInput = z.infer<typeof statementPrintInputSchema>;
export const statementPrintResultSchema = z.strictObject({
  statement: statementDetailSchema,
  printedAt: z.string(),
  printedBy: z.string(),
});
export type StatementPrintResult = z.infer<typeof statementPrintResultSchema>;

/** P18 对账单覆盖（只读）：周期内启用货主 / 有收发 / 已生成 / 待生成 / 零行月单。 */
export const statementCoverageQuerySchema = z.strictObject({
  period: accountingPeriodSchema,
});
export type StatementCoverageQuery = z.infer<typeof statementCoverageQuerySchema>;
export const statementCoverageOwnerSchema = z.strictObject({
  code: z.string(),
  name: z.string(),
});
export type StatementCoverageOwner = z.infer<typeof statementCoverageOwnerSchema>;
export const statementCoverageGroupSchema = z.strictObject({
  count: count,
  owners: z.array(statementCoverageOwnerSchema),
});
export type StatementCoverageGroup = z.infer<typeof statementCoverageGroupSchema>;
export const statementCoverageSchema = z.strictObject({
  period: accountingPeriodSchema,
  /** 启用且未删除的货主数（同一口径与 ownersWithData 的货主过滤一致）。 */
  totalOwners: count,
  ownersWithData: statementCoverageGroupSchema,
  /** 本月已有任意版本月单的货主（含停用货主历史月单）。 */
  generated: statementCoverageGroupSchema,
  /** 有收发但本业务月没有任何月单的货主（无月单不等于无收发）。 */
  pending: statementCoverageGroupSchema,
  /** 最新版本 lineCount=0 的货主（不等于有收发）。 */
  zeroLine: statementCoverageGroupSchema,
});
export type StatementCoverage = z.infer<typeof statementCoverageSchema>;
