import { z } from 'zod';
import { ownerFilterFields } from './owner-filter.ts';

/** 截止库存待确认清单每类最多返回的单据数；超过时以 total/truncated 提示。 */
export const STOCK_AS_OF_PENDING_LIMIT = 200;
export const STOCK_AS_OF_DATE_CUTOFF = 'T23:59:59.999+08:00';
export const STOCK_AS_OF_PAGE_SIZES = [50, 100, 200] as const;
export const STOCK_AS_OF_DEFAULT_PAGE_SIZE = 50;
export const STOCK_AS_OF_SORT_FIELDS = ['warehouseCode', 'productCode', 'packages', 'weightGrams'] as const;
export const STOCK_AS_OF_EXPORT_HEADERS = [
  '仓库',
  '货主',
  '商品',
  '规格',
  '包数',
  '吨数',
  '截止日',
  '数据提示',
] as const;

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
  /** P6-1：规格取 master_products.model，历史 source_model 兜底。 */
  productModel: z.string().max(200).nullable(),
  packages: quantity,
  weightGrams: quantity,
  negative: z.boolean(),
});
export const stockAsOfWarehouseTotalSchema = z.strictObject({
  warehouseCode: z.string(),
  warehouseName: z.string(),
  packages: quantity,
  weightGrams: quantity,
  productCount: z.number().int().safe().nonnegative(),
  negativeRows: z.number().int().safe().nonnegative(),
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
  /** P6-1：rows 只含当前页；totals/warehouseTotals 始终为全部筛选结果。 */
  rows: z.array(stockAsOfRowSchema),
  total: z.number().int().safe().nonnegative(),
  page: z.number().int().positive(),
  pageSize: z.number().int().positive(),
  totals: z.strictObject({
    packages: quantity,
    weightGrams: quantity,
    productCount: z.number().int().safe().nonnegative(),
  }),
  negativeRows: quantity.nonnegative(),
  warehouseTotals: z.array(stockAsOfWarehouseTotalSchema),
  pending: stockAsOfPendingSchema,
});
export const stockAsOfQuerySchema = z.object({
  date: z.iso.date(),
  warehouse: z.string().trim().min(1).max(120).optional(),
  product: z.string().trim().min(1).max(120).optional(),
  ...ownerFilterFields,
  page: z.coerce.number().int().min(1).max(100000).default(1),
  pageSize: z.coerce
    .number()
    .int()
    .refine((value) => STOCK_AS_OF_PAGE_SIZES.includes(value as (typeof STOCK_AS_OF_PAGE_SIZES)[number]))
    .default(STOCK_AS_OF_DEFAULT_PAGE_SIZE),
  sortBy: z.enum(STOCK_AS_OF_SORT_FIELDS).default('warehouseCode'),
  direction: z.enum(['asc', 'desc']).default('asc'),
});
export const stockAsOfExportQuerySchema = stockAsOfQuerySchema.extend({
  format: z.enum(['xlsx', 'csv']).default('xlsx'),
});

export type StockAsOf = z.infer<typeof stockAsOfSchema>;
export type StockAsOfWarehouseTotal = z.infer<typeof stockAsOfWarehouseTotalSchema>;
type StockAsOfPaging = {
  page?: number;
  pageSize?: number;
  sortBy?: (typeof STOCK_AS_OF_SORT_FIELDS)[number];
  direction?: 'asc' | 'desc';
};
export type StockAsOfQuery = Omit<z.infer<typeof stockAsOfQuerySchema>, 'page' | 'pageSize' | 'sortBy' | 'direction'> &
  StockAsOfPaging;
export type StockAsOfExportQuery = z.infer<typeof stockAsOfExportQuerySchema>;
/** 服务层入口允许省略分页/排序（测试与内部调用），与 HTTP 解析后的默认值一致。 */
export type StockAsOfQueryInput = StockAsOfQuery;
export type StockAsOfExportQueryInput = StockAsOfQueryInput & { format?: 'xlsx' | 'csv' };
export type StockAsOfPendingInbound = z.infer<typeof stockAsOfPendingInboundSchema>;
export type StockAsOfPendingOutbound = z.infer<typeof stockAsOfPendingOutboundSchema>;
