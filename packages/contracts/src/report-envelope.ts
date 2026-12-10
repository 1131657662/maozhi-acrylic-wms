import { z } from 'zod';
import { reportKindSchema } from './report-kind.ts';
import { reportBalanceSchema } from './report-metadata.ts';
import { reportWatermarksSchema } from './report-view.ts';

/**
 * P9 统一报表信封（REPORTS_PAGE_SPEC §0.9）：
 * 在既有 report/view/totals/facets/page/pageSize/viewToken/rowTokens 基础上**增量**提供
 * meta/summary/chart/related；summary/chart/items/totals 必须来自同一次快照与同一 asOf。
 */
export const reportScopeStatusSchema = z.enum(['complete', 'incomplete', 'empty']);
export const reportMetaBlockSchema = z.strictObject({
  kind: reportKindSchema,
  fromDay: z.iso.date(),
  toDay: z.iso.date(),
  basis: z.enum(['posted', 'restated']),
  asOf: z.iso.datetime(),
  watermarks: reportWatermarksSchema,
  scopeStatus: reportScopeStatusSchema,
  timeStatus: z.string(),
  /** 生效筛选（已规范化、可直接回填 URL；不含行 token/UUID）。 */
  filters: z.record(z.string(), z.string()),
  groupBy: z.enum(['product', 'warehouse', 'owner']).optional(),
});
export type ReportMetaBlock = z.infer<typeof reportMetaBlockSchema>;
export const reportKpiUnitSchema = z.enum(['packages', 'grams', 'documents', 'ratio', 'times', 'days', 'count']);
export const reportKpiSchema = z.strictObject({
  key: z.string(),
  label: z.string(),
  /** 未知/不可验证时为 null 并给 reason，不补 0。 */
  value: z.number().nullable(),
  unit: reportKpiUnitSchema,
  reason: z.string().optional(),
  /** 副标题（例如「N 行中 M 行 · 准确率 X%」）。 */
  detail: z.string().optional(),
});
export type ReportKpi = z.infer<typeof reportKpiSchema>;
export const reportAccuracySchema = z.strictObject({
  value: z.number().nullable(),
  totalLines: z.number().int().nonnegative(),
  differenceLines: z.number().int().nonnegative(),
  reason: z.string().optional(),
});
export type ReportAccuracy = z.infer<typeof reportAccuracySchema>;
export const reportSummarySchema = z.strictObject({
  kpis: z.array(reportKpiSchema),
  reconciliation: reportBalanceSchema.optional(),
  accuracy: reportAccuracySchema.optional(),
});
export type ReportSummary = z.infer<typeof reportSummarySchema>;
/** 相关分析目标：仅 path+query 条件，不含 viewToken、行 token、UUID 或内部 ID。 */
export const reportRelatedTargetSchema = z.enum([
  'report-details',
  'report-stock-summary',
  'report-aging',
  'report-turnover',
  'report-count-variance',
  'stock-journal',
]);
export const reportRelatedSchema = z.array(
  z.strictObject({
    kind: reportRelatedTargetSchema,
    label: z.string(),
    params: z.record(z.string(), z.string()),
  }),
);
export type ReportRelated = z.infer<typeof reportRelatedSchema>;
/** 空态原因：不画空坐标轴/假趋势。 */
export const reportEmptyReasonSchema = z.enum(['no-data', 'unverifiable', 'insufficient-points']).nullable();
export const reportNoneChartSchema = z.strictObject({ kind: z.literal('none') });
export const reportEnvelopeFields = {
  meta: reportMetaBlockSchema,
  summary: reportSummarySchema,
  related: reportRelatedSchema,
};
export const reportEmptyReasonText = {
  'no-data': '当前筛选范围没有可绘制数据，不显示空图',
  unverifiable: '截止库存或库龄证据不足，无法绘制分布',
  'insufficient-points': '当前范围不足 2 个完整月，不显示趋势',
} as const;
