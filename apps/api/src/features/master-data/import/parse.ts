import type { CustomFieldValueDefinition, MasterImportKind } from '@wms/contracts';
import ExcelJS from 'exceljs';
import { parse as parseCsv } from 'csv-parse/sync';
import { AppError } from '../../../shared/errors.ts';
import { cellText, customFieldCellValue } from './cells.ts';
import { MASTER_IMPORT_MAX_BYTES, MASTER_IMPORT_MAX_ROWS } from './constants.ts';
import {
  BATCH_LEVEL_HEADER,
  coreHeaders,
  customFieldLabel,
  isCoreHeader,
  normalizeHeader,
  normalizedLabel,
} from './headers.ts';
import type { ParsedImportRow } from './types.ts';

interface SheetRow {
  rowNo: number;
  values: string[];
}

async function xlsxRows(bytes: Buffer): Promise<SheetRow[]> {
  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.load(bytes as unknown as ArrayBuffer);
  } catch {
    throw new AppError('MASTER_IMPORT_FILE_INVALID', '无法解析 Excel 文件，请用导入模板另存为 .xlsx 后重试', 422);
  }
  const sheet = workbook.worksheets[0];
  if (!sheet) throw new AppError('MASTER_IMPORT_FILE_INVALID', 'Excel 文件没有工作表', 422);
  const rows: SheetRow[] = [];
  sheet.eachRow({ includeEmpty: false }, (row) => {
    const values: string[] = [];
    row.eachCell({ includeEmpty: true }, (cell) => values.push(cellText(cell.value)));
    rows.push({ rowNo: row.number, values });
  });
  return rows;
}

function csvRows(bytes: Buffer): SheetRow[] {
  try {
    // info+lines：空行/多行单元格被跳过或合并时，按源文件物理行号回填 rowNo（F3）。
    const records = parseCsv(bytes.toString('utf8').replace(/^\uFEFF/, ''), {
      bom: true,
      skip_empty_lines: true,
      relax_column_count: true,
      trim: true,
      info: true,
    }) as unknown as Array<{ record: string[]; info: { lines: number; empty_lines: number } }>;
    let previousEnd = 0;
    let previousEmpty = 0;
    return records.map(({ record, info }) => {
      const span = Math.max(1, info.lines - previousEnd - (info.empty_lines - previousEmpty));
      const rowNo = info.lines - span + 1;
      previousEnd = info.lines;
      previousEmpty = info.empty_lines;
      return { rowNo, values: record };
    });
  } catch {
    throw new AppError('MASTER_IMPORT_FILE_INVALID', '无法解析 CSV 文件，请保存为 UTF-8 后重试', 422);
  }
}

function trimTrailing(values: string[]): string[] {
  let end = values.length;
  while (end > 0 && values[end - 1] === '') end -= 1;
  return values.slice(0, end);
}

function headerError(message: string): never {
  throw new AppError('MASTER_IMPORT_HEADER', message, 422);
}

/** 表头 → 列位置；未知列、重复列、空表头、自定义字段标签都无法静默丢弃。 */
function resolveColumns(kind: MasterImportKind, headerRow: SheetRow, active: CustomFieldValueDefinition[]) {
  const headers = trimTrailing(headerRow.values).map(normalizeHeader);
  if (!headers.some(Boolean)) headerError('表格缺少表头');
  if (headers.some((header) => !header)) headerError('表头不能有空列，请按导入模板填写');
  const duplicated = headers.filter((header, index) => headers.indexOf(header) !== index);
  if (duplicated.length) headerError(`表头存在重复列：${[...new Set(duplicated)].join('、')}`);
  const byLabel = new Map(active.map((definition) => [normalizedLabel(definition.label), definition]));
  const columns = new Map<string, number>();
  const customColumns: { definition: CustomFieldValueDefinition; index: number }[] = [];
  const unknown: string[] = [];
  headers.forEach((header, index) => {
    if (isCoreHeader(kind, header)) {
      columns.set(header, index);
      return;
    }
    const label = customFieldLabel(header);
    if (label === null) {
      unknown.push(header);
      return;
    }
    const definition = byLabel.get(normalizedLabel(label));
    if (!definition) {
      unknown.push(header);
      return;
    }
    customColumns.push({ definition, index });
  });
  if (unknown.length) {
    if (kind === 'batches' && unknown.includes(BATCH_LEVEL_HEADER))
      headerError(
        '批次导入不含「等级」列：等级属单据行信息（P3-3 起录入），批次主数据不保存等级；请删除该列后重新导入',
      );
    headerError(`表头含未识别的列：${unknown.join('、')}；可用列：${availableColumns(kind, active)}`);
  }
  const required = ['货主', '品名', '规格'];
  if (kind === 'batches') required.push('批号');
  const missing = required.filter((header) => !columns.has(header));
  if (missing.length) headerError(`表头需包含「${missing.join('」「')}」列；可用列：${availableColumns(kind, active)}`);
  return { columns, customColumns };
}

function availableColumns(kind: MasterImportKind, active: CustomFieldValueDefinition[]): string {
  return [...coreHeaders(kind), ...active.map((definition) => `自定义字段：${definition.label}`)].join('、');
}

/**
 * 解析上传文件（P2-6）：扩展名/大小/表头/空文件/行数在这里整文件拒绝；
 * 逐行业务校验由 evaluate 完成。行号用源文件行号（表头第 1 行，数据从第 2 行）。
 */
export async function parseImportFile(
  kind: MasterImportKind,
  fileName: string,
  bytes: Buffer,
  active: CustomFieldValueDefinition[],
): Promise<ParsedImportRow[]> {
  if (!/\.(xlsx|csv)$/i.test(fileName))
    throw new AppError('MASTER_IMPORT_FILE_INVALID', '仅支持 .xlsx 或 .csv 文件', 422);
  if (!bytes.length) throw new AppError('MASTER_IMPORT_FILE_INVALID', '请选择完整的表格文件', 422);
  if (bytes.length > MASTER_IMPORT_MAX_BYTES)
    throw new AppError('MASTER_IMPORT_FILE_INVALID', '表格文件不能超过 2 MB', 422);
  const sheetRows = fileName.toLowerCase().endsWith('.xlsx') ? await xlsxRows(bytes) : csvRows(bytes);
  const headerRow = sheetRows[0];
  if (!headerRow) headerError('表格缺少表头');
  const { columns, customColumns } = resolveColumns(kind, headerRow, active);
  const dataRows = sheetRows.slice(1).filter((row) => row.values.some((value) => value !== ''));
  if (!dataRows.length) throw new AppError('MASTER_IMPORT_EMPTY', '表格没有可导入的数据行', 422);
  if (dataRows.length > MASTER_IMPORT_MAX_ROWS)
    throw new AppError('MASTER_IMPORT_TOO_MANY_ROWS', `单次导入不能超过 ${MASTER_IMPORT_MAX_ROWS} 行`, 422);
  const headerWidth = trimTrailing(headerRow.values).length;
  const overflowRow = dataRows.find((row) => row.values.slice(headerWidth).some((value) => value !== ''));
  if (overflowRow)
    throw new AppError(
      'MASTER_IMPORT_HEADER',
      `第 ${overflowRow.rowNo} 行存在超出表头范围的列；请按导入模板填写，不要增删列`,
      422,
    );
  return dataRows.map((row) => {
    const cells: Record<string, string> = {};
    for (const [header, index] of columns) cells[header] = row.values[index] ?? '';
    const customFields: ParsedImportRow['customFields'] = {};
    for (const { definition, index } of customColumns) {
      const value = customFieldCellValue(definition.dataType, row.values[index] ?? '');
      if (value !== undefined) customFields[definition.fieldKey] = value;
    }
    return { rowNo: row.rowNo, cells, customFields };
  });
}
