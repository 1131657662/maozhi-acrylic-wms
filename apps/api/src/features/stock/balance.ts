import { SNAPSHOT_MISSING_TEXT, reportSelections } from '@wms/contracts';
import type { Database, Row } from '../../db/mysql.ts';
import { decimalSumToGrams, decimalToGrams, gramsToDecimal } from '../../db/weight.ts';
import { stockBucketsReady, stockJournalLayersReady, stockReadTable } from '../../db/schema-support.ts';
import { textFilter, type Predicate } from '../web-lists/query.ts';
import { ownerScopeFilter, type OwnerScope } from '../master-data/owner-filter.ts';
import { pendingStock } from './pending.ts';
import {
  applyStockFilters,
  normalizeStockFilters,
  type StockAttributeFilter,
} from '../web-lists/stock-filters.ts';

/** 商品规格表达式：model 为空时回退历史 source_model（与列表/详情口径一致）。 */
const productModelExpression = "COALESCE(NULLIF(p.model,''),p.source_model)";

/**
 * P3-2 只读双层读模型（StockBalance 读侧）。
 *
 * 唯一换算口径：
 * - 聚合层：`stock_aggregate`（未应用 050 的旧库为 `stock` 基表）`source_del_flag=0`；
 * - 件重桶层：`stock_buckets.is_shadow=0` 实桶（`pieces>0` 计合计/可用量）；
 * - 合计 = 聚合 + 实桶（1 件 = 1 包；吨 = 件数×整数克 ÷ 1e6，DECIMAL(12,4)），影子桶不计；
 * - `stock_legacy` 不参与任何日常读。
 * 本模块只读，不提供写入；写路径仍在各事务模块，锁定读不经本模块。
 */

export type StockLayer = 'aggregate' | 'bucket';

export interface StockKey {
  warehouseCode: string;
  ownerCode: string;
  productCode: string;
  productId?: string;
}

export interface BucketKey {
  batchId?: string | null;
  grade?: string | null;
  pieceWeightGrams?: number;
}

export interface AggregateBalance {
  exists: boolean;
  packages: number;
  weightGrams: number;
  sourceRow: unknown;
}

export interface BucketBalance {
  batchId: string | null;
  grade: string | null;
  pieceWeightGrams: number;
  pieces: number;
  weightGrams: number;
}

export interface BucketBalanceRow extends BucketBalance {
  warehouseCode: string;
  ownerCode: string;
  productCode: string;
}

export interface CellBalance {
  warehouseCode: string;
  ownerCode: string;
  productCode: string;
  aggregate: { packages: number; weightGrams: number };
  bucket: { pieces: number; weightGrams: number };
  total: { packages: number; weightGrams: number };
  sourceRow?: unknown;
}

export interface AggregateFilter {
  warehouseCodes?: string[];
  ownerCodes?: string[];
  productCodes?: string[];
  warehouse?: string;
  product?: string;
  source?: 'erp-product';
  eligibleOnly?: boolean;
}

export interface BucketFilter {
  warehouseCodes?: string[];
  ownerCodes?: string[];
  productCodes?: string[];
  batchId?: string | null;
  grade?: string | null;
  pieceWeightGrams?: number;
  includeEmpty?: boolean;
}

export interface CellFilter {
  warehouseCodes?: string[];
  ownerCodes?: string[];
  productCodes?: string[];
  source?: 'erp-product';
  eligibleOnly?: boolean;
}

export interface CellBalanceAt {
  /** 业务日期（YYYY-MM-DD）；按 stock_journal.effective_date <= 该日汇总。 */
  businessDate: string;
}

/** 单行层内等价量（无聚合）：聚合行取包/吨，桶行取件数/折吨；旧库无 045 时只读聚合列。 */
export function layerDelta(alias: string, layered: boolean) {
  const prefix = alias ? `${alias}.` : '';
  return {
    packages: layered
      ? `CASE WHEN ${prefix}inventory_layer='bucket' THEN ${prefix}pieces_delta ELSE ${prefix}packages_delta END`
      : `${prefix}packages_delta`,
    tonnes: layered
      ? `CASE WHEN ${prefix}inventory_layer='bucket' THEN ROUND(${prefix}pieces_delta*${prefix}piece_weight_grams/1000000,4) ELSE ${prefix}tonnes_delta END`
      : `${prefix}tonnes_delta`,
  };
}

/**
 * 已别名行（报表/看板 CTE）的层换算变体；与 `layerDelta` 同一公式，禁止第二套 CASE。
 * 调用方传入 `inventoryLayer`/`piecesDelta`/`pieceWeightGrams`/`packages_delta`/`tonnes_delta` 的实际列名。
 */
export function layerDeltaColumns(
  columns: { layer: string; pieces: string; grams: string; packages: string; tonnes: string },
  layered: boolean,
) {
  return {
    packages: layered
      ? `CASE WHEN ${columns.layer}='bucket' THEN ${columns.pieces} ELSE ${columns.packages} END`
      : columns.packages,
    tonnes: layered
      ? `CASE WHEN ${columns.layer}='bucket' THEN ROUND(${columns.pieces}*${columns.grams}/1000000,4) ELSE ${columns.tonnes} END`
      : columns.tonnes,
  };
}

/** 流水层换算片段（汇总用）；与 `layerDelta` 同一公式。 */
export function journalLayerSums(layered: boolean, alias = 'j') {
  const delta = layerDelta(alias, layered);
  return { packages: `SUM(${delta.packages})`, tonnes: `SUM(${delta.tonnes})` };
}

export interface StockCellFilter {
  source?: string | undefined;
  scope?: string | undefined;
  product?: string;
  warehouse?: string;
  productCode?: string;
  warehouseCodes?: string;
  /** P17 组合筛选（§5.2）；缺省时与 P6-1 行为完全一致。 */
  /** 型号多选；对应查询参数 `productModel`（逗号/换行分隔，由调用方拆分）。 */
  productModel?: string[] | undefined;
  externalCode?: string;
  keyword?: string;
  batchNo?: string;
  grade?: string;
  exact?: boolean;
  productList?: string[] | undefined;
  listMode?: 'match' | 'exclude';
  /** F-01：多选商品编码（精确 IN）。 */
  productCodes?: string[] | undefined;
  /** P19：精确组合（仓库+货主+商品）。 */
  cells?: import('@wms/contracts').StockCellKey[] | undefined;
  /** P19：业务编码可搜索（有效货主字段权限）。 */
  externalCodeSearchable?: boolean | undefined;
  packagesMin?: number | undefined;
  packagesMax?: number | undefined;
  weightGramsMin?: number | undefined;
  weightGramsMax?: number | undefined;
  zeroStock?: boolean | undefined;
  negativeStock?: boolean | undefined;
  hasStock?: boolean | undefined;
  categoryCodes?: string[] | undefined;
  packagingTraits?: string[] | undefined;
  packageColors?: string[] | undefined;
  units?: string[] | undefined;
  attributes?: StockAttributeFilter[] | undefined;
  lastMovementFrom?: string | undefined;
  lastMovementTo?: string | undefined;
}

export interface StockSort {
  sortBy: 'warehouseCode' | 'productCode' | 'productName' | 'packages' | 'weightGrams';
  direction: 'asc' | 'desc';
}

/** 全部层合并关系的展示字段（聚合层/件重桶层/合计三层分开返回，页面不得只取合计）。 */
export function cellFields(roughReady: boolean) {
  return `m.warehouse_code AS warehouseCode,m.owner_code AS ownerCode,m.product_code AS productCode,
  COALESCE(w.name,m.warehouse_code) AS warehouseName,COALESCE(o.name,'${SNAPSHOT_MISSING_TEXT}') AS ownerName,
  p.name AS productName,${productModelExpression} AS productModel,p.source_kind AS sourceKind,
  p.external_code AS externalCode,
  m.agg_packages AS aggPackages,m.agg_tonnes AS aggTonnes,
  m.bucket_pieces AS bucketPieces,m.bucket_grams AS bucketGrams,
  m.packages AS totalPackages,m.tonnes AS totalTonnes,
  ${roughReady ? 'm.rough_area AS roughArea,m.packaging_trait AS packagingTrait,' : ''}
  m.source_row_json AS sourceRow`;
}
const sortColumns: Record<StockSort['sortBy'], string> = {
  warehouseCode: 'm.warehouse_code',
  productCode: 'm.product_code',
  productName: 'p.name',
  packages: 'm.packages',
  weightGrams: 'm.tonnes',
};

function stockBranch(table: string, roughReady: boolean): string {
  return `SELECT s.warehouse_code AS warehouse_code,s.owner_code AS owner_code,s.product_code AS product_code,
    s.packages AS agg_packages,s.weight_tonnes AS agg_tonnes,
    0 AS bucket_pieces,0 AS bucket_grams,
    ${roughReady ? 's.rough_area AS rough_area,s.packaging_trait AS packaging_trait,' : ''}
    s.source_row_json AS source_row_json
    FROM ${table} s WHERE s.source_del_flag=0`;
}
function bucketBranch(roughReady: boolean): string {
  return `SELECT b.warehouse_code AS warehouse_code,b.owner_code AS owner_code,p.code AS product_code,
    0 AS agg_packages,CAST(0 AS DECIMAL(12,4)) AS agg_tonnes,
    b.pieces AS bucket_pieces,b.pieces*b.piece_weight_grams AS bucket_grams,
    ${roughReady ? 'NULL AS rough_area,NULL AS packaging_trait,' : ''}
    NULL AS source_row_json
    FROM stock_buckets b JOIN master_products p ON p.id=b.product_id
    WHERE b.is_shadow=0 AND b.pieces>0`;
}
function mergedFrom(table: string, bucketsReady: boolean, roughReady: boolean): string {
  return `FROM (
    SELECT unioned.warehouse_code,unioned.owner_code,unioned.product_code,
      SUM(unioned.agg_packages) AS agg_packages,SUM(unioned.agg_tonnes) AS agg_tonnes,
      SUM(unioned.bucket_pieces) AS bucket_pieces,SUM(unioned.bucket_grams) AS bucket_grams,
      SUM(unioned.agg_packages)+SUM(unioned.bucket_pieces) AS packages,
      SUM(unioned.agg_tonnes)+CAST(SUM(unioned.bucket_grams) AS DECIMAL(18,4))/1000000 AS tonnes,
      ${roughReady ? 'MAX(unioned.rough_area) AS rough_area,MAX(unioned.packaging_trait) AS packaging_trait,' : ''}
      MAX(unioned.source_row_json) AS source_row_json
    FROM (${stockBranch(table, roughReady)}${bucketsReady ? ` UNION ALL ${bucketBranch(roughReady)}` : ''}) unioned
    GROUP BY unioned.warehouse_code,unioned.owner_code,unioned.product_code
  ) m
  JOIN master_products p ON p.code=m.product_code AND p.inventory_eligible=1
  LEFT JOIN master_warehouses w ON w.code=m.warehouse_code
  LEFT JOIN master_owners o ON o.code=m.owner_code`;
}

function cellPredicate(
  table: string,
  query: StockCellFilter,
  owners: OwnerScope,
  bucketsReady: boolean,
  roughReady: boolean,
): Predicate {
  const parts: Predicate = { sql: `${mergedFrom(table, bucketsReady, roughReady)} WHERE 1=1`, values: [] };
  if (query.source) parts.sql += " AND p.source_kind='erp-product'";
  applyStockFilters(
    parts,
    {
      warehouseCode: 'm.warehouse_code',
      warehouseName: 'w.name',
      ownerCode: 'm.owner_code',
      productCode: 'm.product_code',
      productName: 'p.name',
      productModel: productModelExpression,
      externalCode: 'p.external_code',
      packages: 'm.packages',
      grams: 'm.tonnes*1000000',
      categoryCode: 'p.category_code',
      packageColor: 'p.package_color',
      unit: 'p.unit',
      packagingTrait: 'm.packaging_trait',
      productId: 'p.id',
      /** 批次/等级条件只作用于实桶层；聚合层由服务层拒绝。 */
      ...(bucketsReady
        ? { bucket: { table: 'stock_buckets', productAlias: 'p', warehouseCode: 'm.warehouse_code', ownerCode: 'm.owner_code', productCode: 'm.product_code' } }
        : {}),
    },
    normalizeStockFilters({
      product: query.product ?? '',
      warehouse: query.warehouse ?? '',
      productModels: query.productModel,
      externalCode: query.externalCode ?? '',
      keyword: query.keyword ?? '',
      batchNo: query.batchNo ?? '',
      grade: query.grade ?? '',
      exact: query.exact === true,
      productList: query.productList,
      listMode: query.listMode ?? 'match',
      productCodes: query.productCodes,
      cells: query.cells,
      externalCodeSearchable: query.externalCodeSearchable,
      packagesMin: query.packagesMin,
      packagesMax: query.packagesMax,
      weightGramsMin: query.weightGramsMin,
      weightGramsMax: query.weightGramsMax,
      zeroStock: query.zeroStock,
      negativeStock: query.negativeStock,
      hasStock: query.hasStock,
      categoryCodes: query.categoryCodes,
      packagingTraits: query.packagingTraits,
      packageColors: query.packageColors,
      units: query.units,
      attributes: query.attributes,
      lastMovementFrom: query.lastMovementFrom,
      lastMovementTo: query.lastMovementTo,
    }),
  );
  if (query.productCode) {
    parts.sql += ' AND m.product_code=?';
    parts.values.push(query.productCode);
  }
  const warehouses = reportSelections(query.warehouseCodes);
  if (warehouses.length) {
    parts.sql += ` AND m.warehouse_code IN (${warehouses.map(() => '?').join(',')})`;
    parts.values.push(...warehouses);
  }
  ownerScopeFilter(parts, 'm.owner_code', owners);
  return parts;
}

/** `/web/lists/stock?layer=all` 的列表/导出数据源（keyset 与普通分页共用）。 */
export async function cellBalanceSource(
  db: Database,
  query: StockCellFilter,
  owners: OwnerScope,
  options: { bucketsReady: boolean; roughReady: boolean; sort: StockSort },
) {
  const table = await stockReadTable(db);
  const sortColumn = sortColumns[options.sort.sortBy];
  return {
    fields: cellFields(options.roughReady),
    predicate: cellPredicate(table, query, owners, options.bucketsReady, options.roughReady),
    order: `${sortColumn} ${options.sort.direction},m.warehouse_code ${options.sort.direction},m.product_code ${options.sort.direction}`,
    keys: [sortColumn, 'm.warehouse_code', 'm.product_code'],
  };
}

/** 当前单元格的实桶余额（按完整桶键，NULL 安全）；供库存页库龄逐层核对。 */
export async function bucketKeyBalances(
  db: Database,
  keys: { warehouseCode: string; ownerCode: string; productCode: string }[],
): Promise<Map<string, Row[]>> {
  const result = new Map<string, Row[]>();
  if (!keys.length) return result;
  const rows = await db.all(
    `SELECT b.warehouse_code AS warehouseCode,p.code AS productCode,b.product_id AS productId,
      b.owner_code AS ownerCode,b.batch_id AS batchId,pb.batch_no AS batchNo,b.grade AS grade,
      b.piece_weight_grams AS pieceWeightGrams,b.pieces AS pieces
    FROM stock_buckets b JOIN master_products p ON p.id=b.product_id
    LEFT JOIN product_batches pb ON pb.id=b.batch_id
    WHERE b.is_shadow=0 AND (b.warehouse_code,b.owner_code,p.code) IN (${keys.map(() => '(?,?,?)').join(',')})`,
    keys.flatMap((key) => [key.warehouseCode, key.ownerCode, key.productCode]),
  );
  for (const row of rows) {
    const key = JSON.stringify([row.warehouseCode, row.ownerCode, row.productCode]);
    const group = result.get(key) ?? [];
    group.push(row);
    result.set(key, group);
  }
  return result;
}

function whereCodes(alias: string, codes: string[] | undefined, parts: Predicate): void {
  if (!codes?.length) return;
  parts.sql += ` AND ${alias} IN (${codes.map(() => '?').join(',')})`;
  parts.values.push(...codes);
}

/** 单单元聚合余额（当前）。 */
export async function getAggregate(db: Database, key: StockKey): Promise<AggregateBalance> {
  const table = await stockReadTable(db);
  const column = key.productId ? 'product_id' : 'product_code';
  const row = await db.get(
    `SELECT packages,weight_tonnes AS tonnes,source_row_json AS sourceRow
     FROM ${table} WHERE warehouse_code=? AND owner_code=? AND ${column}=? AND source_del_flag=0`,
    [key.warehouseCode, key.ownerCode, key.productId ?? key.productCode],
  );
  return {
    exists: Boolean(row),
    packages: Number(row?.packages ?? 0),
    weightGrams: row ? decimalToGrams(row.tonnes) : 0,
    sourceRow: row?.sourceRow ?? null,
  };
}

/** 批量聚合行（不按 owner 合并；报表锚点/停用守卫/负库存告警/盘点快照用）。 */
export async function aggregateRows(db: Database, filter: AggregateFilter = {}): Promise<Row[]> {
  const table = await stockReadTable(db);
  const eligible = filter.eligibleOnly === true || filter.source === 'erp-product';
  const parts: Predicate = { sql: '', values: [] };
  whereCodes('s.warehouse_code', filter.warehouseCodes, parts);
  whereCodes('s.owner_code', filter.ownerCodes, parts);
  whereCodes('s.product_code', filter.productCodes, parts);
  if (filter.warehouse) textFilter(parts, ['s.warehouse_code', 'w.name'], filter.warehouse);
  if (filter.product) textFilter(parts, ['s.product_code', 'p.name'], filter.product);
  if (filter.source === 'erp-product') parts.sql += " AND p.source_kind='erp-product'";
  return db.all(
    `SELECT s.warehouse_code AS warehouseCode,s.owner_code AS ownerCode,s.product_code AS productCode,
      s.packages AS packages,s.weight_tonnes AS tonnes,s.source_row_json AS sourceRow,
      p.name AS productName,COALESCE(w.name,s.warehouse_code) AS warehouseName
    FROM ${table} s
    ${eligible ? 'JOIN master_products p ON p.code=s.product_code AND p.inventory_eligible=1' : 'LEFT JOIN master_products p ON p.code=s.product_code'}
    LEFT JOIN master_warehouses w ON w.code=s.warehouse_code
    WHERE s.source_del_flag=0${parts.sql}
    ORDER BY s.warehouse_code,s.owner_code,s.product_code`,
    parts.values,
  );
}

/** 实桶查询：完整桶键 NULL 安全；默认只返回有件数的实桶。 */
export async function getBuckets(
  db: Database,
  key: StockKey,
  opts: { includeEmpty?: boolean } = {},
): Promise<BucketBalance[]> {
  if (!(await stockBucketsReady(db))) return [];
  const parts: Predicate = {
    sql: 'b.warehouse_code=? AND b.owner_code=? AND b.is_shadow=0',
    values: [key.warehouseCode, key.ownerCode],
  };
  if (key.productId) {
    parts.sql += ' AND b.product_id=?';
    parts.values.push(key.productId);
  } else {
    parts.sql += ' AND b.product_id=(SELECT id FROM master_products WHERE code=?)';
    parts.values.push(key.productCode);
  }
  if (!opts.includeEmpty) parts.sql += ' AND b.pieces>0';
  const rows = await db.all(
    `SELECT b.batch_id AS batchId,b.grade AS grade,b.piece_weight_grams AS pieceWeightGrams,
      b.pieces AS pieces,b.pieces*b.piece_weight_grams AS weightGrams
    FROM stock_buckets b WHERE ${parts.sql}
    ORDER BY b.batch_key,b.grade_key,b.piece_weight_grams`,
    parts.values,
  );
  return rows.map((row) => ({
    batchId: row.batchId == null ? null : String(row.batchId),
    grade: row.grade == null ? null : String(row.grade),
    pieceWeightGrams: Number(row.pieceWeightGrams),
    pieces: Number(row.pieces),
    weightGrams: Number(row.weightGrams),
  }));
}

/** 批量实桶行（盘点快照/差异、库龄逐层核对）；默认只返回有件数的实桶。 */
export async function bucketBalances(db: Database, filter: BucketFilter = {}): Promise<BucketBalanceRow[]> {
  if (!(await stockBucketsReady(db))) return [];
  const parts: Predicate = { sql: 'b.is_shadow=0', values: [] };
  whereCodes('b.warehouse_code', filter.warehouseCodes, parts);
  whereCodes('b.owner_code', filter.ownerCodes, parts);
  whereCodes('p.code', filter.productCodes, parts);
  if (filter.batchId !== undefined) {
    parts.sql += " AND b.batch_key=IFNULL(?,'')";
    parts.values.push(filter.batchId ?? '');
  }
  if (filter.grade !== undefined) {
    parts.sql += " AND b.grade_key=IFNULL(?,'')";
    parts.values.push(filter.grade ?? '');
  }
  if (filter.pieceWeightGrams !== undefined) {
    parts.sql += ' AND b.piece_weight_grams=?';
    parts.values.push(filter.pieceWeightGrams);
  }
  if (!filter.includeEmpty) parts.sql += ' AND b.pieces>0';
  const rows = await db.all(
    `SELECT b.warehouse_code AS warehouseCode,b.owner_code AS ownerCode,p.code AS productCode,
      b.batch_id AS batchId,b.grade AS grade,b.piece_weight_grams AS pieceWeightGrams,
      b.pieces AS pieces,b.pieces*b.piece_weight_grams AS weightGrams
    FROM stock_buckets b JOIN master_products p ON p.id=b.product_id
    WHERE ${parts.sql}
    ORDER BY b.warehouse_code,b.owner_code,p.code,b.batch_key,b.grade_key,b.piece_weight_grams`,
    parts.values,
  );
  return rows.map((row) => ({
    warehouseCode: String(row.warehouseCode),
    ownerCode: String(row.ownerCode),
    productCode: String(row.productCode),
    batchId: row.batchId == null ? null : String(row.batchId),
    grade: row.grade == null ? null : String(row.grade),
    pieceWeightGrams: Number(row.pieceWeightGrams),
    pieces: Number(row.pieces),
    weightGrams: Number(row.weightGrams),
  }));
}

function cellFromRow(row: Row): CellBalance {
  const aggregate = { packages: Number(row.aggPackages ?? 0), weightGrams: decimalSumToGrams(row.aggTonnes ?? '0.0000') };
  const bucket = { pieces: Number(row.bucketPieces ?? 0), weightGrams: Number(row.bucketGrams ?? 0) };
  return {
    warehouseCode: String(row.warehouseCode),
    ownerCode: String(row.ownerCode),
    productCode: String(row.productCode),
    aggregate,
    bucket,
    total: { packages: aggregate.packages + bucket.pieces, weightGrams: aggregate.weightGrams + bucket.weightGrams },
    ...(row.sourceRow === undefined ? {} : { sourceRow: row.sourceRow }),
  };
}

/**
 * 统一单元读模型：当前余额或按业务日期回归的余额。
 * `at` 缺省读当前 stock_aggregate + 实桶；`at.businessDate` 读 stock_journal 的 effective_date<= 该日。
 */
export async function cellBalances(db: Database, filter: CellFilter = {}, at?: CellBalanceAt): Promise<CellBalance[]> {
  const parts: Predicate = { sql: '', values: [] };
  whereCodes('j.warehouse_code', filter.warehouseCodes, parts);
  whereCodes('j.owner_code', filter.ownerCodes, parts);
  whereCodes('j.product_code', filter.productCodes, parts);
  if (at) {
    const layered = await stockJournalLayersReady(db);
    const eligible = filter.eligibleOnly === true || filter.source === 'erp-product';
    if (filter.source === 'erp-product') parts.sql += " AND p.source_kind='erp-product'";
    const packages = layered
      ? "CASE WHEN j.inventory_layer='bucket' THEN 0 ELSE j.packages_delta END"
      : 'j.packages_delta';
    const tonnes = layered
      ? "CASE WHEN j.inventory_layer='bucket' THEN 0 ELSE j.tonnes_delta END"
      : 'j.tonnes_delta';
    const pieces = layered ? "CASE WHEN j.inventory_layer='bucket' THEN j.pieces_delta ELSE 0 END" : '0';
    const grams = layered
      ? "CASE WHEN j.inventory_layer='bucket' THEN j.pieces_delta*j.piece_weight_grams ELSE 0 END"
      : '0';
    const rows = await db.all(
      `SELECT j.warehouse_code AS warehouseCode,j.owner_code AS ownerCode,j.product_code AS productCode,
        SUM(${packages}) AS aggPackages,SUM(${tonnes}) AS aggTonnes,
        SUM(${pieces}) AS bucketPieces,SUM(${grams}) AS bucketGrams
      FROM stock_journal j
      ${eligible ? 'JOIN master_products p ON p.code=j.product_code AND p.inventory_eligible=1' : ''}
      WHERE j.source_del_flag=0 AND j.effective_date<=?${parts.sql}
      GROUP BY j.warehouse_code,j.owner_code,j.product_code
      HAVING aggPackages<>0 OR aggTonnes<>0 OR bucketPieces<>0
      ORDER BY j.warehouse_code,j.owner_code,j.product_code`,
      [at.businessDate, ...parts.values],
    );
    return rows.map(cellFromRow);
  }
  const table = await stockReadTable(db);
  const bucketsReady = await stockBucketsReady(db);
  const eligible = filter.eligibleOnly === true || filter.source === 'erp-product';
  const aggregateParts: Predicate = { sql: '', values: [] };
  whereCodes('s.warehouse_code', filter.warehouseCodes, aggregateParts);
  whereCodes('s.owner_code', filter.ownerCodes, aggregateParts);
  whereCodes('s.product_code', filter.productCodes, aggregateParts);
  const bucketParts: Predicate = { sql: '', values: [] };
  whereCodes('b.warehouse_code', filter.warehouseCodes, bucketParts);
  whereCodes('b.owner_code', filter.ownerCodes, bucketParts);
  whereCodes('p.code', filter.productCodes, bucketParts);
  if (filter.source === 'erp-product') {
    aggregateParts.sql += " AND p.source_kind='erp-product'";
    bucketParts.sql += " AND p.source_kind='erp-product'";
  }
  const aggregate = `SELECT s.warehouse_code,s.owner_code,s.product_code,
      s.packages AS agg_packages,s.weight_tonnes AS agg_tonnes,0 AS bucket_pieces,0 AS bucket_grams,
      s.source_row_json
    FROM ${table} s
    ${
      eligible || filter.source
        ? `JOIN master_products p ON p.code=s.product_code${eligible ? ' AND p.inventory_eligible=1' : ''}`
        : ''
    }
    WHERE s.source_del_flag=0${aggregateParts.sql}`;
  const bucket = bucketsReady
    ? ` UNION ALL SELECT b.warehouse_code,b.owner_code,p.code,
        0 AS agg_packages,CAST(0 AS DECIMAL(12,4)) AS agg_tonnes,b.pieces AS bucket_pieces,
        b.pieces*b.piece_weight_grams AS bucket_grams,NULL AS source_row_json
      FROM stock_buckets b JOIN master_products p ON p.id=b.product_id
      WHERE b.is_shadow=0 AND b.pieces>0${eligible ? ' AND p.inventory_eligible=1' : ''}${bucketParts.sql}`
    : '';
  const values = [...aggregateParts.values, ...(bucketsReady ? bucketParts.values : [])];
  const rows = await db.all(
    `SELECT m.warehouse_code AS warehouseCode,m.owner_code AS ownerCode,m.product_code AS productCode,
      SUM(m.agg_packages) AS aggPackages,SUM(m.agg_tonnes) AS aggTonnes,
      SUM(m.bucket_pieces) AS bucketPieces,SUM(m.bucket_grams) AS bucketGrams,
      MAX(m.source_row_json) AS sourceRow
    FROM (${aggregate}${bucket}) m
    GROUP BY m.warehouse_code,m.owner_code,m.product_code
    ORDER BY m.warehouse_code,m.owner_code,m.product_code`,
    values,
  );
  return rows.map(cellFromRow);
}

export function totalPackages(cell: Pick<CellBalance, 'aggregate' | 'bucket'>): number {
  return cell.aggregate.packages + cell.bucket.pieces;
}
export function totalWeightGrams(cell: Pick<CellBalance, 'aggregate' | 'bucket'>): number {
  return cell.aggregate.weightGrams + cell.bucket.weightGrams;
}
export function totalTonnes(cell: Pick<CellBalance, 'aggregate' | 'bucket'>): string {
  return gramsToDecimal(totalWeightGrams(cell));
}

function pendingKey(key: Pick<StockKey, 'warehouseCode' | 'ownerCode' | 'productCode'>): string {
  return JSON.stringify([key.warehouseCode, key.ownerCode, key.productCode]);
}
const zeroPending = {
  aggregate: { packages: 0, weightGrams: 0 },
  bucket: { pieces: 0, weightGrams: 0 },
};

/**
 * 层内可发 = 层内在库 − 层内待发；只读提示、不预占、允许负数。
 * 单桶 `bucketKey` 只能看桶在库（待发是商品级计划，不能可靠归因到单桶），cell 级请省略 bucketKey。
 */
export async function available(db: Database, key: StockKey, layer: StockLayer, bucketKey?: BucketKey) {
  const pending = (await pendingStock(db, [key])).get(pendingKey(key)) ?? zeroPending;
  if (layer === 'aggregate') {
    const aggregate = await getAggregate(db, key);
    return {
      packages: aggregate.packages - pending.aggregate.packages,
      weightGrams: aggregate.weightGrams - pending.aggregate.weightGrams,
    };
  }
  const buckets = await getBuckets(db, key, { includeEmpty: false });
  const selected = bucketKey
    ? buckets.filter(
        (bucket) =>
          bucket.batchId === (bucketKey.batchId ?? null) &&
          bucket.grade === (bucketKey.grade ?? null) &&
          bucket.pieceWeightGrams === bucketKey.pieceWeightGrams,
      )
    : buckets;
  const pieces = selected.reduce((sum, bucket) => sum + bucket.pieces, 0);
  const weightGrams = selected.reduce((sum, bucket) => sum + bucket.weightGrams, 0);
  return bucketKey
    ? { pieces, weightGrams }
    : { pieces: pieces - pending.bucket.pieces, weightGrams: weightGrams - pending.bucket.weightGrams };
}

/** 按层待发（StockBalance 读侧）：由 `stock/pending.ts` 提供，键为仓库+货主+商品。 */
export { pendingStock as pendingByLayer } from './pending.ts';
export type { PendingLayers } from './pending.ts';
