import { z } from 'zod';
import { inventoryScopeFields, validInventoryScope } from './inventory-scope.ts';
import { reportViewQueryFields } from './report-view.ts';
import { reportDimensionFields, reportMovementFields, agingBandSchema } from './report-interactions.ts';
import { ownerFilterFields } from './owner-filter.ts';
import { reportGroupBySchema } from './report-kind.ts';

export * from './report-kind.ts';

const day = z.iso.date();
const paging = {
  page: z.coerce.number().int().min(1).max(100000).default(1),
  pageSize: z.coerce
    .number()
    .pipe(z.union([z.literal(20), z.literal(50), z.literal(100), z.literal(200)]))
    .default(20),
};
const sortFields = ['postedAt', 'period', 'productCode', 'warehouseCode'] as const;
/** P8 旧月度参数（scope/basis/fromDay/toDay/owner/warehouse/product/page/sortBy）原样接受。 */
const reportQueryFields = {
  ...inventoryScopeFields,
  ...reportViewQueryFields,
  ...reportDimensionFields,
  ...reportMovementFields,
  ...ownerFilterFields,
  fromDay: day,
  toDay: day,
  warehouse: z.string().trim().max(200).default(''),
  product: z.string().trim().max(200).default(''),
  movement: z.enum(['all', 'inbound', 'outbound']).default('all'),
  ...paging,
  sortBy: z.enum(sortFields).default('postedAt'),
  direction: z.enum(['asc', 'desc']).default('desc'),
};
/**
 * N16（P20）：日期倒置与超长分别提示，不再统称「不超过 367 天」；未来日期由各 reader 的
 * `REPORT_FUTURE` 校验单独提示。报表路由在 schema 解析前也会用本函数给出具体中文原因。
 */
export const REPORT_RANGE_TEXT = {
  inverted: '开始日期不能晚于结束日期，请调整日期范围',
  tooLong: '日期范围不能超过 367 天，请缩短日期范围',
} as const;
export function reportDateRangeIssue(fromDay: string, toDay: string): string | null {
  if (fromDay > toDay) return REPORT_RANGE_TEXT.inverted;
  if (Date.parse(toDay) - Date.parse(fromDay) > 366 * 86400000) return REPORT_RANGE_TEXT.tooLong;
  return null;
}
function reportRangeIssues(q: { fromDay: string; toDay: string }, ctx: z.RefinementCtx) {
  const issue = reportDateRangeIssue(q.fromDay, q.toDay);
  if (issue) ctx.addIssue({ code: 'custom', message: issue, path: ['fromDay'] });
}
export const reportQuerySchema = z
  .strictObject(reportQueryFields)
  .refine(validInventoryScope, 'source与scope必须且只能提供一个')
  .superRefine(reportRangeIssues);
export type ReportQuery = z.infer<typeof reportQuerySchema>;
/**
 * 收发存汇总：在旧月度参数上增加 groupBy=product|warehouse|owner（默认货主+仓库+商品）。
 * P18：trendMonths 只影响图表趋势区间（以 toDay 所在月为结束月的最近 N 个自然月），
 * items/summary/totals 仍按 fromDay/toDay；activity 按行区间内是否有绝对量变动过滤
 * （summary.movementCounts 给出同一基础过滤、未应用 activity 的全量计数）。
 * R06（P20）：`movement`/`movements`/`types` 仅为旧调用方兼容接收，汇总不使用也不回显；
 * 仅汇总允许兼容接收，不得泛化到明细/流水（`REPORTS_PAGE_SPEC` §0.12）。
 */
export const reportStockSummaryQuerySchema = z
  .strictObject({
    ...reportQueryFields,
    sortBy: z
      .enum([
        ...sortFields,
        'ownerName',
        'activity',
        'closingGrams',
        'inboundGrams',
        'outboundGrams',
        'adjustmentGrams',
      ])
      .default('period'),
    groupBy: reportGroupBySchema.default('product'),
    trendMonths: z.coerce.number().int().min(1).max(24).optional(),
    activity: z.enum(['all', 'moved', 'unmoved']).default('all'),
  })
  .refine(validInventoryScope, 'source与scope必须且只能提供一个')
  .superRefine(reportRangeIssues);
export type ReportStockSummaryQuery = z.infer<typeof reportStockSummaryQuerySchema>;
const derivedEnvelope = {
  ...inventoryScopeFields,
  ...reportViewQueryFields,
  ...reportDimensionFields,
  ...ownerFilterFields,
  warehouse: z.string().trim().max(200).default(''),
  product: z.string().trim().max(200).default(''),
  ...paging,
  sortBy: z.enum(['warehouseCode', 'productCode']).default('warehouseCode'),
  direction: z.enum(['asc', 'desc']).default('asc'),
};
export const reportTurnoverQuerySchema = z
  .strictObject({
    ...derivedEnvelope,
    sortBy: z
      .enum(['warehouseCode', 'productCode', 'risk', 'turnoverDays', 'averageInventory', 'netOutboundGrams'])
      .default('warehouseCode'),
    category: z.enum(['all', 'noOutbound', 'calculable', 'empty']).default('all'),
    fromDay: day,
    toDay: day,
  })
  .refine(validInventoryScope, 'source与scope必须且只能提供一个')
  .superRefine(reportRangeIssues);
export type ReportTurnoverQuery = z.infer<typeof reportTurnoverQuerySchema>;
export const reportAgingQuerySchema = z
  .strictObject({
    ...derivedEnvelope,
    fromDay: day,
    toDay: day,
    cutoffDay: day,
    band: agingBandSchema.optional(),
    quick: z.enum(['all', 'over90', 'unaged']).default('all'),
  })
  .refine(validInventoryScope, 'source与scope必须且只能提供一个')
  .superRefine(reportRangeIssues);
export type ReportAgingQuery = z.infer<typeof reportAgingQuerySchema>;
/** 盘点差异：只读现有库存盘点/循环盘点；scope=diff 只看有差异行，all 显示全部分母行。 */
export const reportCountVarianceQuerySchema = z
  .strictObject({
    fromDay: day,
    toDay: day,
    ...ownerFilterFields,
    warehouse: z.string().trim().max(200).default(''),
    product: z.string().trim().max(200).default(''),
    scope: z.enum(['diff', 'all']).default('diff'),
    direction: z.enum(['all', 'surplus', 'shortage']).default('all'),
    ...paging,
    sortBy: z.enum(['countDate', 'documentNo', 'warehouseCode', 'productCode']).default('countDate'),
    sortDirection: z.enum(['asc', 'desc']).default('desc'),
  })
  .superRefine(reportRangeIssues);
export type ReportCountVarianceQuery = z.infer<typeof reportCountVarianceQuerySchema>;
