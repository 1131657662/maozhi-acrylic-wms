import {
  SNAPSHOT_MISSING_TEXT,
  reportSelections,
  stockBucketListSchema,
  type StockBucketList,
  type StockBucketQuery,
  type StockRowScope,
} from '@wms/contracts';
import type { Database, Row } from '../../db/mysql.ts';
import { isoDate } from '../../db/dates.ts';
import { contains, textFilter, type Predicate } from '../web-lists/query.ts';
import { ownerScopeFilter, resolveOwnerScope, type OwnerScope } from '../master-data/owner-filter.ts';
import { p3_0eReady } from '../../db/schema-support.ts';
import { applyStockFilters, normalizeStockFilters, type StockFilterInput } from '../web-lists/stock-filters.ts';

const from = `FROM stock_buckets b
  JOIN master_products p ON p.id=b.product_id
  LEFT JOIN master_warehouses w ON w.code=b.warehouse_code
  LEFT JOIN master_owners o ON o.code=b.owner_code
  LEFT JOIN product_batches pb ON pb.id=b.batch_id
  WHERE b.is_shadow=0 AND p.inventory_eligible=1`;
const fields = (roughReady: boolean) =>
  `b.warehouse_code AS warehouseCode,COALESCE(w.name,b.warehouse_code) AS warehouseName,
  b.owner_code AS ownerCode,COALESCE(o.name,'${SNAPSHOT_MISSING_TEXT}') AS ownerName,
  p.code AS productCode,p.name AS productName,p.model AS productModel,b.batch_id AS batchId,pb.batch_no AS batchNo,
  b.grade AS grade,b.piece_weight_grams AS pieceWeightGrams,b.pieces AS pieces,
  b.pieces*b.piece_weight_grams AS weightGrams,b.last_inbound_at AS lastInboundAt,
  ${roughReady ? 'b.rough_area AS roughArea,b.packaging_trait AS packagingTrait' : 'NULL AS roughArea,NULL AS packagingTrait'}`;
const sortColumns = {
  warehouseCode: 'b.warehouse_code',
  ownerCode: 'b.owner_code',
  productCode: 'p.code',
  batchNo: 'pb.batch_no',
  grade: 'b.grade',
  pieceWeightGrams: 'b.piece_weight_grams',
  pieces: 'b.pieces',
};
const stable = 'b.warehouse_code,b.owner_code,b.product_id,b.batch_key,b.grade_key,b.piece_weight_grams';

/**
 * P25 §3.5：当前行件重明细的精确范围，全部条件下推到同一条 stock_buckets 查询（参数化）。
 * 批号空值只认桶自身 `b.batch_id IS NULL`，不把 LEFT JOIN 缺主档（`pb.batch_no IS NULL`）误算为无批号。
 */
function rowScopeFilter(parts: Predicate, scope: StockRowScope): void {
  parts.sql += ' AND b.warehouse_code=? AND b.owner_code=? AND p.code=?';
  parts.values.push(scope.warehouseCode, scope.ownerCode, scope.productCode);
  if (scope.batchNo === null) parts.sql += ' AND b.batch_id IS NULL';
  else if (scope.batchNo !== undefined) {
    parts.sql += ' AND pb.batch_no=?';
    parts.values.push(scope.batchNo);
  }
  if (scope.grade === null) parts.sql += ' AND b.grade IS NULL';
  else if (scope.grade !== undefined) {
    parts.sql += ' AND b.grade=?';
    parts.values.push(scope.grade);
  }
  if (scope.pieceWeightGrams !== undefined) {
    parts.sql += ' AND b.piece_weight_grams=?';
    parts.values.push(scope.pieceWeightGrams);
  }
}

/** 件重桶筛选：只读实桶（is_shadow=0），默认货主范围只含启用货主，显式编码可查停用货主。 */
export function bucketPredicate(query: StockBucketQuery, owners: OwnerScope): Predicate {
  const parts: Predicate = { sql: '', values: [] };
  textFilter(parts, ['p.code', 'p.name'], query.product ?? '');
  textFilter(parts, ['b.warehouse_code', 'w.name'], query.warehouse ?? '');
  if (query.productCode) {
    parts.sql += ' AND p.code=?';
    parts.values.push(query.productCode);
  }
  const warehouses = reportSelections(query.warehouseCodes);
  if (warehouses.length) {
    parts.sql += ` AND b.warehouse_code IN (${warehouses.map(() => '?').join(',')})`;
    parts.values.push(...warehouses);
  }
  if (query.batchNo) {
    const pattern = contains(query.batchNo);
    parts.sql += ' AND pb.batch_no LIKE ? ESCAPE \'!\'';
    parts.values.push(pattern);
  }
  if (query.grade) {
    parts.sql += ' AND b.grade=?';
    parts.values.push(query.grade);
  }
  if (query.pieceWeightGrams !== undefined) {
    parts.sql += ' AND b.piece_weight_grams=?';
    parts.values.push(query.pieceWeightGrams);
  }
  if (query.hasStock === '1') parts.sql += ' AND b.pieces>0';
  if (query.label) {
    // 按标签找货：批号/等级单框，忽略大小写包含匹配（与小程序综合搜索同口径）。
    const pattern = contains(query.label.toLowerCase());
    parts.sql += " AND (LOWER(COALESCE(pb.batch_no,'')) LIKE ? ESCAPE '!' OR LOWER(COALESCE(b.grade,'')) LIKE ? ESCAPE '!')";
    parts.values.push(pattern, pattern);
  }
  if (query.rowScope) rowScopeFilter(parts, query.rowScope);
  // P25 §3.5：rowScope.ownerCode 本身就是显式货主范围（停用货主也按精确范围查询）；
  // 未另传旧 owner 筛选时不再叠加默认「仅启用货主」范围。旧 owner 参数仍显式下推并与 rowScope 为 AND。
  if (owners !== null || !query.rowScope) ownerScopeFilter(parts, 'b.owner_code', owners);
  return parts;
}

export async function readStockBuckets(db: Database, query: StockBucketQuery): Promise<StockBucketList> {
  return db.transaction(async (tx) => {
    const owners = await resolveOwnerScope(tx, query.owner);
    const roughReady = await p3_0eReady(tx);
    const predicate = bucketPredicate(query, owners);
    const count = await tx.get(`SELECT COUNT(*) AS total ${from}${predicate.sql}`, predicate.values);
    const total = Number(count?.total ?? 0);
    const rows = await tx.all(
      `SELECT ${fields(roughReady)} ${from}${predicate.sql}
      ORDER BY ${sortColumns[query.sortBy]} ${query.direction},${stable} ${query.direction}
      LIMIT ? OFFSET ?`,
      [...predicate.values, query.pageSize, (query.page - 1) * query.pageSize],
    );
    const summary = await stockBucketSummaryRows(tx, predicate);
    const clock = await tx.get('SELECT UTC_TIMESTAMP(3) AS asOf');
    return stockBucketListSchema.parse({
      items: rows.map((row) => bucketItem(row)),
      total,
      page: query.page,
      pageSize: query.pageSize,
      summary,
      asOf: isoDate(clock?.asOf),
    });
  });
}

/** 聚合库存列表的件重桶小计：与桶列表同货源筛选/货主范围，只读实桶。 */
export async function stockBucketSubtotal(
  db: Database,
  query: {
    warehouse?: string;
    product?: string;
    productCode?: string;
    warehouseCodes?: string;
    source?: string;
    productModels?: string[] | undefined;
    externalCode?: string;
    keyword?: string;
    batchNo?: string;
    grade?: string;
    exact?: boolean;
    productList?: string[] | undefined;
    listMode?: 'match' | 'exclude';
    packagesMin?: number | undefined;
    packagesMax?: number | undefined;
    weightGramsMin?: number | undefined;
    weightGramsMax?: number | undefined;
    zeroStock?: boolean | undefined;
    negativeStock?: boolean | undefined;
    lastMovementFrom?: string | undefined;
    lastMovementTo?: string | undefined;
  },
  owners: OwnerScope,
  filter?: StockFilterInput,
): Promise<{ packages: number; weightGrams: number }> {
  const parts: Predicate = { sql: '', values: [] };
  const having: Predicate = { sql: '', values: [] };
  applyStockFilters(
    parts,
    {
      warehouseCode: 'b.warehouse_code',
      warehouseName: 'w.name',
      ownerCode: 'b.owner_code',
      productCode: 'p.code',
      productName: 'p.name',
      productModel: "COALESCE(NULLIF(p.model,''),p.source_model)",
      externalCode: 'p.external_code',
      packages: 'pieces',
      grams: 'weightGrams',
    },
    filter ??
      normalizeStockFilters({
        ...query,
        product: query.product ?? '',
        warehouse: query.warehouse ?? '',
        externalCode: query.externalCode ?? '',
        keyword: query.keyword ?? '',
        batchNo: query.batchNo ?? '',
        grade: query.grade ?? '',
        exact: query.exact === true,
        listMode: query.listMode ?? 'match',
      }),
    having,
  );
  if (query.productCode) {
    parts.sql += ' AND p.code=?';
    parts.values.push(query.productCode);
  }
  const warehouses = reportSelections(query.warehouseCodes);
  if (warehouses.length) {
    parts.sql += ` AND b.warehouse_code IN (${warehouses.map(() => '?').join(',')})`;
    parts.values.push(...warehouses);
  }
  if (query.source) parts.sql += " AND p.source_kind='erp-product'";
  ownerScopeFilter(parts, 'b.owner_code', owners);
  const summary = await stockBucketSummaryRows(db, parts, having);
  return { packages: summary.pieces, weightGrams: summary.weightGrams };
}

async function stockBucketSummaryRows(db: Database, predicate: Predicate, having: Predicate = { sql: '', values: [] }) {
  const row = await db.get(
    `SELECT COALESCE(SUM(b.pieces),0) AS pieces,
    COALESCE(SUM(b.pieces*b.piece_weight_grams),0) AS weightGrams
    ${from}${predicate.sql}${having.values.length ? ` HAVING 1=1${having.sql}` : ''}`,
    [...predicate.values, ...having.values],
  );
  return { pieces: Number(row?.pieces ?? 0), weightGrams: Number(row?.weightGrams ?? 0) };
}

function bucketItem(row: Row) {
  return {
    id: JSON.stringify([
      String(row.warehouseCode),
      String(row.ownerCode),
      String(row.productCode),
      row.batchId == null ? null : String(row.batchId),
      row.grade == null ? null : String(row.grade),
      Number(row.pieceWeightGrams),
    ]),
    warehouseCode: String(row.warehouseCode),
    warehouseName: String(row.warehouseName),
    ownerCode: String(row.ownerCode),
    ownerName: String(row.ownerName),
    productCode: String(row.productCode),
    productName: String(row.productName),
    productModel: row.productModel == null ? null : String(row.productModel),
    batchId: row.batchId == null ? null : String(row.batchId),
    batchNo: row.batchNo == null ? null : String(row.batchNo),
    grade: row.grade == null ? null : String(row.grade),
    pieceWeightGrams: Number(row.pieceWeightGrams),
    pieces: Number(row.pieces),
    weightGrams: Number(row.weightGrams),
    lastInboundAt: row.lastInboundAt == null ? null : isoDate(row.lastInboundAt),
    roughArea: row.roughArea == null ? null : String(row.roughArea),
    packagingTrait: row.packagingTrait == null ? null : String(row.packagingTrait),
  };
}
