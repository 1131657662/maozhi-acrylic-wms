import type ExcelJS from 'exceljs';
import { listTime, publicReportText, type ReportView, type ActiveReportKind } from '@wms/contracts';
import { reportCopy } from '../reports/copy.ts';
import type { ReportScopeDescription } from './report-scope.ts';

export const reportNames: Record<ActiveReportKind, string> = {
  'report-details': '出入库明细',
  'report-stock-summary': '收发存汇总',
  'report-turnover': '周转率',
  'report-aging': '库存库龄',
  'report-count-variance': '盘点差异',
};
export const REPORT_HEADER_ROW = 3;
export interface ReportHeaderContext {
  kind: ActiveReportKind;
  /** F27：按报表 kind 从实际解析 query + 当前主数据名称生成的范围说明，不再拼接未解析原始 query。 */
  scope: ReportScopeDescription;
  actor: string;
  generatedAt: string;
}

/**
 * F27：信息行只保留用户可理解的统计方式、可读数据截止时间（上海时间）、日期更正数量与生成信息；
 * 删除原始 asOf 串、流水水位/内部序号。范围行按 kind 仅输出适用筛选，与页面/查询同源。
 */
export function reportInfoText(context: ReportHeaderContext, view: ReportView): string {
  return [
    reportNames[context.kind],
    `统计方式：${view.basis === 'restated' ? reportCopy.restatedBasis : reportCopy.postedBasis}`,
    `数据截至：${listTime(view.watermarks.asOf)}`,
    ...(view.watermarks.dateCorrectionCount > 0
      ? [`已计入日期更正 ${view.watermarks.dateCorrectionCount} 条`]
      : []),
    `生成时间：${listTime(context.generatedAt)}`,
    `操作人：${context.actor}`,
  ].join('；');
}

export function writeReportHeader(
  sheet: ExcelJS.Worksheet,
  context: ReportHeaderContext,
  view: ReportView,
  columns: number,
): void {
  for (const text of [reportInfoText(context, view), context.scope.text]) {
    const row = sheet.addRow([publicReportText(text)]);
    if (columns > 1) sheet.mergeCells(row.number, 1, row.number, columns);
    row.alignment = { wrapText: true, vertical: 'middle' };
    row.height = 60;
    row.commit();
  }
}
