import { z } from 'zod';
import { webListKindSchema } from './web-list-query.ts';

/** 导出请求可用的 kind：P9 五报表 + 库存流水 + 既有列表（月度汇总已下线）。 */
export const exportKindSchema = z.enum([
  ...webListKindSchema.options,
  'report-details',
  'report-stock-summary',
  'report-turnover',
  'report-aging',
  'report-count-variance',
  'stock-journal',
]);
export type ExportKind = z.infer<typeof exportKindSchema>;
/**
 * 导出任务标题/下载名映射仍按既有 kind 枚举（apps/web 的 `ExportJob.kind` 映射是穷举的）。
 * P9：Web 子批已扩展收发存/盘点差异/库存流水的任务标题映射；导出任务为进程内存，
 * 部署即失效，`report-monthly` 不再作为旧任务别名保留。
 */
export const exportJobKindSchema = z.enum([
  ...webListKindSchema.options,
  'report-details',
  'report-stock-summary',
  'report-turnover',
  'report-aging',
  'report-count-variance',
  'stock-journal',
]);
export type ExportJobKind = z.infer<typeof exportJobKindSchema>;
