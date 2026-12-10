import { z } from 'zod';
import { webListKindSchema } from './web-list-query.ts';

/** 导出请求可用的 kind：P9 六报表 + 库存流水 + 既有列表。 */
export const exportKindSchema = z.enum([
  ...webListKindSchema.options,
  'report-details',
  'report-monthly',
  'report-stock-summary',
  'report-turnover',
  'report-aging',
  'report-count-variance',
  'stock-journal',
]);
export type ExportKind = z.infer<typeof exportKindSchema>;
/**
 * 导出任务标题/下载名映射仍按既有 kind 枚举（apps/web 的 `ExportJob.kind` 映射是穷举的）。
 * P9 新报表/流水的 UI 标题与列设置在 Web 子批同一提交扩展；在此之前新 kind 的导出任务
 * 仍可由 API 生成（写入 `reportFilename`），只是 Web 任务卡片暂显示旧标题映射。
 */
export const exportJobKindSchema = z.enum([
  ...webListKindSchema.options,
  'report-details',
  'report-monthly',
  'report-turnover',
  'report-aging',
]);
export type ExportJobKind = z.infer<typeof exportJobKindSchema>;
