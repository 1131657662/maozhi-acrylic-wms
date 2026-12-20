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
