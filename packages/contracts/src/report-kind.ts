import { z } from 'zod';

/**
 * P9 报表 kinds（REPORTS_PAGE_SPEC §0.9）：月度汇总已由收发存汇总取代，不再有
 * `report-monthly` 的读接口/导出 kind；旧 `/reports/monthly` 只在 Web 侧隐藏重定向。
 */
export const reportKindSchema = z.enum([
  'report-details',
  'report-stock-summary',
  'report-turnover',
  'report-aging',
  'report-count-variance',
]);
export type ActiveReportKind = z.infer<typeof reportKindSchema>;
/**
 * 编译期兼容别名：apps/web 仍有 `kind === 'report-monthly'` 的类型分支（页面已重定向、
 * 不再请求旧接口）。运行时 schema 已不接受该值；Web 清理该分支后删除此别名。
 */
export type ReportKind = ActiveReportKind | 'report-monthly';
export const reportGroupBySchema = z.enum(['product', 'warehouse', 'owner']);
export type ReportGroupBy = z.infer<typeof reportGroupBySchema>;
