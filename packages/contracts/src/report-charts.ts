import { z } from 'zod';
import { reportEmptyReasonSchema } from './report-envelope.ts';

const integer = z.number().int().safe();
const chartState = {
  empty: z.boolean(),
  reasons: z.array(z.string()),
  /**
   * 空态/不可绘制原因：不补 0、不画假图、不画空坐标轴。
   * R07（P20）周转趋势：no-data=无行/无完整日；insufficient-points=完整月不足 2 个；
   * unverifiable=月份≥2 但可计算 turnoverDays 的点不足 2 个（含全部为空），具体原因在 reasons。
   */
  emptyReason: reportEmptyReasonSchema,
};
const movements = {
  inboundGrams: integer,
  outboundGrams: integer,
  netGrams: integer,
  inboundPackages: integer,
  outboundPackages: integer,
};
const chartSeriesSchema = z.strictObject({
  key: z.string(),
  label: z.string(),
  type: z.enum(['bar', 'line']),
});
/** 期间收发趋势图：P9 收发存汇总使用；名称保留以兼容既有类型导入。 */
export const reportMonthlyChartSchema = z.strictObject({
  kind: z.literal('stock-summary'),
  ...chartState,
  totals: z.strictObject(movements),
  series: z.array(chartSeriesSchema).optional(),
  /** P18：传入 trendMonths 时，points 覆盖最近 trendMonths 个自然月（以 toDay 所在月为结束月）。 */
  range: z.strictObject({ fromDay: z.iso.date(), toDay: z.iso.date() }).optional(),
  points: z.array(
    z.strictObject({
      month: z.string(),
      ...movements,
      inboundDocuments: integer.nullable(),
      outboundDocuments: integer.nullable(),
    }),
  ),
});
export const turnoverMetricsSchema = z.strictObject({
  days: integer,
  netOutboundGrams: integer.nullable(),
  dailyClosingGramsSum: integer.nullable(),
  turns: z.string().nullable(),
  turnoverDays: z.string().nullable(),
  reasons: z.array(z.string()),
});
export const reportTurnoverChartSchema = z.strictObject({
  kind: z.literal('turnover'),
  ...chartState,
  totals: turnoverMetricsSchema,
  points: z.array(turnoverMetricsSchema.extend({ month: z.string(), fromDay: z.iso.date(), toDay: z.iso.date() })),
});
export const reportAgingChartSchema = z.strictObject({
  kind: z.literal('aging'),
  ...chartState,
  buckets: z.tuple([
    integer.nullable(),
    integer.nullable(),
    integer.nullable(),
    integer.nullable(),
    integer.nullable(),
  ]),
  unagedGrams: integer.nullable(),
  closingGrams: integer.nullable(),
  over90Percent: z.string().nullable(),
});
export type ReportMonthlyChart = z.infer<typeof reportMonthlyChartSchema>;
export type ReportTurnoverChart = z.infer<typeof reportTurnoverChartSchema>;
export type ReportAgingChart = z.infer<typeof reportAgingChartSchema>;
export type TurnoverMetrics = z.infer<typeof turnoverMetricsSchema>;
export type ReportChartSeries = z.infer<typeof chartSeriesSchema>;
