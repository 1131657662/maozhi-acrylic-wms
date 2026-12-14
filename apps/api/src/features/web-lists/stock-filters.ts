import type { StockCellKey, WebStockQuery } from '@wms/contracts';
import { sqlDate } from '../../db/dates.ts';
import { AppError } from '../../shared/errors.ts';
import type { Predicate } from './query.ts';
import { contains } from './query.ts';

/**
 * P17（STOCK_GROUP_V2_SPEC §5.2）：库存查询组合筛选的 SQL 片段。
 *
 * 只读、只增不改：旧 `product`/`warehouse`/`owner`/`layer`/`warehouseCodes`/`productCode`
 * 与旧排序、分页、导出语义保持原样；新增条件与旧条件按 AND 组合。
 * 缺口/库龄/待发这类派生条件不在这里拼 SQL，由 `stock.ts` 在全筛选集上过滤（服务端分页前）。
 */
export interface StockFilterInput {
  product: string;
  warehouse: string;
  warehouseCodes?: string;
  productCode?: string;
  source?: string | undefined;
  productModels?: string[] | undefined;
  externalCode: string;
  keyword: string;
  /** P17（规则 06）：空格分隔的乱序片段；空格 AND，每段命中名称/型号/业务编码之一。 */
  fragments?: string | undefined;
  batchNo: string;
  grade: string;
  exact: boolean;
  productList?: string[] | undefined;
  listMode: 'match' | 'exclude';
  /** F-01：多选商品编码（精确，≤200）；库存行按编码 IN 过滤。 */
  productCodes?: string[] | undefined;
  /** P19：精确组合（仓库+货主+商品，≤200）；按组合精确过滤，不扩到模糊匹配。 */
  cells?: StockCellKey[] | undefined;
  /** P19：业务编码可搜索（有效货主字段权限）；关闭时 keyword/fragments 不再命中外部编码。 */
  externalCodeSearchable?: boolean | undefined;
  packagesMin?: number | undefined;
  packagesMax?: number | undefined;
  weightGramsMin?: number | undefined;
  weightGramsMax?: number | undefined;
  zeroStock?: boolean | undefined;
  negativeStock?: boolean | undefined;
  /** P17-T2b：仅看有库存（包数 > 0 或重量 > 0）。 */
  hasStock?: boolean | undefined;
  /** P17-T2b 商品属性筛选：均按底层字段精确匹配，空值不拼条件。 */
  categoryCodes?: string[] | undefined;
  packagingTraits?: string[] | undefined;
  packageColors?: string[] | undefined;
  units?: string[] | undefined;
  /** P17-T2b 货主能力档案可搜索的商品自定义字段（服务层已校验，值为精确匹配文本）。 */
  attributes?: StockAttributeFilter[] | undefined;
  /** 最近变动区间（上海业务日，含首尾）；只匹配有库存流水的格。 */
  lastMovementFrom?: string | undefined;
  lastMovementTo?: string | undefined;
}

export interface StockAttributeFilter {
  /** 自定义字段键（`custom_field_index.field_key`，不含 `cf:` 前缀）。 */
  fieldKey: string;
  values: string[];
}

export const STOCK_FRAGMENTS_MAX = 8;
export const STOCK_FRAGMENT_MAX_LENGTH = 40;

/**
 * 把 `fragments` 拆成片段列表：空格（含全角空格/换行）分隔，空片段忽略；
 * 片段顺序无关（AND 语义），不做去重以外的改写，`*?~`/前导零按字面处理。
 */
export function fragmentList(value: string | undefined): string[] {
  if (!value) return [];
  return value
    .split(/[\s\u3000]+/)
    .map((fragment) => fragment.trim())
    .filter(Boolean);
}

/** 同一条筛选在不同读模型里的列名/列表达式。 */
export interface StockFilterAliases {
  warehouseCode: string;
  warehouseName: string;
  ownerCode: string;
  productCode: string;
  productName: string;
  productModel: string;
  externalCode: string;
  packages: string;
  grams: string;
  /** 商品属性列：商品分类/包装颜色/单位与库存行包装特征；缺省表示该读模型不支持对应筛选。 */
  categoryCode?: string;
  packageColor?: string;
  unit?: string;
  packagingTrait?: string;
  /** 商品身份列（`master_products.id`）；商品自定义字段索引按它关联。 */
  productId?: string;
  /** 桶层过滤：桶表别名与商品表别名，用于批次/等级条件；聚合层不传则批次/等级不可用。 */
  bucket?: { table: string; productAlias: string; warehouseCode: string; ownerCode: string; productCode: string };
}

function likeFilter(parts: Predicate, columns: string[], value: string): void {
  if (!value) return;
  parts.sql += ` AND (${columns.map((column) => `${column} LIKE ? ESCAPE '!'`).join(' OR ')})`;
  parts.values.push(...columns.map(() => contains(value)));
}

function exactFilter(parts: Predicate, columns: string[], value: string): void {
  if (!value) return;
  parts.sql += ` AND (${columns.map((column) => `${column}=?`).join(' OR ')})`;
  parts.values.push(...columns.map(() => value));
}

function listFilter(parts: Predicate, columns: string[], values: string[] | undefined, mode: 'match' | 'exclude'): void {
  if (!values?.length) return;
  // COALESCE 到空串：NULL 字段不得把「排除模式」变成 NULL（否则会静默丢行）。
  const clause = `(${columns
    .map((column) => `COALESCE(${column},'') IN (${values.map(() => '?').join(',')})`)
    .join(' OR ')})`;
  parts.sql += mode === 'exclude' ? ` AND NOT ${clause}` : ` AND ${clause}`;
  parts.values.push(...columns.flatMap(() => values));
}

/** 去空、trim、去重并保持输入顺序；空数组视为未筛选。 */
function uniqueValues(values: string[] | undefined): string[] | undefined {
  if (!values?.length) return undefined;
  const normalized = [...new Set(values.map((value) => value.trim()).filter(Boolean))];
  return normalized.length ? normalized : undefined;
}

function requireAlias(alias: string | undefined, label: string): string {
  if (!alias) throw new AppError('STOCK_QUERY_INVALID', `当前读模型不支持${label}筛选`, 422);
  return alias;
}

export function normalizeStockFilters(query: StockFilterInput): StockFilterInput {
  const categoryCodes = uniqueValues(query.categoryCodes);
  const packagingTraits = uniqueValues(query.packagingTraits);
  const packageColors = uniqueValues(query.packageColors);
  const units = uniqueValues(query.units);
  const attributes = query.attributes
    ?.map((attribute) => ({ fieldKey: attribute.fieldKey, values: uniqueValues(attribute.values) ?? [] }))
    .filter((attribute) => attribute.values.length > 0);
  return {
    product: query.product.trim(),
    warehouse: query.warehouse.trim(),
    ...(query.warehouseCodes ? { warehouseCodes: query.warehouseCodes } : {}),
    ...(query.productCode ? { productCode: query.productCode } : {}),
    ...(query.source ? { source: query.source } : {}),
    ...(query.productModels?.length ? { productModels: query.productModels } : {}),
    externalCode: query.externalCode.trim(),
    keyword: query.keyword.trim(),
    ...(query.fragments?.trim() ? { fragments: query.fragments.trim() } : {}),
    batchNo: query.batchNo.trim(),
    grade: query.grade.trim(),
    exact: query.exact,
    ...(query.productList?.length ? { productList: query.productList } : {}),
    listMode: query.listMode,
    ...(query.productCodes?.length ? { productCodes: query.productCodes } : {}),
    ...(query.cells?.length ? { cells: query.cells } : {}),
    ...(query.externalCodeSearchable === false ? { externalCodeSearchable: false } : {}),
    ...(query.packagesMin === undefined ? {} : { packagesMin: query.packagesMin }),
    ...(query.packagesMax === undefined ? {} : { packagesMax: query.packagesMax }),
    ...(query.weightGramsMin === undefined ? {} : { weightGramsMin: query.weightGramsMin }),
    ...(query.weightGramsMax === undefined ? {} : { weightGramsMax: query.weightGramsMax }),
    ...(query.zeroStock ? { zeroStock: true } : {}),
    ...(query.negativeStock ? { negativeStock: true } : {}),
    ...(query.hasStock ? { hasStock: true } : {}),
    ...(categoryCodes ? { categoryCodes } : {}),
    ...(packagingTraits ? { packagingTraits } : {}),
    ...(packageColors ? { packageColors } : {}),
    ...(units ? { units } : {}),
    ...(attributes?.length ? { attributes } : {}),
    ...(query.lastMovementFrom ? { lastMovementFrom: query.lastMovementFrom } : {}),
    ...(query.lastMovementTo ? { lastMovementTo: query.lastMovementTo } : {}),
  };
}

/** 是否有任何 P17 新增条件；没有时走与 P6-1 完全相同的旧路径。 */
export function hasStockFilters(filter: StockFilterInput): boolean {
  return Boolean(
    filter.productModels?.length ||
      filter.externalCode ||
      filter.keyword ||
      fragmentList(filter.fragments).length > 0 ||
      filter.batchNo ||
      filter.grade ||
      filter.productList?.length ||
      filter.productCodes?.length ||
      filter.packagesMin !== undefined ||
      filter.packagesMax !== undefined ||
      filter.weightGramsMin !== undefined ||
      filter.weightGramsMax !== undefined ||
      filter.zeroStock ||
      filter.negativeStock ||
      filter.hasStock ||
      filter.categoryCodes?.length ||
      filter.packagingTraits?.length ||
      filter.packageColors?.length ||
      filter.units?.length ||
      filter.attributes?.length ||
      filter.exact ||
      filter.lastMovementFrom ||
      filter.lastMovementTo,
  );
}

/** 派生条件（待发/库龄）必须在分页前用全筛选集判定，不能只作用于当前页。 */
export function needsDerivedFilter(query: Pick<WebStockQuery, 'hasPending' | 'planGap' | 'agingBucket' | 'hasUnaging'>): boolean {
  return Boolean(query.hasPending || query.planGap || query.agingBucket || query.hasUnaging);
}

/**
 * 把新增条件拼进谓词；`having` 存在时数量范围与零/负库存条件写入 HAVING（桶层聚合列）。
 */
export function applyStockFilters(
  parts: Predicate,
  aliases: StockFilterAliases,
  filter: StockFilterInput,
  having?: Predicate,
): void {
  // 旧参数：exact=1 时整字段精确匹配（名称/编码），否则仍为片段匹配。
  if (filter.exact) {
    exactFilter(parts, [aliases.warehouseCode, aliases.warehouseName], filter.warehouse);
    exactFilter(parts, [aliases.productCode, aliases.productName], filter.product);
  } else {
    likeFilter(parts, [aliases.warehouseCode, aliases.warehouseName], filter.warehouse);
    likeFilter(parts, [aliases.productCode, aliases.productName], filter.product);
  }
  if (filter.productModels?.length) {
    parts.sql += ` AND ${aliases.productModel} IN (${filter.productModels.map(() => '?').join(',')})`;
    parts.values.push(...filter.productModels);
  }
  exactFilter(parts, [aliases.externalCode], filter.externalCode);
  // P19：业务编码 searchable 关闭时，旧 keyword/fragments 也不再命中外部编码（name/model 始终可搜）。
  const searchColumns =
    filter.externalCodeSearchable === false
      ? [aliases.productName, aliases.productModel]
      : [aliases.productName, aliases.productModel, aliases.externalCode];
  likeFilter(parts, searchColumns, filter.keyword);
  // P17（规则 06）：空格乱序片段——每段都要在名称/型号/业务编码之一命中（段间 AND）。
  // 只查三个业务展示列，不查内部 code/UUID/货主编码；`*?~`/前导零按字面（LIKE 已转义 % _ !）。
  for (const fragment of fragmentList(filter.fragments))
    likeFilter(parts, searchColumns, fragment);
  listFilter(
    parts,
    [aliases.productCode, aliases.productName, aliases.productModel, aliases.externalCode],
    filter.productList,
    filter.listMode,
  );
  // F-01：多选商品编码按**精确 code** IN 过滤（不扩到名称/型号），与 productList 的模糊清单语义区分。
  if (filter.productCodes?.length) {
    parts.sql += ` AND ${aliases.productCode} IN (${filter.productCodes.map(() => '?').join(',')})`;
    parts.values.push(...filter.productCodes);
  }
  // P19：精确组合（货主+仓库+商品）；只匹配精确身份，不扩到名称/型号/内部模糊。
  if (filter.cells?.length) {
    parts.sql += ` AND (${filter.cells
      .map(() => `(${aliases.ownerCode}=? AND ${aliases.warehouseCode}=? AND ${aliases.productCode}=?)`)
      .join(' OR ')})`;
    for (const cell of filter.cells) parts.values.push(cell.ownerCode, cell.warehouseCode, cell.productCode);
  }
  if (filter.batchNo || filter.grade) applyBatchGrade(parts, aliases, filter);
  const quantityParts = having ?? parts;
  if (filter.packagesMin !== undefined) {
    quantityParts.sql += ` AND ${aliases.packages}>=?`;
    quantityParts.values.push(filter.packagesMin);
  }
  if (filter.packagesMax !== undefined) {
    quantityParts.sql += ` AND ${aliases.packages}<=?`;
    quantityParts.values.push(filter.packagesMax);
  }
  if (filter.weightGramsMin !== undefined) {
    quantityParts.sql += ` AND ${aliases.grams}>=?`;
    quantityParts.values.push(filter.weightGramsMin);
  }
  if (filter.weightGramsMax !== undefined) {
    quantityParts.sql += ` AND ${aliases.grams}<=?`;
    quantityParts.values.push(filter.weightGramsMax);
  }
  if (filter.zeroStock) quantityParts.sql += ` AND ${aliases.packages}=0 AND ${aliases.grams}=0`;
  if (filter.negativeStock) quantityParts.sql += ` AND (${aliases.packages}<0 OR ${aliases.grams}<0)`;
  if (filter.hasStock) quantityParts.sql += ` AND (${aliases.packages}>0 OR ${aliases.grams}>0)`;
  if (filter.categoryCodes?.length) addSetFilter(parts, requireAlias(aliases.categoryCode, '商品品类'), filter.categoryCodes);
  if (filter.packageColors?.length)
    addSetFilter(parts, requireAlias(aliases.packageColor, '包装颜色'), filter.packageColors);
  if (filter.units?.length) addSetFilter(parts, requireAlias(aliases.unit, '单位'), filter.units);
  if (filter.packagingTraits?.length)
    addSetFilter(parts, requireAlias(aliases.packagingTrait, '包装特征'), filter.packagingTraits);
  applyAttributeFilters(parts, aliases, filter.attributes);
  if (filter.lastMovementFrom || filter.lastMovementTo) applyLastMovement(parts, aliases, filter);
}

function addSetFilter(parts: Predicate, column: string, values: string[]): void {
  parts.sql += ` AND ${column} IN (${values.map(() => '?').join(',')})`;
  parts.values.push(...values);
}

/**
 * 商品自定义字段精确筛选（P17-T2b）：一条 EXISTS 关联 `custom_field_index`，不产生 N+1；
 * 只匹配 `value_text`（文本/下拉的索引列），未知/不可搜索字段已由服务层 422 拦截。
 */
function applyAttributeFilters(
  parts: Predicate,
  aliases: StockFilterAliases,
  attributes: StockAttributeFilter[] | undefined,
): void {
  if (!attributes?.length) return;
  const productId = requireAlias(aliases.productId, '商品属性');
  for (const [index, attribute] of attributes.entries()) {
    const alias = `cfi_${index}`;
    parts.sql += ` AND EXISTS (SELECT 1 FROM custom_field_index ${alias}
      WHERE ${alias}.object_type='product' AND ${alias}.field_key=? AND ${alias}.object_id=${productId}
        AND ${alias}.value_text IN (${attribute.values.map(() => '?').join(',')}))`;
    parts.values.push(attribute.fieldKey, ...attribute.values);
  }
}

/** 最近变动区间：按上海业务日取 [起日 00:00, 止日次日 00:00)；只匹配有流水的格。 */
function applyLastMovement(parts: Predicate, aliases: StockFilterAliases, filter: StockFilterInput): void {
  parts.sql += ` AND EXISTS (SELECT 1 FROM stock_journal lj
    WHERE lj.source_del_flag=0 AND lj.warehouse_code=${aliases.warehouseCode}
      AND lj.owner_code=${aliases.ownerCode} AND lj.product_code=${aliases.productCode}`;
  if (filter.lastMovementFrom) {
    parts.sql += ' AND lj.created_at>=?';
    parts.values.push(sqlDate(new Date(`${filter.lastMovementFrom}T00:00:00+08:00`).toISOString()));
  }
  if (filter.lastMovementTo) {
    parts.sql += ' AND lj.created_at<?';
    parts.values.push(sqlDate(nextDay(filter.lastMovementTo)));
  }
  parts.sql += ')';
}

/** 上海业务日的次日 00:00（ISO 时刻，供 sqlDate 再格式化一次）。 */
function nextDay(day: string): string {
  const start = Date.parse(`${day}T00:00:00+08:00`);
  return new Date(start + 86_400_000).toISOString();
}

/**
 * 批次/等级精确过滤：批次身份只存在于实桶层，用 EXISTS 子查询而不改变聚合层数量口径。
 * 聚合层（无桶表可用）在服务层先按 422 拒绝，这里只在有桶别名的读模型里调用。
 */
function applyBatchGrade(parts: Predicate, aliases: StockFilterAliases, filter: StockFilterInput): void {
  const bucket = aliases.bucket;
  if (!bucket) return;
  parts.sql += ` AND EXISTS (SELECT 1 FROM ${bucket.table} fb
    JOIN master_products fp ON fp.id=fb.product_id
    JOIN product_batches fpb ON fpb.id=fb.batch_id
    WHERE fb.warehouse_code=${bucket.warehouseCode} AND fb.owner_code=${bucket.ownerCode}
      AND fp.code=${bucket.productCode} AND fb.is_shadow=0 AND fb.pieces>0`;
  if (filter.batchNo) {
    parts.sql += ' AND fpb.batch_no=?';
    parts.values.push(filter.batchNo);
  }
  if (filter.grade) {
    parts.sql += ' AND fb.grade=?';
    parts.values.push(filter.grade);
  }
  parts.sql += ')';
}

/** 清空旧词里的转义字符：导出筛选摘要/日志用。 */
export function plainText(value: string): string {
  return value.replace(/!/g, '');
}
