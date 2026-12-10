import type { ReportKind, ReportMeta, DerivedReportMeta, ReportView } from '@wms/contracts';

export interface ReportExportModel {
  /** 报表 kind，或复用报表导出信封的库存流水（stock-journal）。 */
  kind: ReportKind | 'stock-journal';
  rows: Record<string, unknown>[];
  /** 盘点差异/库存流水等无「收发存对账」语义的报表可省略；导出时不写对账页。 */
  report?: ReportMeta | DerivedReportMeta;
  view: ReportView;
}
