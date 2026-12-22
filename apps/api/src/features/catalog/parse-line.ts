import { gramsSchema } from '@wms/contracts';
import type { OwnerCatalogConfig } from '@wms/contracts';
import { AppError } from '../../shared/errors.ts';
import type { CatalogEntry } from './hash.ts';

export function invalidCatalogLine(line: number, message: string): never {
  throw new AppError('CATALOG_FILE_INVALID', `第 ${line} 行：${message}`, 422);
}

const defaultCatalogConfig: Pick<OwnerCatalogConfig, 'columns' | 'weightUnit'> = {
  columns: { spec: 1, barcode: 2, weight: 3, productCode: null },
  weightUnit: 'kg',
};

function weightGrams(text: string, unit: OwnerCatalogConfig['weightUnit'], lineNo: number): number {
  if (unit === 'g') {
    if (!/^\d+$/.test(text)) invalidCatalogLine(lineNo, '重量必须为正整数 g');
    const grams = Number(BigInt(text));
    if (!gramsSchema.safeParse(grams).success) invalidCatalogLine(lineNo, '重量为零、负数或超出支持范围');
    return grams;
  }
  if (unit === 't') {
    if (!/^\d+(?:\.\d+)?$/.test(text)) invalidCatalogLine(lineNo, '重量必须为正十进制 t');
    if (text.length > 64) invalidCatalogLine(lineNo, '重量填写内容不能超过 64 个字符');
    const [whole, fraction = ''] = text.split('.');
    // 100g 精度 = 0.0001 吨：超过 4 位小数的非零数字视为不可舍入。
    if (/[1-9]/.test(fraction.slice(4))) invalidCatalogLine(lineNo, '重量必须能精确到 0.1kg，禁止舍入');
    const grams = BigInt(whole!) * 1_000_000n + BigInt(fraction.slice(0, 4).padEnd(4, '0')) * 100n;
    if (!gramsSchema.safeParse(Number(grams)).success) invalidCatalogLine(lineNo, '重量为零、负数或超出支持范围');
    return Number(grams);
  }
  if (!/^\d+(?:\.\d+)?$/.test(text)) invalidCatalogLine(lineNo, '重量必须为正十进制 kg');
    if (text.length > 64) invalidCatalogLine(lineNo, '重量填写内容不能超过 64 个字符');
  const [whole, fraction = ''] = text.split('.');
  if (/[1-9]/.test(fraction.slice(1))) invalidCatalogLine(lineNo, '重量必须能精确到 0.1kg，禁止舍入');
  const grams = BigInt(whole!) * 1000n + BigInt(fraction.slice(0, 1) || '0') * 100n;
  if (!gramsSchema.safeParse(Number(grams)).success) invalidCatalogLine(lineNo, '重量为零、负数或超出支持范围');
  return Number(grams);
}

function assertBarcode(barcode: string, lineNo: number): void {
  if (barcode.length < 1 || barcode.length > 80 || /[\s\u0000-\u001F\u007F]/u.test(barcode))
    invalidCatalogLine(lineNo, '规格或条码不合法');
}
function assertSpec(spec: string, lineNo: number): void {
  if (!spec || spec.length > 255) invalidCatalogLine(lineNo, '规格或条码不合法');
}

const legacyLine = /^\s*(\S(?:.*?\S)?)\s+(\S+)\s+(\S+)\s*$/;

/** 兼容旧 TXT：规格可含空格，条码/重量是最后两段；默认列 1/2/3 且 kg 时保持原口径。 */
function legacyParse(line: string, lineNo: number, unit: OwnerCatalogConfig['weightUnit']): CatalogEntry {
  const match = legacyLine.exec(line);
  if (!match) invalidCatalogLine(lineNo, '缺少规格、条码或重量');
  const [, spec, barcode, raw] = match;
  assertBarcode(barcode!, lineNo);
  assertSpec(spec!, lineNo);
  return {
    barcode: barcode!,
    sourceSpec: spec!,
    rawWeightKg: raw!,
    weightGrams: weightGrams(raw!, unit, lineNo),
    legacyProductCode: null,
    productId: null,
    sourceProductCode: null,
  };
}

/**
 * 按货主目录配置解析单行：列位置可选（1–8，互不重复），重量单位 kg/g/t。
 * 默认列 1/2/3 且无商品编码列时保留旧格式（规格可含空格）；显式列映射按空白切分。
 */
export function parseCatalogLine(
  line: string,
  lineNo: number,
  config: Pick<OwnerCatalogConfig, 'columns' | 'weightUnit'> = defaultCatalogConfig,
): CatalogEntry {
  const { columns, weightUnit } = config;
  const legacyDefaults =
    columns.spec === 1 && columns.barcode === 2 && columns.weight === 3 && columns.productCode === null;
  if (legacyDefaults) return legacyParse(line, lineNo, weightUnit);
  const tokens = line.trim().split(/\s+/);
  const required = Math.max(columns.spec, columns.barcode, columns.weight, columns.productCode ?? 0);
  if (!line.trim() || tokens.length < required) invalidCatalogLine(lineNo, '缺少规格、条码或重量');
  let spec = tokens[columns.spec - 1];
  // 规格列在第一列时，把条码列之前的全部词并入规格，兼容含空格的旧规格。
  if (columns.spec === 1 && columns.barcode > 1) spec = tokens.slice(0, columns.barcode - 1).join(' ');
  const barcode = tokens[columns.barcode - 1];
  const raw = tokens[columns.weight - 1];
  const productCode = columns.productCode === null ? null : tokens[columns.productCode - 1];
  assertBarcode(barcode!, lineNo);
  assertSpec(spec!, lineNo);
  if (productCode !== null && productCode !== undefined && productCode.length > 80)
    invalidCatalogLine(lineNo, '商品编码不能超过 80 个字符');
  return {
    barcode: barcode!,
    sourceSpec: spec!,
    rawWeightKg: raw!,
    weightGrams: weightGrams(raw!, weightUnit, lineNo),
    legacyProductCode: null,
    productId: null,
    sourceProductCode: productCode ?? null,
  };
}
