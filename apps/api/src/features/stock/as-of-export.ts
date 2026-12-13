import ExcelJS from 'exceljs';
import {
  tonnes,
  WEB_EXPORT_MAX_ROWS,
  STOCK_AS_OF_EXPORT_HEADERS,
  STOCK_AS_OF_PRODUCT_HEADERS,
  STOCK_AS_OF_RECONCILIATION_HEADERS,
  STOCK_AS_OF_WAREHOUSE_HEADERS,
  stockAsOfCopy,
  stockAsOfExportPreviewSchema,
  stockAsOfExportQuerySchema,
  type StockAsOf,
  type StockAsOfExportPreview,
  type StockAsOfExportQueryInput,
  type StockAsOfLayout,
  type StockAsOfRow,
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

/**
 * P17（STOCK_GROUP_V2_SPEC §5.5）截止库存导出：
 * - `layout=reconciliation`（默认）：XLSX 三工作表（对账汇总/商品汇总/分仓明细）；
 * - `layout=legacy`：旧 8 列单表（工作表名与文件名保持旧格式，旧断言可继续用）；
 * - CSV：固定 8 列明细 + 合计（不放宽成三表）；
 * - 单货主导出：先在服务端按货主+当前筛选过滤，再生成任何工作表/汇总，其他货主不进入文件；
 * - `versionToken` 可选：提供时与当前范围/快照不一致返回 409 `STOCK_AS_OF_STALE`，不生成文件。
 */
export async function exportStockAsOf(db: Database, input: StockAsOfExportQueryInput): Promise<StockAsOfFile> {
  const query = stockAsOfExportQuerySchema.parse(input);
  // 导出全部筛选行（忽略分页），不复用分页后的 rows。
  const data = await readStockAsOfAll(db, query);
  assertToken(query.versionToken, data);
  if (data.rows.length > WEB_EXPORT_MAX_ROWS)
    throw new AppError('EXPORT_TOO_LARGE', stockAsOfCopy.exportTooLarge, 422, { actualRows: data.rows.length });
  const layout = query.layout ?? 'reconciliation';
  // 单家导出保护：请求只含一个货主时，最终行集不得出现其他货主（先过滤再生成）。
  assertSingleOwnerScope(data, [...new Set([...(query.owner ?? []), ...(query.ownerCodes ?? [])])]);
  return {
    filename: exportFilename(data, query.format, layout),
    mediaType:
      query.format === 'csv'
        ? 'text/csv; charset=utf-8'
        : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer:
      query.format === 'csv'
        ? csvBuffer(data)
        : layout === 'legacy'
          ? await legacyXlsxBuffer(data)
          : await reconciliationXlsxBuffer(data),
  };
}

/** P17（C10）：预览接口。只读，不生成文件、不写审计；返回同一版本令牌。 */
export async function previewStockAsOf(
  db: Database,
  input: StockAsOfExportQueryInput,
): Promise<StockAsOfExportPreview> {
  const query = stockAsOfExportQuerySchema.parse(input);
  const data = await readStockAsOfAll(db, query);
  const owners = ownerBreakdown(data.rows);
  // F-12：仓库数由同一行集去重（不额外扫全表），与 ownerCount 一起供「N 家/N 仓」显示。
  const warehouseCount = new Set(data.rows.map((row) => row.warehouseCode)).size;
  const bulkNotice =
    owners.length > 5 || warehouseCount > 5
      ? `本次范围含 ${owners.length} 个货主、${warehouseCount} 个仓库，预览仅列行数与前 5 个货主，下载文件包含全部 ${data.rows.length} 行`
      : null;
  return stockAsOfExportPreviewSchema.parse({
    layout: query.layout ?? 'reconciliation',
    format: query.format,
    filename: exportFilename(data, query.format, query.layout ?? 'reconciliation'),
    rowCount: data.rows.length,
    ownerCount: owners.length,
    warehouseCount,
    productCount: data.totals.productCount,
    owners,
    range: data.range,
    basis: data.basis,
    closeVersion: data.closeVersion,
    versionToken: data.versionToken,
    generatedAt: shanghaiIsoNow(),
    bulkNotice,
  });
}

function assertToken(versionToken: string | undefined, data: StockAsOf): void {
  if (!versionToken) return;
  if (versionToken !== data.versionToken) throw new AppError('STOCK_AS_OF_STALE', stockAsOfCopy.stale, 409);
}

function ownerBreakdown(rows: StockAsOfRow[]) {
  const map = new Map<
    string,
    { ownerCode: string; ownerName: string; rowCount: number; packages: number; weightGrams: number }
  >();
  for (const row of rows) {
    const current = map.get(row.ownerCode) ?? {
      ownerCode: row.ownerCode,
      ownerName: row.ownerName,
      rowCount: 0,
      packages: 0,
      weightGrams: 0,
    };
    current.rowCount += 1;
    current.packages += row.packages;
    current.weightGrams += row.weightGrams;
    map.set(row.ownerCode, current);
  }
  return [...map.values()].sort((left, right) => left.ownerName.localeCompare(right.ownerName, 'zh-Hans-CN'));
}

/**
 * 文件名（P17 C1/D5）：`截止库存_<YYYY-MM-DD>_<范围摘要>_<N>款_<M>行_<HHmmssSSS>.<ext>`。
 * 单家加货主名，单款加业务编码（缺失用安全型号）；legacy 保持旧格式 `截止库存_<date>.<ext>`。
 */
export function exportFilename(data: StockAsOf, format: 'xlsx' | 'csv', layout: StockAsOfLayout): string {
  if (layout === 'legacy') return `${stockAsOfCopy.title}_${data.date}.${format}`;
  const owners = new Set(data.rows.map((row) => row.ownerCode));
  const products = new Map(data.rows.map((row) => [row.productCode, row]));
  const scope: string[] = [];
  if (owners.size === 1) {
    const single = data.rows[0]!;
    scope.push(safeFilenamePart(single.ownerName));
    if (products.size === 1) scope.push(safeFilenamePart(single.externalCode ?? single.productModel ?? '未记录'));
  } else if (owners.size > 1) scope.push(stockAsOfCopy.multiOwners);
  scope.push(`${products.size}款`);
  scope.push(`${data.rows.length}行`);
  scope.push(shanghaiTimeStamp());
  return `${stockAsOfCopy.title}_${data.date}_${scope.join('_')}.${format}`;
}

/** Windows/Unix 文件名安全化：去掉非法字符与首尾点号，中文保持原样。 */
function safeFilenamePart(value: string): string {
  const text = value
    .replace(/[\\/:*?"<>|\r\n\t]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\.+$/, '')
    .slice(0, 40);
  return text || '未记录';
}

/** 上海时间 `HHmmssSSS`（同一秒内多次导出也能区分）。 */
export function shanghaiTimeStamp(now = new Date()): string {
  const shanghai = new Date(now.getTime() + 8 * 3_600_000);
  return shanghai.toISOString().slice(11, 23).replace(/[:.]/g, '');
}

/** 上海 ISO 时刻（带 +08:00），用于文件内「生成时刻」。 */
export function shanghaiIsoNow(now = new Date()): string {
  const shanghai = new Date(now.getTime() + 8 * 3_600_000);
  return `${shanghai.toISOString().slice(0, 23)}+08:00`;
}

const textFormat = '@';
const integerFormat = '0';
const tonnesFormat = '0.0000';

interface DatasetRow extends StockAsOfRow {
  tonnes: number;
}

function datasetRows(data: StockAsOf): DatasetRow[] {
  return data.rows.map((row) => ({ ...row, tonnes: row.weightGrams / 1_000_000 }));
}

/** 商品编码列：业务编码写文本（保留前导零），缺失写「未记录」；重复编码在数据提示标出。 */
function codeOf(row: StockAsOfRow): string {
  return row.externalCode ?? stockAsOfCopy.unrecordedCode;
}

function duplicateCodes(rows: StockAsOfRow[]): Set<string> {
  const counts = new Map<string, number>();
  for (const row of rows) {
    const code = codeOf(row);
    if (code === stockAsOfCopy.unrecordedCode) continue;
    const key = `${row.ownerCode}:${code}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return new Set([...counts.entries()].filter(([, count]) => count > 1).map(([key]) => key));
}

function hintOf(row: StockAsOfRow, duplicates: Set<string>): string {
  const hints: string[] = [];
  if (row.packages < 0 || row.weightGrams < 0) hints.push(stockAsOfCopy.negativeHint);
  if (duplicates.has(`${row.ownerCode}:${codeOf(row)}`)) hints.push(stockAsOfCopy.duplicateCodeHint);
  return hints.join('、');
}

function basisLabel(data: StockAsOf): string {
  return data.basis === 'close_snapshot'
    ? `${stockAsOfCopy.basisClose} v${data.closeVersion}（快照）`
    : `${stockAsOfCopy.basisRecalc}（重算结果，非关账原件）`;
}

/** 每张表的 1–7 行表头：标题、截止日、有效范围、口径、合计、生成时刻。 */
function writeSheetHeader(
  sheet: ExcelJS.Worksheet,
  title: string,
  data: StockAsOf,
  headers: readonly string[],
): void {
  const rows: [string, string | number][] = [
    [title, ''],
    ['截止日', `${data.date}（上海业务日，含当天已入账流水）`],
    ['有效范围', data.range],
    ['口径', basisLabel(data)],
    ['合计', `包数 ${data.totals.packages}；重量（吨）${tonnes(data.totals.weightGrams)}`],
    [stockAsOfCopy.generatedAtLabel, shanghaiIsoNow()],
    ['说明', stockAsOfCopy.cutoverNote],
  ];
  for (const [label, value] of rows) {
    const row = sheet.addRow([label, value]);
    row.getCell(1).font = { bold: true };
  }
  const header = sheet.addRow([...headers]);
  header.font = { bold: true };
}

function finishSheet(sheet: ExcelJS.Worksheet, totals: (string | number)[], formats: (string | null)[]): void {
  const row = sheet.addRow(totals);
  row.font = { bold: true };
  formats.forEach((format, index) => {
    if (format) row.getCell(index + 1).numFmt = format;
  });
}

/** 对账汇总：每个货主一行 + 全筛选合计。 */
function reconciliationSheet(book: ExcelJS.Workbook, data: StockAsOf): void {
  const sheet = book.addWorksheet(stockAsOfCopy.reconciliationSheet);
  sheet.columns = STOCK_AS_OF_RECONCILIATION_HEADERS.map((_header, index) => ({
    width: [24, 12, 14, 14, 18, 16][index] ?? 14,
  }));
  writeSheetHeader(sheet, stockAsOfCopy.reconciliationTitle, data, STOCK_AS_OF_RECONCILIATION_HEADERS);
  const groups = new Map<
    string,
    { ownerName: string; products: Set<string>; rows: number; packages: number; weightGrams: number; negative: number }
  >();
  for (const row of data.rows) {
    const current = groups.get(row.ownerCode) ?? {
      ownerName: row.ownerName,
      products: new Set<string>(),
      rows: 0,
      packages: 0,
      weightGrams: 0,
      negative: 0,
    };
    current.products.add(row.productCode);
    current.rows += 1;
    current.packages += row.packages;
    current.weightGrams += row.weightGrams;
    if (row.packages < 0 || row.weightGrams < 0) current.negative += 1;
    groups.set(row.ownerCode, current);
  }
  for (const group of [...groups.values()].sort((left, right) =>
    left.ownerName.localeCompare(right.ownerName, 'zh-Hans-CN'),
  )) {
    const row = sheet.addRow([
      group.ownerName,
      group.products.size,
      group.rows,
      group.packages,
      group.weightGrams / 1_000_000,
      group.negative,
    ]);
    row.getCell(1).numFmt = textFormat;
    row.getCell(2).numFmt = integerFormat;
    row.getCell(3).numFmt = integerFormat;
    row.getCell(4).numFmt = integerFormat;
    row.getCell(5).numFmt = tonnesFormat;
    row.getCell(6).numFmt = integerFormat;
  }
  finishSheet(
    sheet,
    [
      '全筛选合计',
      data.totals.productCount,
      data.rows.length,
      data.totals.packages,
      data.totals.weightGrams / 1_000_000,
      data.negativeRows,
    ],
    [textFormat, integerFormat, integerFormat, integerFormat, tonnesFormat, integerFormat],
  );
}

/** 商品汇总：每个货主×商品一行 + 全筛选合计。 */
function productSheet(book: ExcelJS.Workbook, data: StockAsOf): void {
  const sheet = book.addWorksheet(stockAsOfCopy.productSheet);
  sheet.columns = STOCK_AS_OF_PRODUCT_HEADERS.map((_header, index) => ({
    width: [22, 18, 30, 18, 12, 12, 16, 18][index] ?? 14,
  }));
  writeSheetHeader(sheet, stockAsOfCopy.productTitle, data, STOCK_AS_OF_PRODUCT_HEADERS);
  const rows = datasetRows(data);
  const duplicates = duplicateCodes(rows);
  const groups = new Map<string, DatasetRow & { warehouses: Set<string>; packages: number; weightGrams: number }>();
  for (const row of rows) {
    const key = `${row.ownerCode}:${row.productCode}`;
    const current = groups.get(key) ?? { ...row, warehouses: new Set<string>(), packages: 0, weightGrams: 0 };
    current.warehouses.add(row.warehouseCode);
    current.packages += row.packages;
    current.weightGrams += row.weightGrams;
    groups.set(key, current);
  }
  for (const group of [...groups.values()].sort(
    (left, right) =>
      left.ownerName.localeCompare(right.ownerName, 'zh-Hans-CN') ||
      codeOf(left).localeCompare(codeOf(right)),
  )) {
    const row = sheet.addRow([
      group.ownerName,
      codeOf(group),
      group.productName,
      group.productModel ?? '',
      group.warehouses.size,
      group.packages,
      group.weightGrams / 1_000_000,
      hintOf(group, duplicates),
    ]);
    row.getCell(1).numFmt = textFormat;
    row.getCell(2).numFmt = textFormat;
    row.getCell(3).numFmt = textFormat;
    row.getCell(4).numFmt = textFormat;
    row.getCell(5).numFmt = integerFormat;
    row.getCell(6).numFmt = integerFormat;
    row.getCell(7).numFmt = tonnesFormat;
    row.getCell(8).numFmt = textFormat;
  }
  finishSheet(
    sheet,
    [
      '全筛选合计',
      '',
      '',
      '',
      '',
      data.totals.packages,
      data.totals.weightGrams / 1_000_000,
      '',
    ],
    [textFormat, textFormat, textFormat, textFormat, null, integerFormat, tonnesFormat, textFormat],
  );
}

/** 分仓明细：每个货主×商品×仓库一行 + 全筛选合计。 */
function warehouseSheet(book: ExcelJS.Workbook, data: StockAsOf): void {
  const sheet = book.addWorksheet(stockAsOfCopy.warehouseSheet);
  sheet.columns = STOCK_AS_OF_WAREHOUSE_HEADERS.map((_header, index) => ({
    width: [22, 18, 30, 18, 20, 12, 16, 18][index] ?? 14,
  }));
  writeSheetHeader(sheet, stockAsOfCopy.warehouseTitle, data, STOCK_AS_OF_WAREHOUSE_HEADERS);
  const rows = datasetRows(data);
  const duplicates = duplicateCodes(rows);
  for (const row of [...rows].sort(
    (left, right) =>
      left.ownerName.localeCompare(right.ownerName, 'zh-Hans-CN') ||
      codeOf(left).localeCompare(codeOf(right)) ||
      left.warehouseName.localeCompare(right.warehouseName, 'zh-Hans-CN'),
  )) {
    const line = sheet.addRow([
      row.ownerName,
      codeOf(row),
      row.productName,
      row.productModel ?? '',
      row.warehouseName,
      row.packages,
      row.tonnes,
      hintOf(row, duplicates),
    ]);
    line.getCell(1).numFmt = textFormat;
    line.getCell(2).numFmt = textFormat;
    line.getCell(3).numFmt = textFormat;
    line.getCell(4).numFmt = textFormat;
    line.getCell(5).numFmt = textFormat;
    line.getCell(6).numFmt = integerFormat;
    line.getCell(7).numFmt = tonnesFormat;
    line.getCell(8).numFmt = textFormat;
  }
  finishSheet(
    sheet,
    ['全筛选合计', '', '', '', '', data.totals.packages, data.totals.weightGrams / 1_000_000, ''],
    [textFormat, textFormat, textFormat, textFormat, textFormat, integerFormat, tonnesFormat, textFormat],
  );
}

async function reconciliationXlsxBuffer(data: StockAsOf): Promise<Buffer> {
  const book = new ExcelJS.Workbook();
  reconciliationSheet(book, data);
  productSheet(book, data);
  warehouseSheet(book, data);
  return Buffer.from(await book.xlsx.writeBuffer());
}

/**
 * 单家导出保护：请求范围只有一个货主时，行集出现其他货主即明确 422，
 * 不生成含其他货主隐藏行/缓存的文件（正常路径已在查询阶段过滤）。
 */
function assertSingleOwnerScope(data: StockAsOf, requestedOwners: string[]): void {
  if (requestedOwners.length !== 1) return;
  const expected = requestedOwners[0]!;
  if (data.rows.some((row) => row.ownerCode !== expected))
    throw new AppError('STOCK_AS_OF_SCOPE_INVALID', stockAsOfCopy.scopeInvalid, 422);
}

// 旧 8 列单表（legacy）：只写名称与业务数量，不写仓库/货主/商品内部编码、ID 或 UUID。
function rowCells(data: StockAsOf, row: StockAsOfRow): (string | number)[] {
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

async function legacyXlsxBuffer(data: StockAsOf): Promise<Buffer> {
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
