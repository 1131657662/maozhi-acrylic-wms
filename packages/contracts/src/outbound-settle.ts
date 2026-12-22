import { z } from 'zod';

/**
 * R1-F05/F06：结单前置守卫结构化阻断项（409 OUTBOUND_SETTLE_BLOCKED 的 error.data.blockers）。
 * 仅含业务可展示对象（趟号/行号/品名/包/克/条码），不含 UUID 以外的内部技术信息；tripId 供页面定位同一单据。
 */
export const OUTBOUND_SETTLE_BLOCKER_KINDS = [
  'active_trip',
  'trip_draft',
  'pending_item',
  'work_item',
  'open_session',
] as const;

export const outboundSettleBlockerSchema = z.object({
  kind: z.enum(OUTBOUND_SETTLE_BLOCKER_KINDS),
  tripId: z.string().optional(),
  tripNo: z.number().int().positive().optional(),
  status: z.enum(['loading', 'weight_pending']).optional(),
  /** 待归行/已归行记录的实际状态（仅 kind='pending_item'）；用于 Web 给出可执行指引。 */
  pendingState: z.enum(['pending', 'assigned']).optional(),
  /** 待归行所属趟的实际状态（仅 kind='pending_item'；关联异常无法确定时不提供）。 */
  tripStatus: z.enum(['loading', 'weight_pending', 'confirmed', 'cancelled']).optional(),
  /**
   * R1-ER-03 待归行阻断的下一步动作：
   * - assign_or_revoke：活动趟上有未归行 pending，先改计划归行或撤回；
   * - confirm_or_revoke：活动趟上已归行 assigned 且无确认实发依据，先确认本趟或撤回归行；
   * - manual_review：已结束/已取消/无法关联有效趟的异常记录，已无法在趟内自助归行/撤回，需管理员核对数据。
   */
  actionRequired: z.enum(['assign_or_revoke', 'confirm_or_revoke', 'manual_review']).optional(),
  lineNo: z.number().int().positive().optional(),
  productName: z.string().optional(),
  packages: z.number().int().nonnegative().optional(),
  weightGrams: z.number().int().nonnegative().optional(),
  barcode: z.string().nullable().optional(),
});

export const outboundSettleBlockersSchema = z.object({
  blockers: z.array(outboundSettleBlockerSchema),
  total: z.number().int().positive(),
  truncated: z.boolean(),
});

export type OutboundSettleBlocker = z.infer<typeof outboundSettleBlockerSchema>;
export type OutboundSettleBlockers = z.infer<typeof outboundSettleBlockersSchema>;
