import { z } from 'zod';

/**
 * P24 待核对处理契约（`catalog_entry_review_marks`）。
 * - 列表供 Web 显示：仅返回处理所需字段（不附货主/订单/目录版本等内部键）。
 * - 手动关闭：pending + subject 已失效（撤回/替换/已归行）才允许；仍 effective 的 subject 必须拒绝，
 *   避免关闭 pending 后失效记录重新计入有效装车/扫码统计。
 */
export const reviewMarkStatusValues = ['pending', 'resolved', 'dismissed'] as const;
export const reviewMarkStatusSchema = z.enum(reviewMarkStatusValues);
export type ReviewMarkStatus = z.infer<typeof reviewMarkStatusSchema>;
export const reviewMarkStatusLabels: Record<ReviewMarkStatus, string> = {
  pending: '待核对',
  resolved: '已处理',
  dismissed: '已忽略',
};
export const reviewSubjectKindSchema = z.enum(['scan_fact', 'job_item', 'bucket_selection']);
export type ReviewSubjectKind = z.infer<typeof reviewSubjectKindSchema>;
export const reviewMarkActionSchema = z.enum(['resolved', 'dismissed']);
export type ReviewMarkAction = z.infer<typeof reviewMarkActionSchema>;
export const reviewMarkFilterSchema = z.enum(['pending', 'resolved', 'dismissed', 'all']);

/** 按单据读取待核对标记（默认只看待处理）。 */
export const orderReviewMarksQuerySchema = z.strictObject({
  status: reviewMarkFilterSchema.default('pending'),
  subjectKind: reviewSubjectKindSchema.optional(),
});
/** 按货主/状态读取待核对标记（Web 队列）；ownerCode 必填。 */
export const ownerReviewMarksQuerySchema = z.strictObject({
  ownerCode: z.string().trim().min(1).max(80),
  status: reviewMarkFilterSchema.default('pending'),
  subjectKind: reviewSubjectKindSchema.optional(),
});
export type OrderReviewMarksQuery = z.infer<typeof orderReviewMarksQuerySchema>;
export type OwnerReviewMarksQuery = z.infer<typeof ownerReviewMarksQuerySchema>;
export const reviewMarkItemSchema = z.object({
  markId: z.string().regex(/^\d+$/),
  subjectKind: reviewSubjectKindSchema,
  subjectId: z.string(),
  barcode: z.string().nullable(),
  reasonCode: z.string(),
  reasonText: z.string(),
  note: z.string().nullable(),
  status: reviewMarkStatusSchema,
  /** subject 当前是否仍为有效/活动记录（active）；active 时不得关闭。 */
  subjectActive: z.boolean(),
  canClose: z.boolean(),
  actions: z.array(reviewMarkActionSchema),
  createdAt: z.iso.datetime(),
  resolvedAt: z.iso.datetime().nullable(),
  resolvedBy: z.string().nullable(),
});
export type ReviewMarkItem = z.infer<typeof reviewMarkItemSchema>;
export const reviewMarkListSchema = z.object({ items: z.array(reviewMarkItemSchema) });
export type ReviewMarkList = z.infer<typeof reviewMarkListSchema>;
export const reviewMarkDecisionInputSchema = z.strictObject({
  status: reviewMarkActionSchema,
  note: z.string().trim().min(1).max(500),
});
export type ReviewMarkDecisionInput = z.infer<typeof reviewMarkDecisionInputSchema>;
export const reviewMarkDecisionResultSchema = z.object({
  markId: z.string(),
  subjectKind: reviewSubjectKindSchema,
  subjectId: z.string(),
  status: reviewMarkActionSchema,
  note: z.string().nullable(),
});
export type ReviewMarkDecisionResult = z.infer<typeof reviewMarkDecisionResultSchema>;
export const REVIEW_MARK_TEXT = {
  subjectActive: '该待核对记录仍处于有效作业中，请先撤回/替换或完成归行后再关闭',
  notFound: '待核对记录不存在或不属于当前单据',
  alreadyClosed: '该待核对记录已处理，请刷新后再看',
  noteRequired: '请填写处理说明',
} as const;
