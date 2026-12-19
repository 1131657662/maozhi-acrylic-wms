import { z } from 'zod';
import { catalogEntryMappingStatusSchema } from './catalog-p24-common.ts';
import { accountRoleSchema } from './identity.ts';
import { workEntryMethodSchema, workItemStatusSchema, workSourceSchema } from './work-list.ts';

/**
 * P13-WX（D1/D5/D6）：微信小程序只读投影。
 * - `/miniapp/me` 只返回账号/显示名/角色/绑定状态，绝不返回 OpenID、appid 或令牌。
 * - `/miniapp/work-history` 只读取当前账号自己的 `outbound_work_items.recorded_by`，
 *   不新建回执表；每条回执即同一作业项的服务端状态/时间。
 * - `/miniapp/catalog-lookup` 只查当前货主当前发布目录的单条条码，不返回内部 UUID/来源组键。
 */
export const MINIAPP_HISTORY_LIMITS = {
  defaultPageSize: 20,
  maxPageSize: 50,
  maxPage: 10_000,
} as const;

export const miniappMeSchema = z.strictObject({
  username: z.string(),
  displayName: z.string().nullable(),
  role: accountRoleSchema,
  miniappBound: z.boolean(),
  miniappLastLoginAt: z.iso.datetime().nullable(),
});
export type MiniappMe = z.infer<typeof miniappMeSchema>;

export const miniappWorkHistoryQuerySchema = z.strictObject({
  page: z.coerce.number().int().min(1).max(MINIAPP_HISTORY_LIMITS.maxPage).default(1),
  pageSize: z.coerce
    .number()
    .int()
    .min(1)
    .max(MINIAPP_HISTORY_LIMITS.maxPageSize)
    .default(MINIAPP_HISTORY_LIMITS.defaultPageSize),
});
export type MiniappWorkHistoryQuery = z.infer<typeof miniappWorkHistoryQuerySchema>;

export const miniappWorkHistoryItemSchema = z.strictObject({
  id: z.uuid(),
  orderId: z.string(),
  orderNo: z.string(),
  orderStatus: z.string(),
  ownerName: z.string().nullable(),
  warehouseCode: z.string(),
  customerName: z.string(),
  sessionId: z.uuid(),
  tripNo: z.number().int().positive().nullable(),
  attemptNo: z.number().int().positive(),
  sessionStatus: z.enum(['open', 'closed']),
  lineId: z.string(),
  lineNo: z.number().int().positive(),
  productName: z.string(),
  productModel: z.string().nullable(),
  barcode: z.string().nullable(),
  pieceCount: z.number().int(),
  weightGrams: z.number().int(),
  batchNo: z.string().nullable(),
  grade: z.string().nullable(),
  pieceWeightGrams: z.number().int(),
  source: workSourceSchema,
  entryMethod: workEntryMethodSchema,
  status: workItemStatusSchema,
  reviewStatus: z.literal('pending').nullable(),
  reviewReasons: z.array(z.string()),
  recordedAt: z.iso.datetime(),
  endedAt: z.iso.datetime().nullable(),
  /** 仅用于恢复/关联同一动作，不在界面显示内部值。 */
  clientKey: z.string().nullable(),
});
export type MiniappWorkHistoryItem = z.infer<typeof miniappWorkHistoryItemSchema>;

export const miniappWorkHistorySchema = z.strictObject({
  items: z.array(miniappWorkHistoryItemSchema),
  total: z.number().int().nonnegative(),
  page: z.number().int().positive(),
  pageSize: z.number().int().positive(),
});
export type MiniappWorkHistory = z.infer<typeof miniappWorkHistorySchema>;

export const miniappCatalogLookupQuerySchema = z.strictObject({
  ownerCode: z.string().trim().min(1).max(80),
  barcode: z
    .string()
    .min(1)
    .max(80)
    .refine((value) => value.trim().length > 0, '条码不能为空白'),
});
export type MiniappCatalogLookupQuery = z.infer<typeof miniappCatalogLookupQuerySchema>;

/** 最小只读投影：显示所需字段与重量/映射状态；不含任何内部 UUID、版本/来源组键或原始行。 */
export const miniappCatalogLookupSchema = z.strictObject({
  found: z.boolean(),
  barcode: z.string(),
  ownerCode: z.string(),
  sourceSpec: z.string().nullable(),
  weightGrams: z.number().int().positive().nullable(),
  mappingStatus: catalogEntryMappingStatusSchema.nullable(),
  productName: z.string().nullable(),
  productModel: z.string().nullable(),
  productCode: z.string().nullable(),
  productExternalCode: z.string().nullable(),
});
export type MiniappCatalogLookup = z.infer<typeof miniappCatalogLookupSchema>;
