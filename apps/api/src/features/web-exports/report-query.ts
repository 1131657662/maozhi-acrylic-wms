import {
  reportQuerySchema,
  reportTurnoverQuerySchema,
  reportAgingQuerySchema,
  reportStockSummaryQuerySchema,
  reportCountVarianceQuerySchema,
  stockJournalReportQuerySchema,
  type ExportKind,
} from '@wms/contracts';
import type { z } from 'zod';

/** R1 F27：报表导出查询解析的唯一入口（导出执行/表头范围/重放共用，避免各自 switch 漂移）。 */
export function reportQuerySchemaOf(kind: ExportKind): z.ZodType<Record<string, unknown>> {
  if (kind === 'report-aging') return reportAgingQuerySchema;
  if (kind === 'report-turnover') return reportTurnoverQuerySchema;
  if (kind === 'report-stock-summary') return reportStockSummaryQuerySchema;
  if (kind === 'report-count-variance') return reportCountVarianceQuerySchema;
  if (kind === 'stock-journal') return stockJournalReportQuerySchema;
  return reportQuerySchema;
}
