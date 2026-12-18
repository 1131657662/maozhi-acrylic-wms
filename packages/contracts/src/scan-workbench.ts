import { z } from 'zod';

export const SCAN_CANDIDATE_PAGE_SIZE = 20;
export const SCAN_BATCH_LIMIT = 200;
export const SCAN_PASTE_SUBMIT_LIMIT = 100;
export const SCAN_FRAGMENT_MIN = 4;
// P24 §1.2：完整条码 1–80 位可见非空白字符串，区分大小写、保留前导零、不截断/不归一。
export const SCAN_BARCODE_MAX = 80;
export const SCAN_BARCODE_PATTERN = new RegExp(`^[^\\s]{1,${SCAN_BARCODE_MAX}}$`);
/** 完整条码输入：不 trim、不归一；仅要求 1–80 位非空白。 */
export const scanBarcodeSchema = z
  .string()
  .min(1)
  .max(SCAN_BARCODE_MAX)
  .refine((value) => value.trim().length > 0 && !/\s/.test(value), '条码不能为空白或包含空白');
export const scanSourceLabels = { scanner: '扫码枪', search: '候选选择', paste: '批量粘贴', manual: '手工输入' };
export const scanAttributionLabels = { catalog: '目录对应', manual: '归属人工确认' };
export const scanSourceSchema = z.enum(['scanner', 'search', 'paste', 'manual']);
export const scanAttributionSchema = z.enum(['catalog', 'manual']);
const code = z
  .string()
  .trim()
  .min(1)
  .max(64)
  .regex(/^[a-zA-Z0-9_-]+$/);
export const scanRecordInputSchema = z.strictObject({
  barcode: scanBarcodeSchema,
  productCode: code,
  // P5-0：绑定原出库明细行；省略时按商品取首行（旧行为）。错行/错商品由服务端 422。
  lineId: z.string().min(1).max(80).optional(),
  /** P5-1：可选趟次；省略时解析当前活动趟，已确认后归最近一趟。 */
  tripId: z.uuid().optional(),
  source: scanSourceSchema,
});
export const scanBatchInputSchema = z.strictObject({
  records: z
    .array(
      z.strictObject({
        barcode: scanBarcodeSchema,
        productCode: code,
        lineId: z.string().min(1).max(80).optional(),
        tripId: z.uuid().optional(),
      }),
    )
    .min(1)
    .max(SCAN_BATCH_LIMIT),
  source: z.literal('paste'),
});
export const scanCandidateQuerySchema = z.strictObject({
  query: z.string().trim().min(1).max(SCAN_BARCODE_MAX),
  productCode: code,
  /** P24：同商品多行时必须带操作者选中的原计划行；缺省且同品多行拒绝。 */
  lineId: z.string().min(1).max(80).optional(),
  page: z.coerce.number().int().min(1).max(10000).default(1),
});
export const scanCandidateSchema = z.object({
  barcode: z.string(),
  sourceSpec: z.string().nullable(),
  weightGrams: z.number().int(),
  status: z.enum(['available', 'recorded', 'revoked']),
  attribution: scanAttributionSchema,
});
export const scanCandidatesSchema = z.object({
  items: z.array(scanCandidateSchema),
  total: z.number().int(),
  page: z.number().int(),
  pageSize: z.number().int(),
});
export const scanCandidateCheckReasonSchema = z.enum([
  'available',
  'already_recorded',
  'duplicate_in_request',
  'not_in_order',
  'bad_format',
  'unmapped',
  'ambiguous',
  'invalid_target',
  'other_owner',
]);
export type ScanCandidateCheckReason = z.infer<typeof scanCandidateCheckReasonSchema>;
// 粘贴候选校验的中文原因：服务端逐条返回，Web 本地判定与结果表共用同一份，避免近义词漂移。
export const scanCheckReasonText: Record<ScanCandidateCheckReason, string> = {
  available: '有效',
  already_recorded: '已录入或在待录清单中重复',
  duplicate_in_request: '已录入或在待录清单中重复',
  not_in_order: '目录无此条码或不属于当前商品',
  bad_format: '条码格式不正确',
  unmapped: '目录有该条码但未映射商品，不能作为有效扫码项',
  ambiguous: '目录中该条码对应存在歧义，不能作为有效扫码项',
  invalid_target: '条码对应商品已失效或不属于当前货主',
  other_owner: '该条码属于其他货主目录',
};
export const scanCandidateCheckInputSchema = z.strictObject({
  productCode: code,
  /** P24：同商品多行时必须带操作者选中的原计划行；缺省且同品多行拒绝。 */
  lineId: z.string().min(1).max(80).optional(),
  barcodes: z.array(z.string()).min(1).max(SCAN_PASTE_SUBMIT_LIMIT),
});
export const scanCandidateCheckItemSchema = z.object({
  barcode: z.string(),
  acceptable: z.boolean(),
  reasonCode: scanCandidateCheckReasonSchema,
  reason: z.string(),
});
export const scanCandidateCheckResultSchema = z.object({ items: z.array(scanCandidateCheckItemSchema) });
export const scanRecordResultSchema = z.object({
  barcode: z.string(),
  productCode: z.string(),
  ok: z.boolean(),
  reason: z.string(),
  /** 批量逐条失败时的稳定错误码（单条接口抛 AppError，不需要重复字段）。 */
  errorCode: z.string().optional(),
  recordId: z.string().optional(),
  attribution: scanAttributionSchema.optional(),
});
export const scanBatchResultSchema = z.object({ items: z.array(scanRecordResultSchema) });
const quantity = z.object({ packages: z.number().int(), weightGrams: z.number().int() });
const totals = z.object({ planned: quantity, recorded: quantity, difference: quantity });
const reviewTotals = z.object({ packages: z.number().int(), weightGrams: z.number().int() });
export const scanSummarySchema = totals.extend({
  products: z.array(totals.extend({ productCode: z.string(), productName: z.string() })),
  /** P24：待核对扫码事实单列，不计入 recorded/有效统计。 */
  pendingReview: reviewTotals.default({ packages: 0, weightGrams: 0 }),
});
export type ScanRecordInput = z.infer<typeof scanRecordInputSchema>;
export type ScanBatchInput = z.infer<typeof scanBatchInputSchema>;
export type ScanCandidateQuery = z.infer<typeof scanCandidateQuerySchema>;
export type ScanCandidateCheckInput = z.infer<typeof scanCandidateCheckInputSchema>;
export type ScanCandidateCheckItem = z.infer<typeof scanCandidateCheckItemSchema>;
export type ScanCandidateCheckResult = z.infer<typeof scanCandidateCheckResultSchema>;
export type ScanRecordResult = z.infer<typeof scanRecordResultSchema>;
export type ScanSummary = z.infer<typeof scanSummarySchema>;
