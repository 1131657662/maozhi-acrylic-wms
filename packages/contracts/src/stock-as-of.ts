import { z } from 'zod';
import { ownerFilterFields } from './owner-filter.ts';

/** 截止库存待确认清单每类最多返回的单据数；超过时以 total/truncated 提示。 */
export const STOCK_AS_OF_PENDING_LIMIT = 200;
export const STOCK_AS_OF_DATE_CUTOFF = 'T23:59:59.999+08:00';
export const STOCK_AS_OF_EXPORT_HEADERS = ['仓库', '货主', '商品', '包数', '吨数', '截止日', '数据提示'] as const;

export const stockAsOfCopy = {
  title: '截止库存',
  exportSheet: '截止库存',
  futureDate: '截止日期不得晚于上海今天',
  negative: '负库存，需核对',
  exportTooLarge: '截止库存行数超过单文件导出上限，请缩小筛选条件',
  missingOwner: '历史未记录',
} as const;

const quantity = z.number().int().safe();

export const stockAsOfRowSchema = z.strictObject({
  warehouseCode: z.string(),
  warehouseName: z.string(),
  ownerCode: z.string(),
  ownerName: z.string(),
  productCode: z.string(),
  productName: z.string(),
  packages: quantity,
  weightGrams: quantity,
  negative: z.boolean(),
});
export const stockAsOfPendingInboundSchema = z.strictObject({
  documentNo: z.string(),
  businessDate: z.iso.date(),
  effectiveBusinessDate: z.iso.date(),
  warehouseName: z.string(),
  ownerName: z.string(),
  packages: quantity.nonnegative(),
  weightGrams: quantity.nonnegative(),
});
export const stockAsOfPendingOutboundSchema = stockAsOfPendingInboundSchema.extend({ status: z.string() });
const pending = <T extends z.ZodType>(item: T) =>
  z.strictObject({ items: z.array(item), total: quantity.nonnegative(), truncated: z.boolean() });
export const stockAsOfPendingSchema = z.strictObject({
  inbound: pending(stockAsOfPendingInboundSchema),
  outbound: pending(stockAsOfPendingOutboundSchema),
});
export const stockAsOfSchema = z.strictObject({
  date: z.iso.date(),
  cutoff: z.string(),
  asOf: z.string(),
  rows: z.array(stockAsOfRowSchema),
  totals: z.strictObject({ packages: quantity, weightGrams: quantity }),
  negativeRows: quantity.nonnegative(),
  pending: stockAsOfPendingSchema,
});
export const stockAsOfQuerySchema = z.object({
  date: z.iso.date(),
  warehouse: z.string().trim().min(1).max(120).optional(),
  product: z.string().trim().min(1).max(120).optional(),
  ...ownerFilterFields,
});
export const stockAsOfExportQuerySchema = stockAsOfQuerySchema.extend({ format: z.enum(['xlsx', 'csv']).default('xlsx') });

export type StockAsOf = z.infer<typeof stockAsOfSchema>;
export type StockAsOfQuery = z.infer<typeof stockAsOfQuerySchema>;
export type StockAsOfExportQuery = z.infer<typeof stockAsOfExportQuerySchema>;
export type StockAsOfPendingInbound = z.infer<typeof stockAsOfPendingInboundSchema>;
export type StockAsOfPendingOutbound = z.infer<typeof stockAsOfPendingOutboundSchema>;
