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
}

export interface StockSort {
  sortBy: 'warehouseCode' | 'productCode' | 'productName' | 'packages' | 'weightGrams';
  direction: 'asc' | 'desc';
}

/** 全部层合并关系的展示字段（聚合层/件重桶层/合计三层分开返回，页面不得只取合计）。 */
export function cellFields(roughReady: boolean) {
  return `m.warehouse_code AS warehouseCode,m.owner_code AS ownerCode,m.product_code AS productCode,
  COALESCE(w.name,m.warehouse_code) AS warehouseName,COALESCE(o.name,'${SNAPSHOT_MISSING_TEXT}') AS ownerName,
  p.name AS productName,p.source_kind AS sourceKind,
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

function stockBranch(roughReady: boolean): string {
  return `SELECT s.warehouse_code AS warehouse_code,s.owner_code AS owner_code,s.product_code AS product_code,
    s.packages AS agg_packages,s.weight_tonnes AS agg_tonnes,
    0 AS bucket_pieces,0 AS bucket_grams,
    ${roughReady ? 's.rough_area AS rough_area,s.packaging_trait AS packaging_trait,' : ''}
    s.source_row_json AS source_row_json
    FROM stock s WHERE s.source_del_flag=0`;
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
function mergedFrom(bucketsReady: boolean, roughReady: boolean): string {
  return `FROM (
    SELECT unioned.warehouse_code,unioned.owner_code,unioned.product_code,
      SUM(unioned.agg_packages) AS agg_packages,SUM(unioned.agg_tonnes) AS agg_tonnes,
      SUM(unioned.bucket_pieces) AS bucket_pieces,SUM(unioned.bucket_grams) AS bucket_grams,
      SUM(unioned.agg_packages)+SUM(unioned.bucket_pieces) AS packages,
      SUM(unioned.agg_tonnes)+CAST(SUM(unioned.bucket_grams) AS DECIMAL(18,4))/1000000 AS tonnes,
      ${roughReady ? 'MAX(unioned.rough_area) AS rough_area,MAX(unioned.packaging_trait) AS packaging_trait,' : ''}
      MAX(unioned.source_row_json) AS source_row_json
    FROM (${stockBranch(roughReady)}${bucketsReady ? ` UNION ALL ${bucketBranch(roughReady)}` : ''}) unioned
    GROUP BY unioned.warehouse_code,unioned.owner_code,unioned.product_code
  ) m
  JOIN master_products p ON p.code=m.product_code AND p.inventory_eligible=1
  LEFT JOIN master_warehouses w ON w.code=m.warehouse_code
  LEFT JOIN master_owners o ON o.code=m.owner_code`;
}

function cellPredicate(query: StockCellFilter, owners: OwnerScope, bucketsReady: boolean, roughReady: boolean): Predicate {
  const parts: Predicate = { sql: `${mergedFrom(bucketsReady, roughReady)} WHERE 1=1`, values: [] };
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
  options: { bucketsReady: boolean; roughReady: boolean; sort: StockSort },
) {
  const sortColumn = sortColumns[options.sort.sortBy];
  return {
    fields: cellFields(options.roughReady),
    predicate: cellPredicate(query, owners, options.bucketsReady, options.roughReady),
    order: `${sortColumn} ${options.sort.direction},m.warehouse_code ${options.sort.direction},m.product_code ${options.sort.direction}`,
    keys: [sortColumn, 'm.warehouse_code', 'm.product_code'],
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

/** 按层待发（StockBalance 读侧）：由 `stock/pending.ts` 提供，按出库行 `measure_mode` 拆层。 */
export { pendingStock as pendingByLayer } from './pending.ts';
export type { PendingLayers } from './pending.ts';
