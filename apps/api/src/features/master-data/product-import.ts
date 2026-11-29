import ExcelJS from 'exceljs';
import { parse as parseCsv } from 'csv-parse/sync';
import type { ProductImportResult } from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { AppError } from '../../shared/errors.ts';
import type { Actor } from '../../shared/audit.ts';
import { createMasterItem } from './service.ts';

/** 导入模板表头（中文）；「型号」可替代「规格」，「货主名称」可替代「货主」。 */
export const PRODUCT_IMPORT_HEADERS = [
  '货主',
  '品名',
  '规格',
  '外部编码',
  '商品分类',
  '包装类型',
  '包装颜色',
  '扎带颜色',
  '单位',
  '备注',
] as const;
export const PRODUCT_IMPORT_MAX_ROWS = 2000;
export const PRODUCT_IMPORT_MAX_BYTES = 2 * 1024 * 1024;
// 表头与界面文案一致（T2-3）：界面用「商品分类」「扎带颜色」，旧模板写「分类」「扣带颜色」仍可识别。
const ALIASES: Record<string, string> = {
  货主名称: '货主',
  型号: '规格',
  名称: '品名',
  商品名称: '品名',
  分类: '商品分类',
  扣带颜色: '扎带颜色',
};
const KNOWN_HEADERS = new Set<string>(PRODUCT_IMPORT_HEADERS);

interface ImportRow {
  row: number;
  cells: Record<string, string>;
}

function cellText(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (typeof value === 'object') {
    const rich = value as { text?: string; result?: unknown; richText?: { text: string }[] };
    if (typeof rich.text === 'string') return rich.text.trim();
    if (rich.richText) return rich.richText.map((part) => part.text).join('').trim();
    if (rich.result !== undefined) return cellText(rich.result);
  }
  return String(value).trim();
}

function normalize(header: string): string {
  const text = header.replace(/\s/g, '');
  return ALIASES[text] ?? text;
}

function toRows(matrix: string[][]): ImportRow[] {
  const [headerRow, ...body] = matrix;
  if (!headerRow || !headerRow.some(Boolean)) throw new AppError('PRODUCT_IMPORT_HEADER', '表格缺少表头', 422);
  const headers = headerRow.map(normalize);
  // 不静默丢列：未识别的表头直接拒绝，让用户按字段清单改正后重试。
  const unknown = headers.filter((header) => header && !KNOWN_HEADERS.has(header));
  if (unknown.length)
    throw new AppError(
      'PRODUCT_IMPORT_HEADER',
      `表头含未识别的列：${unknown.join('、')}；可用列：${PRODUCT_IMPORT_HEADERS.join('、')}`,
      422,
    );
  if (!headers.includes('品名') || !headers.includes('规格'))
    throw new AppError('PRODUCT_IMPORT_HEADER', '表头需包含「货主」「品名」「规格」等列', 422);
  return body
    .map((cells, index) => ({
      row: index + 2,
      cells: Object.fromEntries(headers.map((header, column) => [header, cellText(cells[column])])),
    }))
    .filter((entry) => Object.values(entry.cells).some(Boolean));
}

async function xlsxMatrix(bytes: Buffer): Promise<string[][]> {
  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.load(bytes as unknown as ArrayBuffer);
  } catch {
    throw new AppError('PRODUCT_IMPORT_FILE_INVALID', '无法解析 Excel 文件，请用字段清单模板另存为 .xlsx', 422);
  }
  const sheet = workbook.worksheets[0];
  if (!sheet) throw new AppError('PRODUCT_IMPORT_FILE_INVALID', 'Excel 文件没有工作表', 422);
  const matrix: string[][] = [];
  sheet.eachRow({ includeEmpty: false }, (row) => {
    const values: string[] = [];
    row.eachCell({ includeEmpty: true }, (cell) => values.push(cellText(cell.value)));
    matrix.push(values);
  });
  return matrix;
}

function csvMatrix(bytes: Buffer): string[][] {
  try {
    return parseCsv(bytes.toString('utf8').replace(/^\uFEFF/, ''), {
      bom: true,
      skip_empty_lines: true,
      relax_column_count: true,
      trim: true,
    }) as string[][];
  } catch {
    throw new AppError('PRODUCT_IMPORT_FILE_INVALID', '无法解析 CSV 文件，请保存为 UTF-8 后重试', 422);
  }
}

export async function readProductImportRows(fileName: string, bytes: Buffer): Promise<ImportRow[]> {
  const lower = fileName.toLowerCase();
  const rows = lower.endsWith('.xlsx')
    ? toRows(await xlsxMatrix(bytes))
    : lower.endsWith('.csv')
      ? toRows(csvMatrix(bytes))
      : (() => {
          throw new AppError('PRODUCT_IMPORT_FILE_INVALID', '仅支持 .xlsx 或 .csv 文件', 422);
        })();
  if (rows.length > PRODUCT_IMPORT_MAX_ROWS)
    throw new AppError('PRODUCT_IMPORT_TOO_MANY_ROWS', `单次导入不能超过 ${PRODUCT_IMPORT_MAX_ROWS} 行`, 422);
  return rows;
}

/**
 * 商品导入（P2-1）：逐行校验并逐行提交，错误行不阻塞其他行。
 * 行错误：货主不存在/已停用/名称不唯一、品名为空、规格为空、外部编码冲突、重复 SKU、字段不合法。
 */
export async function importProducts(
  db: Database,
  input: { fileName: string; bytes: Buffer; actor: Actor },
): Promise<ProductImportResult> {
  const rows = await readProductImportRows(input.fileName, input.bytes);
  const owners = await db.all('SELECT code,name,active FROM master_owners ORDER BY code');
  const ownersByName = new Map<string, { code: string; active: boolean }[]>();
  for (const owner of owners) {
    const name = String(owner.name).trim();
    ownersByName.set(name, [...(ownersByName.get(name) ?? []), { code: String(owner.code), active: Number(owner.active) === 1 }]);
  }
  const categories = await db.all('SELECT code,name FROM master_product_categories WHERE active=1');
  const categoriesByName = new Map(categories.map((row) => [String(row.name).trim(), String(row.code)]));
  const results: ProductImportResult['rows'] = [];
  for (const row of rows) {
    const { cells } = row;
    const fail = (message: string) =>
      results.push({ row: row.row, status: 'failed', message, name: cells['品名'] || undefined, model: cells['规格'] || undefined });
    const ownerName = cells['货主'] ?? '';
    const candidates = ownerName ? (ownersByName.get(ownerName) ?? []) : [];
    if (!ownerName) {
      fail('货主为空');
      continue;
    }
    if (!candidates.length) {
      fail('货主不存在');
      continue;
    }
    if (candidates.length > 1) {
      fail('货主名称不唯一，请先在货主页签确认');
      continue;
    }
    const owner = candidates[0]!;
    if (!owner.active) {
      fail('货主已停用');
      continue;
    }
    if (!cells['品名']) {
      fail('品名为空');
      continue;
    }
    if (!cells['规格']) {
      fail('规格为空');
      continue;
    }
    const categoryName = cells['商品分类'] ?? '';
    const categoryCode = categoryName ? categoriesByName.get(categoryName) : null;
    if (categoryName && !categoryCode) {
      fail('分类不存在或已停用');
      continue;
    }
    try {
      const created = await createMasterItem(
        db,
        'products',
        {
          ownerCode: owner.code,
          name: cells['品名']!,
          model: cells['规格']!,
          externalCode: cells['外部编码'] || null,
          categoryCode: categoryCode ?? null,
          packageType: cells['包装类型'] || null,
          packageColor: cells['包装颜色'] || null,
          strapColor: cells['扎带颜色'] || null,
          unit: cells['单位'] || null,
          memo: cells['备注'] || null,
        },
        input.actor,
      );
      results.push({
        row: row.row,
        status: 'created',
        code: created.code,
        name: created.name,
        model: created.model ?? undefined,
      });
    } catch (error) {
      if (error instanceof AppError) {
        fail(error.message);
        continue;
      }
      if (typeof error === 'object' && error !== null && 'issues' in error) {
        fail('字段格式不正确，请检查品名/规格/外部编码长度');
        continue;
      }
      throw error;
    }
  }
  const created = results.filter((row) => row.status === 'created').length;
  return { total: results.length, created, failed: results.length - created, rows: results };
}
