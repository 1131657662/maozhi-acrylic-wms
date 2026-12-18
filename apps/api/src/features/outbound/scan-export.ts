import ExcelJS from 'exceljs';
import { WEB_EXPORT_MAX_ROWS, listTime } from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { isoDate } from '../../db/dates.ts';
import { decimalToGrams } from '../../db/weight.ts';
import { AppError } from '../../shared/errors.ts';
import { pendingReviewMap, reviewReasonText, type PendingReviewState } from '../scan/review.ts';

export async function exportScanRecords(db: Database, id: string) {
  return db.readSnapshot(async (tx) => {
    const order = await tx.get('SELECT order_no FROM outbound_orders WHERE id=? AND source_del_flag=0', [id]);
    if (!order) throw new AppError('NOT_FOUND', '出库单不存在', 404);
    const count = Number(
      (await tx.get('SELECT COUNT(*) AS total FROM scan_facts WHERE plan_id=? AND revoked_at IS NULL', [id]))?.total ??
        0,
    );
    if (count > WEB_EXPORT_MAX_ROWS)
      throw new AppError(
        'EXPORT_TOO_LARGE',
        `本单有 ${count} 条扫码记录，超过 ${WEB_EXPORT_MAX_ROWS} 条导出上限`,
        422,
        { actualRows: count },
      );
    const rows = await tx.all(
      `SELECT f.id AS factId,f.barcode,l.product_name,l.product_code,f.weight_tonnes,f.scanned_at,
      e.barcode AS catalog_barcode FROM scan_facts f
      LEFT JOIN scan_fact_context c ON c.fact_id=f.id
      LEFT JOIN outbound_lines l ON l.id=c.outbound_line_id
      LEFT JOIN catalog_entries e ON e.version_id=f.catalog_version AND e.barcode=f.barcode
      WHERE f.plan_id=? AND f.revoked_at IS NULL ORDER BY f.scanned_at,f.id`,
      [id],
    );
    const reviews = await pendingReviewMap(
      tx,
      'scan_fact',
      rows.map((row) => String(row.factId)),
    );
    return { filename: `${String(order.order_no)}-扫码清单.xlsx`, buffer: await workbook(rows, reviews) };
  });
}
async function workbook(rows: Record<string, unknown>[], reviews: Map<string, PendingReviewState>) {
  const book = new ExcelJS.Workbook();
  const sheet = book.addWorksheet('扫码清单');
  sheet.columns = [
    { header: '条码', width: 28 },
    { header: '商品', width: 30 },
    { header: '商品编码', width: 20 },
    { header: '包数', width: 12 },
    { header: '重量（kg）', width: 18 },
    { header: '重量（吨）', width: 18 },
    { header: '扫描时间', width: 25 },
    { header: '说明', width: 18 },
    { header: '核对状态', width: 14 },
    { header: '待核对原因', width: 36 },
  ];
  let grams = 0;
  let effectiveCount = 0;
  let pendingCount = 0;
  let pendingGrams = 0;
  for (const row of rows) {
    const weight = row.catalog_barcode ? decimalToGrams(row.weight_tonnes) : 0;
    const review = reviews.get(String(row.factId ?? ''));
    if (review) {
      pendingCount += 1;
      pendingGrams += weight;
    } else {
      effectiveCount += 1;
      grams += weight;
    }
    sheet.addRow([
      String(row.barcode),
      String(row.product_name ?? '未记录'),
      String(row.product_code ?? ''),
      1,
      weight / 1000,
      weight / 1_000_000,
      listTime(isoDate(row.scanned_at)),
      row.catalog_barcode ? '' : '目录缺失',
      review ? '待核对' : '有效',
      review
        ? review.note ?? review.reasons.map((reason) => reviewReasonText[reason] ?? reason).join('、')
        : '',
    ]);
  }
  sheet.addRow([
    '合计（有效项）',
    '',
    '',
    effectiveCount,
    grams / 1000,
    grams / 1_000_000,
    '',
    '',
    `有效 ${effectiveCount} 条 / 待核对 ${pendingCount} 条`,
    pendingCount ? `待核对 ${pendingCount} 条（${(pendingGrams / 1000).toFixed(3)} kg）未计入有效合计` : '',
  ]);
  sheet.getColumn(1).numFmt = '@';
  sheet.getColumn(3).numFmt = '@';
  sheet.getColumn(5).numFmt = '0.000';
  sheet.getColumn(6).numFmt = '0.0000';
  return Buffer.from(await book.xlsx.writeBuffer());
}
