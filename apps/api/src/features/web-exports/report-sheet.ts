import type ExcelJS from 'exceljs';
import { reconciliationLines, type ReportMeta, type DerivedReportMeta } from '@wms/contracts';

export function writeReconciliation(
  book: ExcelJS.stream.xlsx.WorkbookWriter,
  report: ReportMeta | DerivedReportMeta,
  kind?: string,
): void {
  const sheet = book.addWorksheet('收发存对账');
  sheet.columns = [
    { header: '所选期间全部记录的对账结果（只导出部分明细时，对账范围不变）', width: 64 },
    { header: '包数', width: 22 },
    { header: '吨数', width: 24 },
  ];
  sheet.getRow(1).font = { bold: true };
  sheet.getRow(1).commit();
  sheet.addRow([`库存商品 · ${report.fromDay} 至 ${report.toDay}`, report.timeStatus]).commit();
  if ('adjustmentCount' in report)
    sheet
      .addRow([
        '本期库存变化说明',
        `本期有 ${report.adjustmentCount} 笔库存调整，另有 ${report.stocktakeCount} 次盘点结果入账。`,
      ])
      .commit();
  for (const item of reconciliationLines(report.reconciliation)) {
    const row = sheet.addRow([
      item.label,
      item.packages ?? '—（不可验证）',
      item.weightGrams === null ? '—（不可验证）' : item.weightGrams / 1_000_000,
    ]);
    row.getCell(2).numFmt = '0';
    row.getCell(3).numFmt = '0.0000';
    row.commit();
  }
  sheet
    .addRow([
      '完整性',
      report.reconciliation.checkState,
      `共 ${report.totalCells} 个仓库与商品组合，其中 ${report.unverifiedCells} 个无法核对。`,
    ])
    .commit();
  sheet
    .addRow([
      '范围说明',
      kind === 'report-details'
        ? '仅ERP商品；对账含全部收发/调整，不受明细方向筛选影响；主表按选择方向及范围'
        : '仅ERP商品；对账含全部收发/调整，与报表筛选范围一致；方向/类型筛选不适用于本报表',
    ])
    .commit();
  if ('adjustmentCount' in report) {
    sheet.addRow(['公式与统计方式', report.formula]).commit();
  }
  sheet
    .addRow([
      '诊断',
      `已排除标记为删除的记录 ${report.excludedDeleted} 条，缺少时间 ${report.missingTime} 条，无法确定来源 ${report.unassignedRows} 条。`,
    ])
    .commit();
  for (const reason of report.reconciliation.reasons) sheet.addRow(['不可验证/差额原因', reason]).commit();
  sheet.addRow(['期初和期末库存按相应时点的记录核对。缺少依据时不能按零计算。系统没有为抵消差额生成调整记录。']).commit();
  sheet.commit();
}
