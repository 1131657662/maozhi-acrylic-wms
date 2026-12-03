import { SNAPSHOT_MISSING_TEXT, reportSelections } from '@wms/contracts';
import type { Database, Row } from '../../db/mysql.ts';
import { textFilter, type Predicate } from '../web-lists/query.ts';
import { ownerScopeFilter, type OwnerScope } from '../master-data/owner-filter.ts';

/**
 * P3-3b2b-2 只读双层读模型（StockBalance 读侧）。
 *
 * 唯一换算口径：
 * - 聚合层：`stock`（`source_del_flag=0`）或 `inventory_layer='aggregate'` 流水的包/吨；
 * - 件重桶层：`stock_buckets.is_shadow=0` 实桶或 `inventory_layer='bucket'` 流水的件/折吨；
 * - 合计 = 聚合 + 实桶（1 件 = 1 包；吨 = 件数×整数克 ÷ 1e6，DECIMAL(12,4)），影子桶不计。
 * 本模块只读，不提供写入；未应用 044/045 的旧库按聚合层退化。
 */

/** 流水层换算片段：聚合行取包/吨，桶行取件数/折吨；旧库无 045 时只读聚合列。 */
export function journalLayerSums(layered: boolean, alias = 'j') {
  return {
    packages: layered
      ? `SUM(CASE WHEN ${alias}.inventory_layer='bucket' THEN ${alias}.pieces_delta ELSE ${alias}.packages_delta END)`
      : `SUM(${alias}.packages_delta)`,
    tonnes: layered
      ? `SUM(CASE WHEN ${alias}.inventory_layer='bucket' THEN ROUND(${alias}.pieces_delta*${alias}.piece_weight_grams/1000000,4) ELSE ${alias}.tonnes_delta END)`
      : `SUM(${alias}.tonnes_delta)`,
  };
}

export interface StockCellFilter {
  source?: string | undefined;
  scope?: string | undefined;
  product?: string;
  warehouse?: string;
  productCode?: string;
  warehouseCodes?: string;
}

export interface StockSort {
  sortBy: 'warehouseCode' | 'productCode' | 'productName' | 'packages' | 'weightGrams';
  direction: 'asc' | 'desc';
}

/** 全部层合并关系的展示字段（聚合层/件重桶层/合计三层分开返回，页面不得只取合计）。 */
export const cellFields = `m.warehouse_code AS warehouseCode,m.owner_code AS ownerCode,m.product_code AS productCode,
  COALESCE(w.name,m.warehouse_code) AS warehouseName,COALESCE(o.name,'${SNAPSHOT_MISSING_TEXT}') AS ownerName,
  p.name AS productName,p.source_kind AS sourceKind,
  m.agg_packages AS aggPackages,m.agg_tonnes AS aggTonnes,
  m.bucket_pieces AS bucketPieces,m.bucket_grams AS bucketGrams,
  m.packages AS totalPackages,m.tonnes AS totalTonnes`;
const sortColumns: Record<StockSort['sortBy'], string> = {
  warehouseCode: 'm.warehouse_code',
  productCode: 'm.product_code',
  productName: 'p.name',
  packages: 'm.packages',
  weightGrams: 'm.tonnes',
};

function stockBranch(): string {
  return `SELECT s.warehouse_code AS warehouse_code,s.owner_code AS owner_code,s.product_code AS product_code,
    s.packages AS agg_packages,s.weight_tonnes AS agg_tonnes,
    0 AS bucket_pieces,0 AS bucket_grams
    FROM stock s WHERE s.source_del_flag=0`;
}
function bucketBranch(): string {
  return `SELECT b.warehouse_code AS warehouse_code,b.owner_code AS owner_code,p.code AS product_code,
    0 AS agg_packages,CAST(0 AS DECIMAL(12,4)) AS agg_tonnes,
    b.pieces AS bucket_pieces,b.pieces*b.piece_weight_grams AS bucket_grams
    FROM stock_buckets b JOIN master_products p ON p.id=b.product_id
    WHERE b.is_shadow=0 AND b.pieces>0`;
}
function mergedFrom(bucketsReady: boolean): string {
  return `FROM (
    SELECT unioned.warehouse_code,unioned.owner_code,unioned.product_code,
      SUM(unioned.agg_packages) AS agg_packages,SUM(unioned.agg_tonnes) AS agg_tonnes,
      SUM(unioned.bucket_pieces) AS bucket_pieces,SUM(unioned.bucket_grams) AS bucket_grams,
      SUM(unioned.agg_packages)+SUM(unioned.bucket_pieces) AS packages,
      SUM(unioned.agg_tonnes)+CAST(SUM(unioned.bucket_grams) AS DECIMAL(18,4))/1000000 AS tonnes
    FROM (${stockBranch()}${bucketsReady ? ` UNION ALL ${bucketBranch()}` : ''}) unioned
    GROUP BY unioned.warehouse_code,unioned.owner_code,unioned.product_code
  ) m
  JOIN master_products p ON p.code=m.product_code AND p.inventory_eligible=1
  LEFT JOIN master_warehouses w ON w.code=m.warehouse_code
  LEFT JOIN master_owners o ON o.code=m.owner_code`;
}

function cellPredicate(query: StockCellFilter, owners: OwnerScope, bucketsReady: boolean): Predicate {
  const parts: Predicate = { sql: `${mergedFrom(bucketsReady)} WHERE 1=1`, values: [] };
  if (query.source) parts.sql += " AND p.source_kind='erp-product'";
  textFilter(parts, ['m.product_code', 'p.name'], query.product ?? '');
  textFilter(parts, ['m.warehouse_code', 'w.name'], query.warehouse ?? '');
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
export function cellBalanceSource(
  query: StockCellFilter,
  owners: OwnerScope,
  options: { bucketsReady: boolean; sort: StockSort },
) {
  const sortColumn = sortColumns[options.sort.sortBy];
  return {
    fields: cellFields,
    predicate: cellPredicate(query, owners, options.bucketsReady),
    order: `${sortColumn} ${options.sort.direction},m.warehouse_code ${options.sort.direction},m.product_code ${options.sort.direction}`,
    keys: [sortColumn, 'm.warehouse_code', 'm.product_code'],
  };
}

/** 全部层小计（与合并列表同筛选）：返回聚合层/件重桶层/合计三层，页面不得只显示合计。 */
export async function cellSubtotal(
  db: Database,
  query: StockCellFilter,
  owners: OwnerScope,
  bucketsReady: boolean,
) {
  const predicate = cellPredicate(query, owners, bucketsReady);
  const row = await db.get(
    `SELECT COALESCE(SUM(m.agg_packages),0) AS aggPackages,COALESCE(SUM(m.agg_tonnes),0.0000) AS aggTonnes,
      COALESCE(SUM(m.bucket_pieces),0) AS bucketPieces,COALESCE(SUM(m.bucket_grams),0) AS bucketGrams
    ${predicate.sql}`,
    predicate.values,
  );
  return {
    aggregate: { packages: Number(row?.aggPackages ?? 0), tonnes: String(row?.aggTonnes ?? '0.0000') },
    bucket: { pieces: Number(row?.bucketPieces ?? 0), weightGrams: Number(row?.bucketGrams ?? 0) },
  };
}

/** 当前单元格的实桶余额（按完整桶键，NULL 安全）；供库存页库龄逐层核对。 */
export async function bucketKeyBalances(
  db: Database,
  keys: { warehouseCode: string; productCode: string }[],
): Promise<Map<string, Row[]>> {
  const result = new Map<string, Row[]>();
  if (!keys.length) return result;
  const rows = await db.all(
    `SELECT b.warehouse_code AS warehouseCode,p.code AS productCode,b.product_id AS productId,
      b.batch_id AS batchId,b.grade AS grade,b.piece_weight_grams AS pieceWeightGrams,b.pieces AS pieces
    FROM stock_buckets b JOIN master_products p ON p.id=b.product_id
    WHERE b.is_shadow=0 AND (b.warehouse_code,p.code) IN (${keys.map(() => '(?,?)').join(',')})`,
    keys.flatMap((key) => [key.warehouseCode, key.productCode]),
  );
  for (const row of rows) {
    const key = JSON.stringify([row.warehouseCode, row.productCode]);
    const group = result.get(key) ?? [];
    group.push(row);
    result.set(key, group);
  }
  return result;
}
