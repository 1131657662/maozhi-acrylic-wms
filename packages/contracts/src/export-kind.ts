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
 * P9：Web 子批扩展收发存/盘点差异/库存流水的任务标题映射。
 * `report-monthly` 仅保留给 P9 之前创建、仍在 24 小时有效期内的导出任务；
 * 页面已不再发出该 kind，API 读接口的旧 kind 过渡由后端子批移除。
 */
export const exportJobKindSchema = z.enum([
  ...webListKindSchema.options,
  'report-details',
  'report-monthly',
  'report-stock-summary',
  'report-turnover',
  'report-aging',
  'report-count-variance',
  'stock-journal',
]);
export type ExportJobKind = z.infer<typeof exportJobKindSchema>;
