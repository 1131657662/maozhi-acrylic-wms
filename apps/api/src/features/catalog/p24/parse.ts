import ExcelJS from 'exceljs';
import { parse as parseCsv } from 'csv-parse/sync';
import { AppError } from '../../../shared/errors.ts';
import {
  P24_IMPORT_ERROR_LIMIT,
  P24_MAX_CELLS,
  P24_MAX_FILE_BYTES,
  P24_MAX_ROWS,
  P24_MAX_SHEETS,
  P24_MAX_UNZIP_BYTES,
  P24_PARSE_TIME_LIMIT_MS,
  errorMessageList,
} from './constants.ts';
import {
  normalizeSourceFields,
  sourceFieldColumns,
  sourceGroupKeyHash,
  sourceSpecOf,
  type RuleConfig,
} from './source.ts';
import { numberToDecimalString, parseWeightToGrams, validateRawWeightValue, type CatalogWeightUnit } from './weight.ts';

export interface ParsedCatalogRow {
  rowNo: number;
  barcode: string;
  rawWeightValue: string;
  weightUnit: CatalogWeightUnit | null;
  /** 单位未确认的草稿保留原始重量字符串，不换算：weightGrams 为 null。 */
  weightGrams: number | null;
  sourceFields: Record<string, string | null>;
  sourceSpec: string | null;
  sourceGroupKey: string;
}

interface ImportErrorRow {
  line: number | null;
  column: number | null;
  field: string | null;
  raw: string | null;
  reason: string;
}

interface RawCell {
  text: string | null;
  formula: boolean;
  numeric: boolean;
  invalid?: string;
}

function emptyCell(): RawCell {
  return { text: null, formula: false, numeric: false };
}

function assertLimits(bytes: Buffer): void {
  if (!bytes.length) throw new AppError('CATALOG_IMPORT_INVALID', '请选择完整的目录文件', 422);
  if (bytes.length > P24_MAX_FILE_BYTES)
    throw new AppError('CATALOG_FILE_TOO_LARGE', `文件不能超过 ${P24_MAX_FILE_BYTES / 1024 / 1024} MiB`, 422);
}

function extensionOf(fileName: string): string {
  const match = /\.([a-zA-Z0-9]+)$/.exec(fileName);
  return match ? match[1]!.toLowerCase() : '';
}

function assertFormatFile(fileName: string, format: RuleConfig['format']): void {
  const ext = extensionOf(fileName);
  if (['xls', 'xlsm', 'xlsb'].includes(ext))
    throw new AppError('CATALOG_FILE_UNSUPPORTED', '不支持旧式/宏工作簿（.xls/.xlsm/.xlsb），请另存为 .xlsx 后重试', 422);
  const allowed = format === 'xlsx_v1' ? ['xlsx'] : format === 'csv_v1' ? ['csv'] : ['txt'];
  if (!allowed.includes(ext))
    throw new AppError(
      'CATALOG_FILE_UNSUPPORTED',
      `所选规则要求的文件格式与文件名不一致（应为 ${allowed.map((item) => `.${item}`).join('/')}）`,
      422,
    );
}

/** 读取 ZIP 中央目录：限制解压后总大小/条目数（防 ZIP 膨胀），不执行任何宏/公式。 */
function assertZipExpansion(bytes: Buffer): void {
  if (bytes.length < 4 || bytes.readUInt32LE(0) !== 0x04034b50) return;
  let eocd = -1;
  for (let index = bytes.length - 22; index >= Math.max(0, bytes.length - 65557); index -= 1) {
    if (bytes.readUInt32LE(index) === 0x06054b50) {
      eocd = index;
      break;
    }
  }
  if (eocd < 0) throw new AppError('CATALOG_UNZIP_LIMIT', '无法识别工作簿压缩结构，请另存为 .xlsx 后重试', 422);
  const totalEntries = bytes.readUInt16LE(eocd + 10);
  const directoryOffset = bytes.readUInt32LE(eocd + 16);
  if (totalEntries > 5000) throw new AppError('CATALOG_UNZIP_LIMIT', '工作簿包含的条目过多，已拒绝解析', 422);
  let offset = directoryOffset;
  let total = 0;
  for (let index = 0; index < totalEntries; index += 1) {
    if (offset + 46 > bytes.length || bytes.readUInt32LE(offset) !== 0x02014b50)
      throw new AppError('CATALOG_UNZIP_LIMIT', '工作簿压缩结构异常，已拒绝解析', 422);
    const uncompressed = bytes.readUInt32LE(offset + 24);
    total += uncompressed;
    if (total > P24_MAX_UNZIP_BYTES)
      throw new AppError('CATALOG_UNZIP_LIMIT', '工作簿解压后内容超过安全上限，已拒绝解析', 422);
    const nameLength = bytes.readUInt16LE(offset + 28);
    const extraLength = bytes.readUInt16LE(offset + 30);
    const commentLength = bytes.readUInt16LE(offset + 32);
    offset += 46 + nameLength + extraLength + commentLength;
  }
}

function excelCell(cell: ExcelJS.Cell): RawCell {
  const value: unknown = cell.value;
  if (value === null || value === undefined) return emptyCell();
  if (typeof value === 'string') return { text: value, formula: false, numeric: false };
  if (typeof value === 'number') return { text: numberToDecimalString(value), formula: false, numeric: true };
  if (typeof value === 'boolean') return { text: String(value), formula: false, numeric: false };
  if (value instanceof Date) return { text: value.toISOString(), formula: false, numeric: false };
  if (typeof value === 'object') {
    const record = value as Record<string, unknown>;
    if ('formula' in record || 'sharedFormula' in record)
      return { text: null, formula: true, numeric: false, invalid: '公式单元格不执行、缓存值不作为可信条码/重量，请转为确定文本或数值后导入' };
    if ('richText' in record && Array.isArray(record.richText))
      return { text: (record.richText as Array<{ text?: string }>).map((item) => item.text ?? '').join(''), formula: false, numeric: false };
    if ('hyperlink' in record) {
      const text = record.text ?? record.hyperlink;
      return { text: text === null || text === undefined ? null : String(text), formula: false, numeric: false };
    }
    if ('error' in record) return { text: null, formula: false, numeric: false, invalid: `单元格错误值：${String(record.error)}` };
    if ('text' in record) return { text: record.text === null ? null : String(record.text), formula: false, numeric: false };
  }
  return { text: String(value), formula: false, numeric: false };
}

interface RawSheetRow {
  rowNo: number;
  getCell: (column: number) => RawCell | null;
}

async function readXlsxRows(bytes: Buffer, rule: RuleConfig): Promise<RawSheetRow[]> {
  assertZipExpansion(bytes);
  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.load(bytes as unknown as ArrayBuffer);
  } catch {
    throw new AppError('CATALOG_IMPORT_INVALID', '无法解析 Excel 文件，请另存为 .xlsx 后重试', 422);
  }
  if (workbook.worksheets.length > P24_MAX_SHEETS)
    throw new AppError('CATALOG_ROW_LIMIT', `工作表数量不能超过 ${P24_MAX_SHEETS} 个`, 422);
  const sheet = rule.fileOptions.sheetName
    ? workbook.worksheets.find((item) => item.name === rule.fileOptions.sheetName)
    : workbook.worksheets[0];
  if (!sheet)
    throw new AppError(
      'CATALOG_IMPORT_INVALID',
      `未找到工作表「${rule.fileOptions.sheetName ?? ''}」；可用工作表：${workbook.worksheets.map((item) => item.name).join('、') || '无'}`,
      422,
    );
  const rows: RawSheetRow[] = [];
  let cells = 0;
  sheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
    cells += row.cellCount;
    if (cells > P24_MAX_CELLS) throw new AppError('CATALOG_ROW_LIMIT', `单元格数量不能超过 ${P24_MAX_CELLS} 个`, 422);
    const cache = new Map<number, RawCell>();
    rows.push({
      rowNo: rowNumber,
      getCell: (column: number) => {
        if (cache.has(column)) return cache.get(column)!;
        const cell = row.getCell(column);
        const raw = excelCell(cell);
        cache.set(column, raw);
        return raw;
      },
    });
  });
  return rows;
}

function decodeText(bytes: Buffer, encoding: string | null): string {
  if (encoding !== 'utf-8' && encoding !== 'gb18030')
    throw new AppError('CATALOG_IMPORT_INVALID', '请在规则中确认文件编码（UTF-8 或 GB18030）', 422);
  try {
    return new TextDecoder(encoding, { fatal: true }).decode(bytes).replace(/^\uFEFF/, '');
  } catch {
    throw new AppError('CATALOG_IMPORT_INVALID', '文件编码无法完整解码，请核对规则中的编码', 422);
  }
}

function readDelimitedRows(bytes: Buffer, rule: RuleConfig): RawSheetRow[] {
  const text = decodeText(bytes, rule.fileOptions.encoding);
  const delimiter = rule.fileOptions.delimiter;
  if (!delimiter) throw new AppError('CATALOG_IMPORT_INVALID', '请在规则中确认分隔符', 422);
  let records: Array<{ record: string[]; info: { lines: number; empty_lines: number } }>;
  try {
    records = parseCsv(text, {
      bom: true,
      delimiter,
      quote: '"',
      escape: '"',
      skip_empty_lines: true,
      relax_column_count: true,
      trim: false,
      info: true,
    }) as unknown as Array<{ record: string[]; info: { lines: number; empty_lines: number } }>;
  } catch {
    throw new AppError('CATALOG_IMPORT_INVALID', '文件结构错误：引号未闭合或分隔符/换行不正确', 422);
  }
  let previousEnd = 0;
  let previousEmpty = 0;
  return records.map(({ record, info }) => {
    const span = Math.max(1, info.lines - previousEnd - (info.empty_lines - previousEmpty));
    const rowNo = info.lines - span + 1;
    previousEnd = info.lines;
    previousEmpty = info.empty_lines;
    return {
      rowNo,
      getCell: (column: number): RawCell => {
        const value = record[column - 1];
        return value === undefined
          ? emptyCell()
          : { text: value, formula: false, numeric: false };
      },
    };
  });
}

/** 旧 `whitespace_txt_v1` 只读/纯解析：整段描述（前 N-2 段）+ 条码（倒数第二段）+ 重量（最后一段）。 */
function readWhitespaceRows(bytes: Buffer, rule: RuleConfig): RawSheetRow[] {
  const text = decodeText(bytes, rule.fileOptions.encoding);
  const lines = text.split(/\r?\n/);
  const rows: RawSheetRow[] = [];
  const barcodeColumn = rule.columns.barcode;
  const weightColumn = rule.columns.weight;
  const descriptionColumn = rule.columns.description;
  for (const [index, line] of lines.entries()) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const tokens = trimmed.split(/\s+/);
    const barcode = tokens.length >= 3 ? tokens[tokens.length - 2]! : null;
    const weight = tokens.length >= 3 ? tokens[tokens.length - 1]! : null;
    const description = tokens.length >= 3 ? tokens.slice(0, -2).join(' ') : null;
    rows.push({
      rowNo: index + 1,
      getCell: (column: number): RawCell => {
        if (column === barcodeColumn) return barcode === null ? emptyCell() : { text: barcode, formula: false, numeric: false };
        if (column === weightColumn) return weight === null ? emptyCell() : { text: weight, formula: false, numeric: false };
        if (descriptionColumn !== null && column === descriptionColumn)
          return description === null ? emptyCell() : { text: description, formula: false, numeric: false };
        return emptyCell();
      },
    });
  }
  return rows;
}

function errorMessage(errors: ImportErrorRow[], truncated: boolean): string {
  const message = errorMessageList(errors);
  return truncated ? `${message}（错误过多，仅显示前 ${P24_IMPORT_ERROR_LIMIT} 条）` : message;
}

/**
 * 纯解析入口（不访问数据库）：按规则解析 XLSX/CSV/明确分隔符 TXT，返回结构化来源行。
 * 校验：格式/大小/解压膨胀/行数/单元格数/处理时间、条码不透明文本、公式拒绝、十进制重量 100 克精度。
 */
export async function parseP24CatalogFile(input: {
  fileName: string;
  bytes: Buffer;
  rule: RuleConfig;
}): Promise<ParsedCatalogRow[]> {
  const { fileName, bytes, rule } = input;
  assertLimits(bytes);
  assertFormatFile(fileName, rule.format);
  const unit = rule.weightUnit;
  const sourceColumns = sourceFieldColumns(rule.columns);
  const started = Date.now();
  let sheetRows: RawSheetRow[];
  if (rule.format === 'xlsx_v1') sheetRows = await readXlsxRows(bytes, rule);
  else if (rule.format === 'whitespace_txt_v1') sheetRows = readWhitespaceRows(bytes, rule);
  else sheetRows = readDelimitedRows(bytes, rule);
  const startRow = rule.fileOptions.hasHeader ? (rule.fileOptions.headerRow ?? 1) : 0;
  const dataRows = sheetRows.filter((row) => row.rowNo > startRow);
  if (dataRows.length > P24_MAX_ROWS) throw new AppError('CATALOG_ROW_LIMIT', `数据行数不能超过 ${P24_MAX_ROWS} 行`, 422);

  const errors: ImportErrorRow[] = [];
  let truncated = false;
  const rows: ParsedCatalogRow[] = [];
  const seen = new Set<string>();
  const addError = (line: number, column: number | null, field: string | null, raw: string | null, reason: string) => {
    if (errors.length >= P24_IMPORT_ERROR_LIMIT) {
      truncated = true;
      return;
    }
    errors.push({ line, column, field, raw: raw === null ? null : raw.slice(0, 400), reason });
  };
  for (const [index, row] of dataRows.entries()) {
    if (Date.now() - started > P24_PARSE_TIME_LIMIT_MS)
      throw new AppError('CATALOG_IMPORT_INVALID', '文件处理超过时间上限，请拆分文件后重试', 422);
    const barcodeCell = row.getCell(rule.columns.barcode) ?? emptyCell();
    const weightCell = row.getCell(rule.columns.weight) ?? emptyCell();
    if (barcodeCell.invalid || weightCell.invalid) {
      if (barcodeCell.invalid) addError(row.rowNo, rule.columns.barcode, '条码', null, barcodeCell.invalid);
      if (weightCell.invalid) addError(row.rowNo, rule.columns.weight, '重量', null, weightCell.invalid);
      continue;
    }
    const barcodeRaw = barcodeCell.text;
    const weightRaw = weightCell.text;
    if (barcodeRaw === null || barcodeRaw === '') {
      // 整行空白（常见于尾部空行）跳过；有重量但缺条码才是错误。
      if (weightRaw === null || weightRaw === '') continue;
      addError(row.rowNo, rule.columns.barcode, '条码', barcodeRaw, '缺少条码');
      continue;
    }
    let rowValid = true;
    if (barcodeRaw.length < 1 || barcodeRaw.length > 80 || /[\s\u0000-\u001F\u007F]/u.test(barcodeRaw)) {
      addError(row.rowNo, rule.columns.barcode, '条码', barcodeRaw, '条码必须为 1–80 位可见非空白字符（区分大小写、保留前导零、不归一）');
      rowValid = false;
    }
    if (barcodeCell.numeric && !/^\d+$/.test(barcodeRaw))
      addError(row.rowNo, rule.columns.barcode, '条码', barcodeRaw, '条码数值单元格可能已丢失精度，请按文本提供');
    if (seen.has(barcodeRaw)) {
      addError(row.rowNo, rule.columns.barcode, '条码', barcodeRaw, '条码重复，整版未导入');
      rowValid = false;
    }
    if (weightRaw === null || weightRaw === '') {
      addError(row.rowNo, rule.columns.weight, '重量', weightRaw, '缺少重量');
      rowValid = false;
    }
    let grams: number | null = null;
    if (weightRaw !== null && weightRaw !== '') {
      if (unit === null) {
        // 单位未确认：只校验原始重量语法/正值，不换算、不判 100g 精度，保留草稿。
        const checked = validateRawWeightValue(weightRaw);
        if (!checked.ok) {
          addError(row.rowNo, rule.columns.weight, '重量', weightRaw, checked.reason);
          rowValid = false;
        }
      } else {
        const parsed = parseWeightToGrams(weightRaw, unit);
        if (!parsed.ok) {
          addError(row.rowNo, rule.columns.weight, '重量', weightRaw, parsed.reason);
          rowValid = false;
        } else grams = parsed.grams;
      }
    }
    if (!rowValid || (unit !== null && grams === null)) continue;
    const sourceFields: Record<string, string | null> = {};
    for (const field of sourceColumns) {
      const cell = row.getCell(field.column) ?? emptyCell();
      if (cell.invalid) {
        addError(row.rowNo, field.column, field.label, null, cell.invalid);
        rowValid = false;
        continue;
      }
      sourceFields[field.fieldKey] = cell.text;
    }
    if (!rowValid) continue;
    seen.add(barcodeRaw);
    rows.push({
      rowNo: row.rowNo,
      barcode: barcodeRaw,
      rawWeightValue: weightRaw!.trim(),
      weightUnit: unit,
      weightGrams: grams,
      sourceFields,
      sourceSpec: sourceSpecOf(sourceFields),
      sourceGroupKey: sourceGroupKeyHash(rule.sourceKey, rule.normalization, sourceFields),
    });
    void index;
  }
  if (errors.length) {
    const message = errorMessage(errors, truncated);
    throw new AppError('CATALOG_IMPORT_INVALID', message, 422, { message, errors, truncated });
  }
  if (!rows.length) throw new AppError('CATALOG_IMPORT_INVALID', '文件没有可导入的数据行', 422);
  return rows;
}

/** 纯解析预览（不写库）：返回来源组与规范化字段，供真实样本只读核验/测试使用；重量单位可为空仅保留原值。 */
export async function previewP24CatalogFile(input: {
  fileName: string;
  bytes: Buffer;
  rule: RuleConfig;
}): Promise<{
  rows: ParsedCatalogRow[];
  groupCount: number;
  uniqueBarcodes: number;
  normalizedFields: Array<Record<string, string | null>>;
}> {
  const rows = await parseP24CatalogFile(input);
  const groups = new Set(rows.map((row) => row.sourceGroupKey));
  return {
    rows,
    groupCount: groups.size,
    uniqueBarcodes: new Set(rows.map((row) => row.barcode)).size,
    normalizedFields: rows.map((row) => normalizeSourceFields(row.sourceFields, input.rule.normalization)),
  };
}
