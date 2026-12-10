import { z } from 'zod';

/**
 * P9 报表 kinds（REPORTS_PAGE_SPEC §0.9）。
 * `report-monthly` 为 P8 及以前的月度汇总 kind：P9 页面已由收发存汇总取代；
 * 该成员仅作为 apps/web 迁移前的编译期兼容保留，页面不得再新增引用，
 * Web 子批（T3）迁移完成后随 `listFields`/`reportFields` 一起移除。
 */
export const reportKindSchema = z.enum([
  'report-details',
  'report-stock-summary',
  'report-monthly',
  'report-turnover',
  'report-aging',
  'report-count-variance',
]);
export type ReportKind = z.infer<typeof reportKindSchema>;
/** 仍以月度行结构返回的两种 kind：出入库明细为事件行，其余为汇总行。 */
export type BaseReportKind = Extract<ReportKind, 'report-details' | 'report-monthly' | 'report-stock-summary'>;
export const reportGroupBySchema = z.enum(['product', 'warehouse', 'owner']);
export type ReportGroupBy = z.infer<typeof reportGroupBySchema>;
