import type { WebStockQuery } from '@wms/contracts';
import { sqlDate } from '../../db/dates.ts';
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
  batchNo: string;
  grade: string;
  exact: boolean;
  productList?: string[] | undefined;
  listMode: 'match' | 'exclude';
  packagesMin?: number | undefined;
  packagesMax?: number | undefined;
  weightGramsMin?: number | undefined;
  weightGramsMax?: number | undefined;
  zeroStock?: boolean | undefined;
  negativeStock?: boolean | undefined;
  /** 最近变动区间（上海业务日，含首尾）；只匹配有库存流水的格。 */
  lastMovementFrom?: string | undefined;
  lastMovementTo?: string | undefined;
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

export function normalizeStockFilters(query: StockFilterInput): StockFilterInput {
  return {
    product: query.product.trim(),
    warehouse: query.warehouse.trim(),
    ...(query.warehouseCodes ? { warehouseCodes: query.warehouseCodes } : {}),
    ...(query.productCode ? { productCode: query.productCode } : {}),
    ...(query.source ? { source: query.source } : {}),
    ...(query.productModels?.length ? { productModels: query.productModels } : {}),
    externalCode: query.externalCode.trim(),
    keyword: query.keyword.trim(),
    batchNo: query.batchNo.trim(),
    grade: query.grade.trim(),
    exact: query.exact,
    ...(query.productList?.length ? { productList: query.productList } : {}),
    listMode: query.listMode,
    ...(query.packagesMin === undefined ? {} : { packagesMin: query.packagesMin }),
    ...(query.packagesMax === undefined ? {} : { packagesMax: query.packagesMax }),
    ...(query.weightGramsMin === undefined ? {} : { weightGramsMin: query.weightGramsMin }),
    ...(query.weightGramsMax === undefined ? {} : { weightGramsMax: query.weightGramsMax }),
    ...(query.zeroStock ? { zeroStock: true } : {}),
    ...(query.negativeStock ? { negativeStock: true } : {}),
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
      filter.batchNo ||
      filter.grade ||
      filter.productList?.length ||
      filter.packagesMin !== undefined ||
      filter.packagesMax !== undefined ||
      filter.weightGramsMin !== undefined ||
      filter.weightGramsMax !== undefined ||
      filter.zeroStock ||
      filter.negativeStock ||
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
  likeFilter(parts, [aliases.productName, aliases.productModel, aliases.externalCode], filter.keyword);
  listFilter(
    parts,
    [aliases.productCode, aliases.productName, aliases.productModel, aliases.externalCode],
    filter.productList,
    filter.listMode,
  );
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
  if (filter.lastMovementFrom || filter.lastMovementTo) applyLastMovement(parts, aliases, filter);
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

/** 单货主 + 单商品才允许分行；否则 422 STOCK_SPLIT_SCOPE_INVALID（由服务层抛出）。 */
export function splitScopeReady(query: Pick<WebStockQuery, 'owner' | 'productCode' | 'product'>): boolean {
  const owners = query.owner ?? [];
  return owners.length === 1 && Boolean(query.productCode);
}

/** 清空旧词里的转义字符：导出筛选摘要/日志用。 */
export function plainText(value: string): string {
  return value.replace(/!/g, '');
}
