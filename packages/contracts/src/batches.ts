import { z } from 'zod';
import { ownerCodesSchema } from './owner-filter.ts';
import { customFieldsInputSchema, customFieldsValueSchema } from './custom-fields.ts';

const optionalText = (max: number) => z.string().trim().max(max).nullable().optional();

/**
 * 等级标准建议值（D10，`MASTER_DATA_SPEC` §14.3）：只作候选与占位，不强制、不做白名单校验。
 * 等级是批次属性但落在单据行/桶层（P3-3/P3-2），P2 的批次档案不存等级、不写单据行。
 */
export const batchGradeSuggestions = ['优等品', '一等品', '合格品', '等外', '协议品'] as const;
export type BatchGradeSuggestion = (typeof batchGradeSuggestions)[number];

/** 批次档案（P2-2）：身份 = 货主 + 商品 + 批号；ownerName/productName 只读补齐，内部 UUID 不展示。 */
export const batchItemSchema = z.object({
  id: z.uuid(),
  ownerCode: z.string().min(1).max(80),
  ownerName: z.string().max(200).nullable(),
  productId: z.uuid(),
  productName: z.string().min(1).max(200),
  productModel: z.string().max(200).nullable(),
  batchNo: z.string().min(1).max(64),
  productionDate: z.iso.date().nullable(),
  originPlace: z.string().max(200).nullable(),
  active: z.boolean(),
  memo: z.string().max(500).nullable(),
  customFields: customFieldsValueSchema,
  updatedAt: z.iso.datetime(),
});
export type BatchItem = z.infer<typeof batchItemSchema>;

export const batchPageSchema = z.object({
  items: z.array(batchItemSchema),
  total: z.number().int().nonnegative(),
  page: z.number().int().positive(),
  pageSize: z.number().int().positive(),
});
export type BatchPage = z.infer<typeof batchPageSchema>;

/** 批次列表筛选（P2_SPEC §3.3）：货主、商品（品名/规格）、批号、生产日期区间、状态。 */
export const batchListQuerySchema = z.strictObject({
  page: z.coerce.number().int().min(1).max(1_000_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(20),
  /** 商品品名/规格关键字。 */
  keyword: z.string().trim().max(200).default(''),
  batchNo: z.string().trim().max(64).default(''),
  owner: ownerCodesSchema,
  productId: z.uuid().optional(),
  productionFrom: z.iso.date().optional(),
  productionTo: z.iso.date().optional(),
  status: z.enum(['all', 'active', 'inactive']).default('all'),
});
export type BatchListQuery = z.infer<typeof batchListQuerySchema>;

/** 建档：货主必须等于商品货主（服务端校验，035 复合外键兜底）；批号同货主同商品唯一。 */
export const createBatchSchema = z.strictObject({
  ownerCode: z.string().trim().min(1).max(80),
  productId: z.uuid(),
  batchNo: z.string().trim().min(1).max(64),
  productionDate: z.iso.date().nullable().optional(),
  originPlace: optionalText(200),
  memo: optionalText(500),
  active: z.boolean().optional(),
  customFields: customFieldsInputSchema,
});
export type CreateBatchInput = z.infer<typeof createBatchSchema>;

/**
 * 编辑：货主与商品是身份组成，不提供修改入口；显式传入不同值一律 422。
 * 生产日期可清空（null），空串的产地/备注归一为 null。
 */
export const updateBatchSchema = z
  .strictObject({
    batchNo: z.string().trim().min(1).max(64).optional(),
    productionDate: z.iso.date().nullable().optional(),
    originPlace: optionalText(200),
    memo: optionalText(500),
    active: z.boolean().optional(),
    ownerCode: z.string().trim().min(1).max(80).optional(),
    productId: z.uuid().optional(),
    customFields: customFieldsInputSchema,
  })
  .refine((input) => Object.keys(input).length > 0, '至少提供一个修改字段');
export type UpdateBatchInput = z.infer<typeof updateBatchSchema>;
