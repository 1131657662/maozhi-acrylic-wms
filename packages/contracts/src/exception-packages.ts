import { z } from 'zod';
import { businessDateSchema } from './business-date.ts';

const code = z.string().min(1).max(80);
const integer = z.number().int().safe();

/** 异常包原因：只记录，不改变库存；`other` 必须填备注。 */
export const exceptionPackageReasonSchema = z.enum(['damaged', 'wet', 'contaminated', 'other']);
export const exceptionPackageStatusSchema = z.enum(['active', 'voided']);
export const exceptionPackageReasonLabels = {
  damaged: '破损',
  wet: '受潮',
  contaminated: '污染',
  other: '其他',
} as const;
export const exceptionPackageStatusLabels = {
  active: '已登记',
  voided: '已作废',
} as const;
export const EXCEPTION_PACKAGES_MAX = 1_000_000;
export const exceptionPackageCopy = {
  title: '异常包台账',
  description: '只登记包装异常的包数、原因与日期；不扫码、不绑包、不影响出库与库存。',
  create: '登记异常包',
  void: '作废',
  voidTitle: '确认作废该异常包记录？',
  voidDescription: '作废后记录保留并标「已作废」，不能恢复；如需更正请重新登记。',
  empty: '暂无异常包记录',
  hint: '异常包只登记数量，不扫码、不绑包、不影响出库与库存。',
  otherRemarkRequired: '原因为「其他」时必须填写备注',
  futureDate: '日期不能晚于今天',
  voided: '该记录已作废',
} as const;

export const exceptionPackageRowSchema = z.strictObject({
  id: z.string(),
  number: z.string(),
  businessDate: z.string(),
  ownerCode: code,
  ownerName: z.string(),
  warehouseCode: code,
  warehouseName: z.string(),
  productCode: code,
  /** 登记时冻结的商品名；商品改名后历史行不跟变。 */
  productNameSnapshot: z.string().max(200),
  /** 登记时冻结的规格；057 前历史行为迁移时当前规格（best-effort）。 */
  productModelSnapshot: z.string().max(200).nullable(),
  batchNo: z.string().max(64).nullable(),
  grade: z.string().max(32).nullable(),
  packages: integer.positive(),
  reason: exceptionPackageReasonSchema,
  remark: z.string().max(500).nullable(),
  status: exceptionPackageStatusSchema,
  voidedAt: z.string().nullable(),
  voidReason: z.string().max(500).nullable(),
  voidedBy: z.string().nullable(),
  createdBy: z.string(),
  createdAt: z.string(),
});
export const exceptionPackageQuerySchema = z.strictObject({
  page: z.coerce.number().int().min(1).max(100000).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(20),
  dateFrom: businessDateSchema.optional(),
  dateTo: businessDateSchema.optional(),
  warehouseCode: code.optional(),
  ownerCode: code.optional(),
  productKeyword: z.string().trim().max(80).default(''),
  reason: exceptionPackageReasonSchema.optional(),
  status: z.enum(['active', 'voided']).optional(),
  sortBy: z.enum(['date', 'packages']).default('date'),
  direction: z.enum(['asc', 'desc']).default('desc'),
});
export const exceptionPackageListSchema = z.strictObject({
  items: z.array(exceptionPackageRowSchema),
  total: integer.nonnegative(),
  summary: z.strictObject({ packages: integer.nonnegative() }),
});
export const createExceptionPackageSchema = z.strictObject({
  ownerCode: code,
  warehouseCode: code,
  productCode: code,
  batchId: z.uuid().nullable().default(null),
  grade: z.string().trim().min(1).max(32).nullable().default(null),
  packages: z.number().int().min(1).max(EXCEPTION_PACKAGES_MAX),
  reason: exceptionPackageReasonSchema,
  businessDate: businessDateSchema,
  remark: z.string().trim().max(500).nullable().default(null),
});
export const voidExceptionPackageSchema = z.strictObject({
  reason: z.string().trim().min(1, '作废原因必填').max(500),
});
export type ExceptionPackageRow = z.infer<typeof exceptionPackageRowSchema>;
export type ExceptionPackageQuery = z.infer<typeof exceptionPackageQuerySchema>;
export type CreateExceptionPackage = z.input<typeof createExceptionPackageSchema>;
export type VoidExceptionPackage = z.infer<typeof voidExceptionPackageSchema>;
