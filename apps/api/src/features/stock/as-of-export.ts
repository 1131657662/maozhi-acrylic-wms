import ExcelJS from 'exceljs';
import {
  tonnes,
  WEB_EXPORT_MAX_ROWS,
  STOCK_AS_OF_EXPORT_HEADERS,
  stockAsOfCopy,
  stockAsOfExportQuerySchema,
  type StockAsOf,
  type StockAsOfExportQueryInput,
} from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { AppError } from '../../shared/errors.ts';
import { csvCell } from '../web-exports/csv-writer.ts';
import { readStockAsOfAll } from './as-of.ts';

export interface StockAsOfFile {
  filename: string;
  mediaType: string;
  buffer: Buffer;
}

export async function exportStockAsOf(db: Database, input: StockAsOfExportQueryInput): Promise<StockAsOfFile> {
  const query = stockAsOfExportQuerySchema.parse(input);
  // 导出全部筛选行，不复用分页后的 rows。
  const data = await readStockAsOfAll(db, query);
  if (data.rows.length > WEB_EXPORT_MAX_ROWS)
    throw new AppError('EXPORT_TOO_LARGE', stockAsOfCopy.exportTooLarge, 422, { actualRows: data.rows.length });
  return {
    filename: `${stockAsOfCopy.title}_${data.date}.${query.format}`,
    mediaType:
      query.format === 'csv'
        ? 'text/csv; charset=utf-8'
        : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer: query.format === 'csv' ? csvBuffer(data) : await xlsxBuffer(data),
  };
}

// 导出只写名称与业务数量，不写仓库/货主/商品内部编码、ID 或 UUID。
function rowCells(data: StockAsOf, row: StockAsOf['rows'][number]): (string | number)[] {
  return [
    row.warehouseName,
    row.ownerName,
    row.productName,
    row.productModel ?? '',
    row.packages,
    tonnes(row.weightGrams),
    data.date,
    row.negative ? stockAsOfCopy.negative : '',
  ];
}
function totalCells(data: StockAsOf): (string | number)[] {
  return ['合计', '', '', '', data.totals.packages, tonnes(data.totals.weightGrams), data.date, ''];
}

async function xlsxBuffer(data: StockAsOf): Promise<Buffer> {
  const book = new ExcelJS.Workbook();
  const sheet = book.addWorksheet(stockAsOfCopy.exportSheet);
  sheet.columns = [
    { header: '仓库', width: 22 },
    { header: '货主', width: 22 },
    { header: '商品', width: 32 },
    { header: '规格', width: 20 },
    { header: '包数', width: 12 },
    { header: '吨数', width: 16 },
    { header: '截止日', width: 14 },
    { header: '数据提示', width: 20 },
  ];
  for (const row of data.rows) sheet.addRow(rowCells(data, row));
  sheet.addRow(totalCells(data));
  return Buffer.from(await book.xlsx.writeBuffer());
}

function csvBuffer(data: StockAsOf): Buffer {
  const line = (cells: (string | number)[], text: boolean[]) =>
    cells.map((cell, index) => csvCell(String(cell), text[index])).join(',');
  const header = [...STOCK_AS_OF_EXPORT_HEADERS];
  const lines = [
    line(header, header.map(() => true)),
    ...data.rows.map((row) => line(rowCells(data, row), [true, true, true, true, false, false, false, true])),
    line(totalCells(data), [true, true, true, true, false, false, false, true]),
  ];
  return Buffer.from(`\ufeff${lines.join('\r\n')}\r\n`, 'utf8');
}
