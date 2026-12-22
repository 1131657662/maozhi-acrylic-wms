import {
  isInternalProductCode,
  STOCK_CELLS_MAX,
  stockCellSelectionKey,
  stockSearchFieldValid,
  type StockCellKey,
} from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { AppError } from '../../shared/errors.ts';
import { fieldAllowed, type FieldPermissions } from './owner-field-access.ts';

/**
 * P19 库存查询/分仓/客户图/截止/型号候选/清单共用的搜索与属性口径：
 * - 归一化：Unicode NFKC + 大小写不敏感 + 首尾去空白；
 * - 分组：逗号/分号/顿号/换行/竖线分隔任选一组；组内空格片段同时满足（AND）；
 * - 精确模式：整字段相等；
 * - 只匹配业务展示字段（品名/型号/真实业务商品编码/业务编码/品类/包装/包装颜色/打包带颜色/单位/动态属性/货主/仓库），
 *   不匹配内部 UUID 形态的商品 code、货主编码或内部键；字段命中受有效货主字段权限（searchable）约束。
 *   「商品编码」productCode 是固定业务字段（如 003/ACR-032），不受货主自定义字段权限关闭。
 */

export function stockCellKey(cell: StockCellKey): string {
  return JSON.stringify([cell.ownerCode, cell.warehouseCode, cell.productCode]);
}

function cellInvalid(errorCode: string): AppError {
  return new AppError(
    errorCode,
    '精确组合格式不正确，请使用 [货主, 仓库, 商品] 三项组合重新选择',
    422,
  );
}

function addCell(raw: unknown, cells: StockCellKey[], errorCode: string): void {
  let values: unknown[];
  let extra: Record<string, unknown> | undefined;
  if (Array.isArray(raw)) values = raw;
  else if (raw && typeof raw === 'object') {
    const object = raw as Record<string, unknown>;
    // P20-24（N07）：对象 cells 严格校验额外未知键，不静默忽略（invalid → 422）。
    const allowed = new Set([
      'ownerCode',
      'warehouseCode',
      'productCode',
      'inventoryLayer',
      'batchNo',
      'grade',
      'pieceWeightGrams',
    ]);
    if (Object.keys(object).some((key) => !allowed.has(key))) throw cellInvalid(errorCode);
    values = [object.ownerCode, object.warehouseCode, object.productCode];
    extra = object;
  } else throw cellInvalid(errorCode);
  if (values.length !== 3 || values.some((value) => typeof value !== 'string' || !value.trim()))
    throw cellInvalid(errorCode);
  const [ownerCode, warehouseCode, productCode] = values as [string, string, string];
  if (
    ownerCode.trim().length > 80 ||
    warehouseCode.trim().length > 80 ||
    productCode.trim().length > 80
  )
    throw cellInvalid(errorCode);
  const cell: StockCellKey = {
    ownerCode: ownerCode.trim(),
    warehouseCode: warehouseCode.trim(),
    productCode: productCode.trim(),
  };
  if (extra) {
    // P20（S01/S09/N03）：可选精确层/桶维度；类型或取值非法按未知码 422，不静默忽略。
    if (extra.inventoryLayer !== undefined) {
      if (extra.inventoryLayer !== 'all' && extra.inventoryLayer !== 'aggregate' && extra.inventoryLayer !== 'bucket')
        throw cellInvalid(errorCode);
      cell.inventoryLayer = extra.inventoryLayer;
    }
    if (extra.batchNo !== undefined) {
      if (extra.batchNo !== null && typeof extra.batchNo !== 'string') throw cellInvalid(errorCode);
      const value = typeof extra.batchNo === 'string' ? extra.batchNo.trim() : null;
      if (value !== null && value.length > 64) throw cellInvalid(errorCode);
      cell.batchNo = value === '' ? null : value;
    }
    if (extra.grade !== undefined) {
      if (extra.grade !== null && typeof extra.grade !== 'string') throw cellInvalid(errorCode);
      const value = typeof extra.grade === 'string' ? extra.grade.trim() : null;
      if (value !== null && value.length > 32) throw cellInvalid(errorCode);
      cell.grade = value === '' ? null : value;
    }
    if (extra.pieceWeightGrams !== undefined) {
      if (
        typeof extra.pieceWeightGrams !== 'number' ||
        !Number.isInteger(extra.pieceWeightGrams) ||
        extra.pieceWeightGrams < 100 ||
        extra.pieceWeightGrams > 9_999_999_999
      )
        throw cellInvalid(errorCode);
      cell.pieceWeightGrams = extra.pieceWeightGrams;
    }
    // P20-24（N07）：跨字段矛盾——聚合层/全部层与实桶维度（批号/等级/件重）互斥。
    const hasBucketDims =
      (cell.batchNo != null) || (cell.grade != null) || cell.pieceWeightGrams !== undefined;
    if ((cell.inventoryLayer === 'aggregate' || cell.inventoryLayer === 'all') && hasBucketDims)
      throw cellInvalid(errorCode);
  }
  cells.push(cell);
}

/**
 * 解析精确组合 cells：接受重复 query 参数（每项为 JSON 三元组）、单个 JSON 字符串（三元组/二维数组）、
 * 字符串数组/二维数组与 {ownerCode,warehouseCode,productCode} 对象。去重保序；超 200 项明确 422。
 */
export function parseStockCells(input: unknown, errorCode: string): StockCellKey[] {
  if (input === undefined || input === null) return [];
  const cells: StockCellKey[] = [];
  const visit = (value: unknown, nested: boolean): void => {
    if (typeof value === 'string') {
      const text = value.trim();
      if (!text) return;
      const segments = text.includes('\n') && !text.startsWith('[') ? text.split(/\n+/) : [text];
      for (const segment of segments) {
        const trimmed = segment.trim();
        if (!trimmed) continue;
        let parsed: unknown;
        try {
          parsed = JSON.parse(trimmed);
        } catch {
          throw cellInvalid(errorCode);
        }
        visit(parsed, true);
      }
      return;
    }
    if (Array.isArray(value)) {
      // 仅嵌套的 JSON 三元组按单个组合处理；顶层数组来自重复 query 参数/字符串数组，
      // 每项独立解析，避免 3 个重复参数被误当成一个三元组。
      if (nested && value.length === 3 && value.every((entry) => typeof entry === 'string')) {
        addCell(value, cells, errorCode);
        return;
      }
      for (const entry of value) visit(entry, true);
      return;
    }
    addCell(value, cells, errorCode);
  };
  if (Array.isArray(input)) {
    for (const entry of input) visit(entry, true);
  } else visit(input, false);
  const seen = new Set<string>();
  const unique = cells.filter((cell) => {
    const key = stockCellSelectionKey(cell);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  if (unique.length > STOCK_CELLS_MAX)
    throw new AppError(errorCode, `精确组合一次最多 ${STOCK_CELLS_MAX} 项，请分批核对`, 422);
  return unique;
}

export function normalizeStockSearchText(value: string): string {
  return value.normalize('NFKC').toLocaleLowerCase().trim();
}

/**
 * 分组：[组][片段]；组间 OR，组内片段 AND。
 * 精确模式（exact=true）下每个分隔组不再按空格拆分：整组与归一化字段值整体相等（含空格字段可精确匹配）。
 */
export function stockSearchGroups(text: string | undefined, exact = false): string[][] {
  if (!text) return [];
  const normalized = normalizeStockSearchText(text);
  if (!normalized) return [];
  return normalized
    .split(/[,;、\n\r|]+/)
    .map((group) => (exact ? [group.trim()].filter(Boolean) : group.split(/[\s\u3000]+/).filter(Boolean)))
    .filter((group) => group.length > 0 && group.some(Boolean));
}

export interface StockProductAttributes {
  categoryCode: string | null;
  categoryName: string | null;
  packageType: string | null;
  packageColor: string | null;
  strapColor: string | null;
  unit: string | null;
  /** 动态属性展示值（键为字段键，不含 cf: 前缀）。 */
  customFields: Record<string, string>;
}

function textOf(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string') return value.trim() || null;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (Array.isArray(value)) {
    const joined = value
      .map((entry) => (typeof entry === 'string' || typeof entry === 'number' || typeof entry === 'boolean' ? String(entry) : ''))
      .filter(Boolean)
      .join('、');
    return joined || null;
  }
  return null;
}

function parseCustomFields(raw: unknown): Record<string, string> {
  let value = raw;
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value);
    } catch {
      return {};
    }
  } else if (Buffer.isBuffer(value)) {
    try {
      value = JSON.parse(value.toString('utf8'));
    } catch {
      return {};
    }
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const result: Record<string, string> = {};
  for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
    const text = textOf(entry);
    if (text !== null) result[key] = text;
  }
  return result;
}

/** 批量读取商品属性（品类/包装/颜色/单位/动态属性）；不改变库存键，只读。 */
export async function loadStockProductAttributes(
  db: Database,
  productCodes: string[],
): Promise<Map<string, StockProductAttributes>> {
  const result = new Map<string, StockProductAttributes>();
  const unique = [...new Set(productCodes.filter(Boolean))];
  for (let index = 0; index < unique.length; index += 500) {
    const chunk = unique.slice(index, index + 500);
    const rows = await db.all(
      `SELECT p.code AS productCode,p.category_code AS categoryCode,c.name AS categoryName,
        p.package_type AS packageType,p.package_color AS packageColor,p.strap_color AS strapColor,
        p.unit AS unit,p.custom_fields AS customFields
      FROM master_products p
      LEFT JOIN master_product_categories c ON c.code=p.category_code
      WHERE p.code IN (${chunk.map(() => '?').join(',')})`,
      chunk,
    );
    for (const row of rows) {
      result.set(String(row.productCode), {
        categoryCode: row.categoryCode == null ? null : String(row.categoryCode),
        categoryName: row.categoryName == null ? null : String(row.categoryName),
        packageType: row.packageType == null ? null : String(row.packageType),
        packageColor: row.packageColor == null ? null : String(row.packageColor),
        strapColor: row.strapColor == null ? null : String(row.strapColor),
        unit: row.unit == null ? null : String(row.unit),
        customFields: parseCustomFields(row.customFields),
      });
    }
  }
  return result;
}

export interface StockSearchRecord {
  ownerName: string;
  warehouseName: string;
  /** 真实业务商品编码（master_products.code）；内部 UUID 命中时按内部键处理，不参与匹配。 */
  productCode: string;
  productName: string;
  productModel: string | null;
  externalCode: string | null;
  packagingTrait?: string | null;
  attributes?: StockProductAttributes | undefined;
}

/** 字段键 → 参与匹配的业务值（已归一化前的原文）。 */
export function searchFieldValues(record: StockSearchRecord, fieldKey: string): string[] {
  const attributes = record.attributes;
  switch (fieldKey) {
    case 'name':
      return [record.productName];
    case 'model':
      return [record.productModel ?? ''];
    case 'productCode':
      return isInternalProductCode(record.productCode) || !record.productCode?.trim()
        ? []
        : [record.productCode];
    case 'externalCode':
      return [record.externalCode ?? ''];
    case 'categoryCode':
      return [attributes?.categoryName ?? ''];
    case 'packageType':
      return [attributes?.packageType ?? ''];
    case 'packageColor':
      return [attributes?.packageColor ?? ''];
    case 'strapColor':
      return [attributes?.strapColor ?? ''];
    case 'unit':
      return [attributes?.unit ?? ''];
    case 'ownerName':
      return [record.ownerName];
    case 'warehouseName':
      return [record.warehouseName];
    case 'packagingTrait':
      return [record.packagingTrait ?? ''];
    default:
      if (fieldKey.startsWith('cf:'))
        return [attributes?.customFields[fieldKey.slice(3)] ?? ''];
      return [];
  }
}

/**
 * 综合搜索匹配：`fields` 是本次允许参与匹配的字段键集合（调用方已按字段权限与字段选择器裁剪）。
 */
export function matchesStockSearch(
  record: StockSearchRecord,
  text: string | undefined,
  fields: string[],
  exact = false,
): boolean {
  const groups = stockSearchGroups(text, exact);
  if (!groups.length) return true;
  const normalizedFields = fields.map((field) =>
    searchFieldValues(record, field)
      .map((value) => normalizeStockSearchText(value))
      .filter(Boolean),
  );
  return groups.some((group) =>
    group.every((fragment) =>
      normalizedFields.some((values) =>
        values.some((value) => (exact ? value === fragment : value.includes(fragment))),
      ),
    ),
  );
}

/** 默认「综合搜索」参与字段（受有效货主字段 searchable 约束；含固定业务字段 productCode，不含内部 UUID/货主编码）。 */
export function searchableFieldKeys(permissions: FieldPermissions): string[] {
  const keys = ['name', 'model', 'productCode', 'ownerName', 'warehouseName'];
  const searchable = (key: string) =>
    fieldAllowed(permissions, 'visible', key) && fieldAllowed(permissions, 'searchable', key);
  for (const key of ['externalCode', 'categoryCode', 'packageType', 'packageColor', 'strapColor', 'unit'])
    if (searchable(key)) keys.push(key);
  if (searchable('packageType')) keys.push('packagingTrait');
  for (const key of Object.keys(permissions.searchable))
    if (key.startsWith('cf:') && searchable(key)) keys.push(key);
  return keys;
}

/** 指定搜索字段是否合法且对有效权限可搜索。 */
export function searchFieldAllowed(permissions: FieldPermissions, fieldKey: string): boolean {
  if (!stockSearchFieldValid(fieldKey)) return false;
  if (fieldKey === 'all') return true;
  if (['name', 'model', 'productCode', 'ownerName', 'warehouseName'].includes(fieldKey)) return true;
  const searchable = (key: string) =>
    fieldAllowed(permissions, 'visible', key) && fieldAllowed(permissions, 'searchable', key);
  if (fieldKey === 'packagingTrait') return searchable('packageType');
  return searchable(fieldKey);
}

/** 显式结构化筛选字段 → 需要可搜索的货主字段键（P19 字段权限统一）。 */
export const STOCK_STRUCTURED_FILTER_FIELDS = {
  externalCode: 'externalCode',
  categoryCodes: 'categoryCode',
  packageColors: 'packageColor',
  units: 'unit',
  packagingTraits: 'packageType',
} as const;

/** 搜索字段的显示中文名（错误提示用，不暴露字段键）。 */
export function searchFieldLabel(fieldKey: string): string {
  const labels: Record<string, string> = {
    productCode: '商品编码',
    externalCode: '业务商品编码',
    categoryCode: '品类',
    packageType: '包装',
    packageColor: '包装颜色',
    strapColor: '打包带颜色',
    unit: '单位',
  };
  if (fieldKey.startsWith('cf:')) return '商品属性';
  return labels[fieldKey] ?? '该搜索项';
}
