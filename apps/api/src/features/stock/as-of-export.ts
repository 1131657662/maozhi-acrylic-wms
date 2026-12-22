import ExcelJS from 'exceljs';
import {
  tonnes,
  listTime,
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
  type StockAsOfPreviewSheet,
  type StockAsOfRow,
} from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { AppError } from '../../shared/errors.ts';
import { csvCell } from '../web-exports/csv-writer.ts';
import { readStockAsOfAll } from './as-of.ts';
import { fieldAllowed, loadFieldPermissions } from './owner-field-access.ts';

/** F-03R：来源说明——名称/型号取当前档案，历史数量按稳定身份汇总，不改写历史名称。 */
export const STOCK_AS_OF_SOURCE_NOTE = '名称、型号按当前商品档案显示，未保留当日名称与规格。';
/** F-08R：货主关闭业务编码导出时的文件内说明（多货主整列省略，不输出该值）。 */
export const STOCK_AS_OF_CODE_OMITTED_NOTE = '部分货主已关闭业务编码导出，本文件省略「商品编码」列。';

interface ExportNotes {
  /** 是否输出「商品编码」列（任一货主关闭即整列省略）。 */
  includeExternalCode: boolean;
  /** 表头/说明行与预览 range 共用的中文说明。 */
  note: string;
}

export interface StockAsOfFile {
  filename: string;
  mediaType: string;
  buffer: Buffer;
}

const HEADER_FILL: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FFEDEDED' },
};
const TOTAL_FILL: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FFE2E2E2' },
};

/**
 * P17/P19 截止库存导出：
 * - `layout=reconciliation`（默认）：XLSX 三工作表（对账汇总/商品汇总/分仓明细），
 *   P19 起冻结表头（第 8 行）、长名称/型号换行并设行高、表头/合计加粗+底纹；保持静态值、无公式；
 * - `layout=legacy`：旧 8 列单表（工作表名与文件名保持旧格式，表头在第 1 行并冻结）；
 * - CSV：固定 8 列明细 + 合计（不放宽成三表）；
 * - 单货主导出：先在服务端按货主+当前筛选过滤，再生成任何工作表/汇总，其他货主不进入文件；
 * - `versionToken` 可选：提供时与当前范围/快照/全量明细/字段配置不一致返回 409 `STOCK_AS_OF_STALE`；
 * - P19：cells 中失效组合（未知/越权）禁止导出/预览，无余额组合按实际返回行导出。
 */
export async function exportStockAsOf(db: Database, input: StockAsOfExportQueryInput): Promise<StockAsOfFile> {
  const query = stockAsOfExportQuerySchema.parse(input);
  // 导出全部筛选行（忽略分页），不复用分页后的 rows。
  const data = await readStockAsOfAll(db, query);
  assertCellsUsable(data);
  assertToken(query.versionToken, data);
  if (data.rows.length > WEB_EXPORT_MAX_ROWS)
    throw new AppError('EXPORT_TOO_LARGE', stockAsOfCopy.exportTooLarge, 422, { actualRows: data.rows.length });
  const layout = query.layout ?? 'reconciliation';
  // 单家导出保护：请求只含一个货主时，最终行集不得出现其他货主（先过滤再生成）。
  const requestedOwners = [...new Set([...(query.owner ?? []), ...(query.ownerCodes ?? [])])];
  assertSingleOwnerScope(data, requestedOwners);
  const notes = await exportNotes(db, data);
  assertOwnerCodeExportable(layout, requestedOwners, data, notes);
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
          : await reconciliationXlsxBuffer(data, notes),
  };
}

/** P19：失效组合（身份未知/越权）条件失效、禁止导出/预览；无余额组合允许按实际行导出。 */
function assertCellsUsable(data: StockAsOf): void {
  if (data.cellsMeta && data.cellsMeta.absentCells.length)
    throw new AppError('STOCK_AS_OF_CELLS_INVALID', stockAsOfCopy.cellsAbsent, 422);
}

function assertOwnerCodeExportable(
  layout: StockAsOfLayout,
  requestedOwners: string[],
  data: StockAsOf,
  notes: ExportNotes,
): void {
  if (layout === 'reconciliation' && requestedOwners.length === 1 && data.rows.length && !notes.includeExternalCode)
    throw new AppError(
      'OWNER_FIELD_NOT_EXPORTABLE',
      '该货主已关闭业务商品编码导出，请移除业务编码列（或改用旧版格式/CSV）后重试',
      422,
    );
}

/** F-03R / F-08R：按货主有效字段配置决定是否输出业务编码列，并生成文件内说明。 */
async function exportNotes(db: Database, data: StockAsOf): Promise<ExportNotes> {
  const ownerCodes = [...new Set(data.rows.map((row) => row.ownerCode))];
  const permissions = await loadFieldPermissions(db, ownerCodes);
  // legacy/CSV 从不输出业务编码列（旧 8 列结构），只有三表需要按配置省略整列。
  const includeExternalCode = fieldAllowed(permissions.combined, 'exportable', 'externalCode');
  const parts = [STOCK_AS_OF_SOURCE_NOTE];
  if (!includeExternalCode) parts.push(STOCK_AS_OF_CODE_OMITTED_NOTE);
  return { includeExternalCode, note: parts.join('；') };
}

/** P17/P19 预览接口。只读，不生成文件、不写审计；返回同一版本令牌与服务端全量分组预览。 */
export async function previewStockAsOf(
  db: Database,
  input: StockAsOfExportQueryInput,
): Promise<StockAsOfExportPreview> {
  const query = stockAsOfExportQuerySchema.parse(input);
  const data = await readStockAsOfAll(db, query);
  assertCellsUsable(data);
  // P19：预览带 token 也校验（查询/预览/导出同源同版）。
  assertToken(query.versionToken, data);
  const layout = query.layout ?? 'reconciliation';
  const requestedOwners = [...new Set([...(query.owner ?? []), ...(query.ownerCodes ?? [])])];
  assertSingleOwnerScope(data, requestedOwners);
  const notes = await exportNotes(db, data);
  assertOwnerCodeExportable(layout, requestedOwners, data, notes);
  const owners = ownerBreakdown(data.rows);
  // F-12：仓库数由同一行集去重（不额外扫全表），与 ownerCount 一起供「N 家/N 仓」显示。
  const warehouseCount = new Set(data.rows.map((row) => row.warehouseCode)).size;
  const bulkNotice =
    owners.length > 5 || warehouseCount > 5
      ? `共 ${owners.length} 位货主、${warehouseCount} 个仓库。预览只显示行数和前 5 位货主，下载文件含全部 ${data.rows.length} 行。`
      : null;
  return stockAsOfExportPreviewSchema.parse({
    layout,
    format: query.format,
    filename: exportFilename(data, query.format, layout),
    rowCount: data.rows.length,
    ownerCount: owners.length,
    warehouseCount,
    productCount: data.totals.productCount,
    owners,
    range: data.range,
    basis: data.basis,
    basisReason: data.basisReason,
    closeVersion: data.closeVersion,
    versionToken: data.versionToken,
    generatedAt: shanghaiIsoNow(),
    bulkNotice,
    previews: buildPreviews(data, notes),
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
function codeOf(row: Pick<StockAsOfRow, 'externalCode'>): string {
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
  if (data.basis === 'close_snapshot') return `${stockAsOfCopy.basisClose} v${data.closeVersion}`;
  // R1-F03：单层自动重算必须明确标注「单层按流水重算、非关账原件」，与查询 range/页面口径一致。
  if (data.basisReason === 'layer_scope')
    return `${stockAsOfCopy.basisRecalc}（${stockAsOfCopy.layerScopeRecalc}；关账记录只保存两类计量合并后的库存，不是关账时保存的库存）`;
  return `${stockAsOfCopy.basisRecalc}（不是关账时保存的库存）`;
}

/* ------------------------------------------------------------------ *
 * P19：服务端全量分组（XLSX 与预览共用同一分组/排序/提示口径）
 * ------------------------------------------------------------------ */

interface ReconciliationGroup {
  ownerName: string;
  productCount: number;
  rowCount: number;
  packages: number;
  weightGrams: number;
  negativeRows: number;
}

function reconciliationGroups(data: StockAsOf): ReconciliationGroup[] {
  const map = new Map<
    string,
    { ownerName: string; products: Set<string>; rows: number; packages: number; weightGrams: number; negative: number }
  >();
  for (const row of data.rows) {
    const current = map.get(row.ownerCode) ?? {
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
    map.set(row.ownerCode, current);
  }
  return [...map.values()]
    .sort((left, right) => left.ownerName.localeCompare(right.ownerName, 'zh-Hans-CN'))
    .map((group) => ({
      ownerName: group.ownerName,
      productCount: group.products.size,
      rowCount: group.rows,
      packages: group.packages,
      weightGrams: group.weightGrams,
      negativeRows: group.negative,
    }));
}

interface ProductGroupRow {
  ownerCode: string;
  ownerName: string;
  externalCode: string | null;
  productName: string;
  productModel: string | null;
  warehouseCount: number;
  packages: number;
  weightGrams: number;
  hint: string;
}

function productGroups(data: StockAsOf): ProductGroupRow[] {
  const rows = datasetRows(data);
  const duplicates = duplicateCodes(rows);
  const groups = new Map<
    string,
    { row: DatasetRow; warehouses: Set<string>; packages: number; weightGrams: number }
  >();
  for (const row of rows) {
    const key = `${row.ownerCode}:${row.productCode}`;
    const current = groups.get(key) ?? { row, warehouses: new Set<string>(), packages: 0, weightGrams: 0 };
    current.warehouses.add(row.warehouseCode);
    current.packages += row.packages;
    current.weightGrams += row.weightGrams;
    groups.set(key, current);
  }
  return [...groups.values()]
    .sort(
      (left, right) =>
        left.row.ownerName.localeCompare(right.row.ownerName, 'zh-Hans-CN') ||
        codeOf(left.row).localeCompare(codeOf(right.row)),
    )
    .map((group) => ({
      ownerCode: group.row.ownerCode,
      ownerName: group.row.ownerName,
      externalCode: group.row.externalCode,
      productName: group.row.productName,
      productModel: group.row.productModel,
      warehouseCount: group.warehouses.size,
      packages: group.packages,
      weightGrams: group.weightGrams,
      hint: hintOf(
        {
          ...group.row,
          packages: group.packages,
          weightGrams: group.weightGrams,
        } as StockAsOfRow,
        duplicates,
      ),
    }));
}

interface WarehouseGroupRow {
  ownerCode: string;
  ownerName: string;
  externalCode: string | null;
  productName: string;
  productModel: string | null;
  warehouseName: string;
  packages: number;
  weightGrams: number;
  hint: string;
}

function warehouseGroups(data: StockAsOf): WarehouseGroupRow[] {
  const rows = datasetRows(data);
  const duplicates = duplicateCodes(rows);
  return [...rows]
    .sort(
      (left, right) =>
        left.ownerName.localeCompare(right.ownerName, 'zh-Hans-CN') ||
        codeOf(left).localeCompare(codeOf(right)) ||
        left.warehouseName.localeCompare(right.warehouseName, 'zh-Hans-CN'),
    )
    .map((row) => ({
      ownerCode: row.ownerCode,
      ownerName: row.ownerName,
      externalCode: row.externalCode,
      productName: row.productName,
      productModel: row.productModel,
      warehouseName: row.warehouseName,
      packages: row.packages,
      weightGrams: row.weightGrams,
      hint: hintOf(row, duplicates),
    }));
}

function productHeaders(includeCode: boolean): string[] {
  return includeCode
    ? [...STOCK_AS_OF_PRODUCT_HEADERS]
    : STOCK_AS_OF_PRODUCT_HEADERS.filter((header) => header !== '商品编码');
}

function warehouseHeaders(includeCode: boolean): string[] {
  return includeCode
    ? [...STOCK_AS_OF_WAREHOUSE_HEADERS]
    : STOCK_AS_OF_WAREHOUSE_HEADERS.filter((header) => header !== '商品编码');
}

function tonnesText(weightGrams: number): string {
  return (weightGrams / 1_000_000).toFixed(4);
}

function reconciliationTotalCells(data: StockAsOf): string[] {
  return [
    '全筛选合计',
    String(data.totals.productCount),
    String(data.rows.length),
    String(data.totals.packages),
    tonnesText(data.totals.weightGrams),
    String(data.negativeRows),
  ];
}

function totalsWithCode(data: StockAsOf, includeCode: boolean): string[] {
  return includeCode
    ? ['全筛选合计', '', '', '', '', String(data.totals.packages), tonnesText(data.totals.weightGrams), '']
    : ['全筛选合计', '', '', '', String(data.totals.packages), tonnesText(data.totals.weightGrams), ''];
}

/** P19：三工作表服务端全量分组预览（前 5 行 + 分组总数 + 合计行），不依赖前端 200 行。 */
function buildPreviews(
  data: StockAsOf,
  notes: ExportNotes,
): { reconciliation: StockAsOfPreviewSheet; product: StockAsOfPreviewSheet; warehouse: StockAsOfPreviewSheet } {
  const includeCode = notes.includeExternalCode;
  const reconRows = reconciliationGroups(data).map((group) => [
    group.ownerName,
    String(group.productCount),
    String(group.rowCount),
    String(group.packages),
    tonnesText(group.weightGrams),
    String(group.negativeRows),
  ]);
  const productSheetHeaders = productHeaders(includeCode);
  const productRows = productGroups(data).map((group) => [
    group.ownerName,
    ...(includeCode ? [group.externalCode ?? stockAsOfCopy.unrecordedCode] : []),
    group.productName,
    group.productModel ?? '',
    String(group.warehouseCount),
    String(group.packages),
    tonnesText(group.weightGrams),
    group.hint,
  ]);
  const warehouseSheetHeaders = warehouseHeaders(includeCode);
  const warehouseRows = warehouseGroups(data).map((group) => [
    group.ownerName,
    ...(includeCode ? [group.externalCode ?? stockAsOfCopy.unrecordedCode] : []),
    group.productName,
    group.productModel ?? '',
    group.warehouseName,
    String(group.packages),
    tonnesText(group.weightGrams),
    group.hint,
  ]);
  return {
    reconciliation: {
      key: 'reconciliation',
      title: stockAsOfCopy.reconciliationTitle,
      headers: [...STOCK_AS_OF_RECONCILIATION_HEADERS],
      rows: reconRows.slice(0, 5),
      rowCount: reconRows.length,
      totalRow: reconciliationTotalCells(data),
    },
    product: {
      key: 'product',
      title: stockAsOfCopy.productTitle,
      headers: productSheetHeaders,
      rows: productRows.slice(0, 5),
      rowCount: productRows.length,
      totalRow: totalsWithCode(data, includeCode),
    },
    warehouse: {
      key: 'warehouse',
      title: stockAsOfCopy.warehouseTitle,
      headers: warehouseSheetHeaders,
      rows: warehouseRows.slice(0, 5),
      rowCount: warehouseRows.length,
      totalRow: totalsWithCode(data, includeCode),
    },
  };
}

/* ------------------------------------------------------------------ *
 * XLSX 写出（静态服务端值；无公式/无表对象/无仓库块）
 * ------------------------------------------------------------------ */

const headerFormats: Record<string, string | null> = {
  货主: textFormat,
  商品编码: textFormat,
  品名: textFormat,
  型号: textFormat,
  仓库数: integerFormat,
  包数: integerFormat,
  '重量（吨）': tonnesFormat,
  需核对事项: textFormat,
  仓库: textFormat,
};

const reconciliationFormats: Record<string, string | null> = {
  货主: textFormat,
  商品数: integerFormat,
  库存行数: integerFormat,
  包数: integerFormat,
  '重量（吨）': tonnesFormat,
  负库存行数: integerFormat,
};

function applyFormats(row: ExcelJS.Row, headers: string[], formats: Record<string, string | null>): void {
  headers.forEach((header, index) => {
    const format = formats[header];
    if (format) row.getCell(index + 1).numFmt = format;
  });
}

function displayWidth(text: string): number {
  let width = 0;
  for (const char of text) width += /[\u1100-\u115F\u2E80-\uA4CF\uAC00-\uD7A3\uF900-\uFAFF\uFE30-\uFE4F\uFF00-\uFF60\uFFE0-\uFFE6]/.test(char) ? 2 : 1;
  return width;
}

/** P19：长名称/型号自动换行并按估算行数设置行高（不改变列/行结构）。 */
function wrapCells(sheet: ExcelJS.Worksheet, row: ExcelJS.Row, headers: string[], wrapHeaders: string[]): void {
  let lines = 1;
  headers.forEach((header, index) => {
    if (!wrapHeaders.includes(header)) return;
    const cell = row.getCell(index + 1);
    cell.alignment = { vertical: 'top', wrapText: true };
    const text = cell.text;
    if (!text) return;
    const width = Number(sheet.getColumn(index + 1).width ?? 12);
    const capacity = Math.max(4, width);
    lines = Math.max(lines, Math.ceil(displayWidth(text) / capacity));
  });
  if (lines > 1) row.height = Math.min(160, 15 * lines + 2);
}

/** 每张表的 1–7 行表头：标题、截止日、有效范围、库存计算依据、合计、生成时间；第 8 行列表头并冻结。 */
function writeSheetHeader(
  sheet: ExcelJS.Worksheet,
  title: string,
  data: StockAsOf,
  headers: readonly string[],
  note: string,
): void {
  const rows: [string, string | number][] = [
    [title, ''],
    ['截止日', `${data.date}（上海业务日，含当天已入账流水）`],
    ['有效范围', data.range],
    ['库存计算依据', basisLabel(data)],
    ['合计', `包数 ${data.totals.packages}；重量（吨）${tonnes(data.totals.weightGrams)}`],
    [stockAsOfCopy.generatedAtLabel, listTime(shanghaiIsoNow())],
    ['说明', `${stockAsOfCopy.cutoverNote}；${note}`],
  ];
  for (const [index, [label, value]] of rows.entries()) {
    const row = sheet.addRow([label, value]);
    row.getCell(1).font = { bold: true };
    row.getCell(1).alignment = { vertical: 'top', wrapText: true };
    row.getCell(2).alignment = { vertical: 'top', wrapText: true };
    // L-01：有效范围/说明等说明区值为长文本；值区合并 B…末列并换行、按估算行数增行高，
    // 不改变 A 列标签、第 8 行表头、冻结、数据区列宽与数值格式。
    if (index > 0 && headers.length > 2) {
      sheet.mergeCells(row.number, 2, row.number, headers.length);
      const capacity = Math.max(
        8,
        headers
          .slice(1)
          .reduce((sum, _header, columnIndex) => sum + Number(sheet.getColumn(columnIndex + 2).width ?? 12), 0) - 2,
      );
      const lines = Math.max(1, Math.ceil(displayWidth(String(value ?? '')) / capacity));
      // 说明区统一给出可读下限；长文本按估算行数增高（封顶避免异常超长）。
      row.height = Math.min(160, Math.max(18, 15 * lines + 2));
    }
  }
  const header = sheet.addRow([...headers]);
  header.font = { bold: true };
  header.fill = HEADER_FILL;
  header.alignment = { vertical: 'middle', wrapText: true };
  header.height = 22;
  // P19：冻结表头（第 8 行），下载文件与预览同源结构。
  sheet.views = [{ state: 'frozen', ySplit: 8, topLeftCell: 'A9' }];
}

function finishSheet(sheet: ExcelJS.Worksheet, totals: (string | number)[], formats: (string | null)[]): void {
  const row = sheet.addRow(totals);
  row.font = { bold: true };
  row.fill = TOTAL_FILL;
  formats.forEach((format, index) => {
    if (format) row.getCell(index + 1).numFmt = format;
  });
}

/** 对账汇总：每个货主一行 + 全筛选合计。 */
function reconciliationSheet(book: ExcelJS.Workbook, data: StockAsOf, notes: ExportNotes): void {
  const sheet = book.addWorksheet(stockAsOfCopy.reconciliationSheet);
  const headers = [...STOCK_AS_OF_RECONCILIATION_HEADERS];
  sheet.columns = headers.map((_header, index) => ({
    width: [24, 12, 14, 14, 18, 16][index] ?? 14,
  }));
  writeSheetHeader(sheet, stockAsOfCopy.reconciliationTitle, data, headers, notes.note);
  for (const group of reconciliationGroups(data)) {
    const row = sheet.addRow([
      group.ownerName,
      group.productCount,
      group.rowCount,
      group.packages,
      group.weightGrams / 1_000_000,
      group.negativeRows,
    ]);
    applyFormats(row, headers, reconciliationFormats);
    wrapCells(sheet, row, headers, ['货主']);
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
function productSheet(book: ExcelJS.Workbook, data: StockAsOf, notes: ExportNotes): void {
  const sheet = book.addWorksheet(stockAsOfCopy.productSheet);
  const includeCode = notes.includeExternalCode;
  const headers = productHeaders(includeCode);
  const widths: Record<string, number> = {
    货主: 22,
    商品编码: 18,
    品名: 30,
    型号: 18,
    仓库数: 12,
    包数: 12,
    '重量（吨）': 16,
  需核对事项: 18,
  };
  sheet.columns = headers.map((header) => ({ width: widths[header] ?? 14 }));
  writeSheetHeader(sheet, stockAsOfCopy.productTitle, data, headers, notes.note);
  for (const group of productGroups(data)) {
    const row = sheet.addRow([
      group.ownerName,
      ...(includeCode ? [group.externalCode ?? stockAsOfCopy.unrecordedCode] : []),
      group.productName,
      group.productModel ?? '',
      group.warehouseCount,
      group.packages,
      group.weightGrams / 1_000_000,
      group.hint,
    ]);
    applyFormats(row, headers, headerFormats);
    wrapCells(sheet, row, headers, ['货主', '品名', '型号']);
  }
  finishSheet(
    sheet,
    includeCode
      ? ['全筛选合计', '', '', '', '', data.totals.packages, data.totals.weightGrams / 1_000_000, '']
      : ['全筛选合计', '', '', '', data.totals.packages, data.totals.weightGrams / 1_000_000, ''],
    includeCode
      ? [textFormat, textFormat, textFormat, textFormat, null, integerFormat, tonnesFormat, textFormat]
      : [textFormat, textFormat, textFormat, null, integerFormat, tonnesFormat, textFormat],
  );
}

/** 分仓明细：每个货主×商品×仓库一行 + 全筛选合计。 */
function warehouseSheet(book: ExcelJS.Workbook, data: StockAsOf, notes: ExportNotes): void {
  const sheet = book.addWorksheet(stockAsOfCopy.warehouseSheet);
  const includeCode = notes.includeExternalCode;
  const headers = warehouseHeaders(includeCode);
  const widths: Record<string, number> = {
    货主: 22,
    商品编码: 18,
    品名: 30,
    型号: 18,
    仓库: 20,
    包数: 12,
    '重量（吨）': 16,
  需核对事项: 18,
  };
  sheet.columns = headers.map((header) => ({ width: widths[header] ?? 14 }));
  writeSheetHeader(sheet, stockAsOfCopy.warehouseTitle, data, headers, notes.note);
  for (const group of warehouseGroups(data)) {
    const row = sheet.addRow([
      group.ownerName,
      ...(includeCode ? [group.externalCode ?? stockAsOfCopy.unrecordedCode] : []),
      group.productName,
      group.productModel ?? '',
      group.warehouseName,
      group.packages,
      group.weightGrams / 1_000_000,
      group.hint,
    ]);
    applyFormats(row, headers, headerFormats);
    wrapCells(sheet, row, headers, ['货主', '品名', '型号', '仓库']);
  }
  finishSheet(
    sheet,
    includeCode
      ? ['全筛选合计', '', '', '', '', data.totals.packages, data.totals.weightGrams / 1_000_000, '']
      : ['全筛选合计', '', '', '', data.totals.packages, data.totals.weightGrams / 1_000_000, ''],
    includeCode
      ? [textFormat, textFormat, textFormat, textFormat, textFormat, integerFormat, tonnesFormat, textFormat]
      : [textFormat, textFormat, textFormat, textFormat, integerFormat, tonnesFormat, textFormat],
  );
}

async function reconciliationXlsxBuffer(data: StockAsOf, notes: ExportNotes): Promise<Buffer> {
  const book = new ExcelJS.Workbook();
  reconciliationSheet(book, data, notes);
  productSheet(book, data, notes);
  warehouseSheet(book, data, notes);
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
    { header: '需核对事项', width: 20 },
  ];
  // P19：legacy 表头在第 1 行并冻结；长商品/规格换行并设行高；合计加粗+底纹。
  const headerRow = sheet.getRow(1);
  headerRow.font = { bold: true };
  headerRow.fill = HEADER_FILL;
  sheet.views = [{ state: 'frozen', ySplit: 1, topLeftCell: 'A2' }];
  const legacyHeaders = ['仓库', '货主', '商品', '规格', '包数', '吨数', '截止日', '需核对事项'];
  for (const row of data.rows) {
    const line = sheet.addRow(rowCells(data, row));
    wrapCells(sheet, line, legacyHeaders, ['仓库', '商品', '规格']);
  }
  const total = sheet.addRow(totalCells(data));
  total.font = { bold: true };
  total.fill = TOTAL_FILL;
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
