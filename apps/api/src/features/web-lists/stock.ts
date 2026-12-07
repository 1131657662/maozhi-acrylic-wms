import {
  webStockListSchema,
  reportSelections,
  SNAPSHOT_MISSING_TEXT,
  type WebStockQuery,
  type WebStockRow,
} from '@wms/contracts';
import type { Database, Row } from '../../db/mysql.ts';
import { hash } from '../../shared/hash.ts';
import { isoDate } from '../../db/dates.ts';
import { reportUnclassifiedStock } from '../stock/source-diagnostics.ts';
import { pendingByLayer, type PendingLayers } from '../stock/balance.ts';
import { pendingExportStock } from '../web-exports/pending-stock.ts';
import { agingStock, type AgingCell } from '../stock/aging.ts';
import { cellBalanceSource } from '../stock/balance.ts';
import { stockBucketSubtotal } from '../stock/buckets.ts';
import { p3_0eReady, stockBucketsReady, stockReadTable } from '../../db/schema-support.ts';
import { aggregateGrams, pageResult, readPage, textFilter, type ListReadQuery, type Predicate } from './query.ts';
import { ownerScopeFilter, resolveOwnerScope, type OwnerScope } from '../master-data/owner-filter.ts';

const fields = (roughReady: boolean) =>
  `s.warehouse_code AS warehouseCode,COALESCE(w.name,s.warehouse_code) AS warehouseName,
  s.owner_code AS ownerCode,COALESCE(o.name,'${SNAPSHOT_MISSING_TEXT}') AS ownerName,
  s.product_code AS productCode,p.name AS productName,p.source_kind AS sourceKind,s.packages,s.weight_tonnes,
  ${roughReady ? 's.rough_area AS roughArea,s.packaging_trait AS packagingTrait,' : ''}s.source_row_json`;
const sortColumns = {
  warehouseCode: 's.warehouse_code',
  productCode: 's.product_code',
  productName: 'p.name',
  packages: 's.packages',
  weightGrams: 's.weight_tonnes',
};
export function stockPredicate(
  table: string,
  query: Omit<WebStockQuery, 'pageSize'> & { pageSize: number },
  owners: OwnerScope,
) {
  const parts = {
    sql: `FROM ${table} s JOIN master_products p ON p.code=s.product_code
    LEFT JOIN master_warehouses w ON w.code=s.warehouse_code
    LEFT JOIN master_owners o ON o.code=s.owner_code
    WHERE s.source_del_flag=0 AND p.inventory_eligible=1${query.source ? " AND p.source_kind='erp-product'" : ''}`,
    values: [] as string[],
  };
  textFilter(parts, ['s.product_code', 'p.name'], query.product);
  textFilter(parts, ['s.warehouse_code', 'w.name'], query.warehouse);
  ownerScopeFilter(parts, 's.owner_code', owners);
  const warehouses = reportSelections(query.warehouseCodes);
  if (warehouses.length) {
    parts.sql += ` AND s.warehouse_code IN (${warehouses.map(() => '?').join(',')})`;
    parts.values.push(...warehouses);
  }
  if (query.productCode) {
    parts.sql += ' AND s.product_code=?';
    parts.values.push(query.productCode);
  }
  return parts;
}
export async function listWebStock(db: Database, query: ListReadQuery<WebStockQuery>) {
  if (!query.exportSnapshot) await reportUnclassifiedStock(db);
  return db.transaction(async (tx) => {
    const owners = await resolveOwnerScope(tx, query.owner);
    const bucketsReady = await stockBucketsReady(tx);
    const roughReady = await p3_0eReady(tx);
    const table = await stockReadTable(tx);
    // P3-3b2b-2：默认「全部层」合并视图；layer=aggregate 保留改造前聚合层单层列表。
    const allLayers = query.layer !== 'aggregate';
    const bucketOnly = query.layer === 'bucket';
    const aggregatePredicate = stockPredicate(table, query, owners);
    const page = bucketOnly
      ? await bucketPage(tx, query, owners)
      : allLayers
      ? await readPage(
          tx,
          await cellBalanceSource(tx, query, owners, {
            bucketsReady,
            roughReady,
            sort: { sortBy: query.sortBy, direction: query.direction },
          }),
          query,
        )
      : await readPage(
          tx,
          {
            fields: fields(roughReady),
            predicate: aggregatePredicate,
            keys: [sortColumns[query.sortBy], 's.warehouse_code', 's.product_code'],
            order: `${sortColumns[query.sortBy]} ${query.direction},s.warehouse_code ${query.direction},s.product_code ${query.direction}`,
          },
          query,
        );
    const subtotal =
      query.exportSnapshot?.subtotal ??
      (bucketOnly ? { packages: 0, weightGrams: 0 } : await stockSubtotal(tx, aggregatePredicate));
    // 件重桶独立一层，只读实桶；页面按层展示，聚合小计不能把它算进来。
    const bucketSubtotal = bucketsReady
      ? await stockBucketSubtotal(tx, query, owners)
      : { packages: 0, weightGrams: 0 };
    const clock = await tx.get('SELECT UTC_TIMESTAMP(3) AS asOf');
    const asOf = isoDate(clock?.asOf);
    const items = await stockItems(tx, page.rows, { query, asOf, allLayers, bucketOnly });
    const result = {
      ...pageResult(items, page.total, query),
      source: (query.scope ?? query.source)!,
      subtotal,
      bucketSubtotal,
    };
    const watermark = hash(JSON.stringify(result));
    return webStockListSchema.parse({ ...result, viewToken: watermark, watermark, asOf });
  });
}
interface StockItemRow {
  warehouseCode: string;
  warehouseName: string;
  ownerCode: string;
  ownerName: string;
  productCode: string;
  productName: string;
  sourceKind: string;
  aggregate: { packages: number; weightGrams: number };
  bucket: { pieces: number; weightGrams: number };
  total: { packages: number; weightGrams: number };
  roughArea: string | null;
  packagingTrait: string | null;
  sourceRow?: unknown;
}
function normalizeItem(row: Row, allLayers: boolean): StockItemRow {
  const aggregate = allLayers
      ? { packages: Number(row.aggPackages ?? 0), weightGrams: aggregateGrams(row.aggTonnes ?? '0.0000') }
      : { packages: Number(row.packages), weightGrams: aggregateGrams(row.weight_tonnes) },
    bucket = allLayers
      ? { pieces: Number(row.bucketPieces ?? 0), weightGrams: Number(row.bucketGrams ?? 0) }
      : { pieces: 0, weightGrams: 0 };
  return {
    warehouseCode: String(row.warehouseCode),
    warehouseName: String(row.warehouseName),
    ownerCode: String(row.ownerCode),
    ownerName: String(row.ownerName),
    productCode: String(row.productCode),
    productName: String(row.productName),
    sourceKind: String(row.sourceKind),
    aggregate,
    bucket,
    total: {
      packages: aggregate.packages + bucket.pieces,
      weightGrams: aggregate.weightGrams + bucket.weightGrams,
    },
    roughArea: row.roughArea == null ? null : String(row.roughArea),
    packagingTrait: row.packagingTrait == null ? null : String(row.packagingTrait),
    sourceRow: row.sourceRow ?? row.source_row_json,
  };
}
function layeredPending(pending: PendingLayers | undefined) {
  return pending ?? { aggregate: { packages: 0, weightGrams: 0 }, bucket: { pieces: 0, weightGrams: 0 } };
}
function difference(onHand: { packages: number; weightGrams: number }, pending: { packages: number; weightGrams: number }) {
  return { packages: onHand.packages - pending.packages, weightGrams: onHand.weightGrams - pending.weightGrams };
}
async function stockItems(
  db: Database,
  rows: Row[],
  context: { query: ListReadQuery<WebStockQuery>; asOf: string; allLayers: boolean; bucketOnly?: boolean },
) {
  const { query, asOf, allLayers, bucketOnly = false } = context;
  const items = rows.map((row) => normalizeItem(row, allLayers));
  const keys = items.map((item) => ({
    warehouseCode: item.warehouseCode,
    ownerCode: item.ownerCode,
    productCode: item.productCode,
  }));
  const balances = await (query.exportKeyset ? pendingExportStock(db, keys) : pendingByLayer(db, keys));
  const agingCells: AgingCell[] = items.map((item) => ({
    warehouseCode: item.warehouseCode,
    productCode: item.productCode,
    aggregate: { packages: item.aggregate.packages, grams: item.aggregate.weightGrams },
    sourceRow: item.sourceRow,
  }));
    const ages = await agingStock(db, agingCells, asOf, allLayers);
  return items.map((item) => {
    const id = JSON.stringify([item.warehouseCode, item.productCode]);
    const pending = layeredPending(
      balances.get(JSON.stringify([item.warehouseCode, item.ownerCode, item.productCode])),
    );
    const bucket = allLayers ? item.bucket : { pieces: 0, weightGrams: 0 };
    const aggregateOnHand = item.aggregate;
    const aggregatePending = bucketOnly ? { packages: 0, weightGrams: 0 } : pending.aggregate;
    const bucketPending = allLayers ? pending.bucket : { pieces: 0, weightGrams: 0 };
    const totalOnHand = allLayers
      ? { packages: aggregateOnHand.packages + bucket.pieces, weightGrams: aggregateOnHand.weightGrams + bucket.weightGrams }
      : aggregateOnHand;
    const totalPending = allLayers
      ? { packages: aggregatePending.packages + bucketPending.pieces, weightGrams: aggregatePending.weightGrams + bucketPending.weightGrams }
      : aggregatePending;
    const bucketOnHand = { pieces: bucket.pieces, weightGrams: bucket.weightGrams };
    const bucketPendingQuantity = { pieces: bucketPending.pieces, weightGrams: bucketPending.weightGrams };
    return {
      id,
      source: (query.scope ?? query.source)!,
      sourceKind: item.sourceKind,
      warehouseCode: item.warehouseCode,
      warehouseName: item.warehouseName,
      ownerCode: item.ownerCode,
      ownerName: item.ownerName,
      productCode: item.productCode,
      productName: item.productName,
      packages: totalOnHand.packages,
      weightGrams: totalOnHand.weightGrams,
      onHand: totalOnHand,
      bucket: bucketOnHand,
      total: totalOnHand,
      pending: totalPending,
      available: difference(totalOnHand, totalPending),
      roughArea: item.roughArea,
      packagingTrait: item.packagingTrait,
      layers: {
        aggregate: {
          onHand: aggregateOnHand,
          pending: aggregatePending,
          available: difference(aggregateOnHand, aggregatePending),
        },
        bucket: {
          onHand: bucketOnHand,
          pending: bucketPendingQuantity,
          available: {
            pieces: bucketOnHand.pieces - bucketPendingQuantity.pieces,
            weightGrams: bucketOnHand.weightGrams - bucketPendingQuantity.weightGrams,
          },
        },
      },
      ...(ages.get(id) ?? { agingBuckets: [0, 0, 0, 0, 0] as [number, number, number, number, number], unagingGrams: 0 }),
    } satisfies WebStockRow;
  });
}

/**
 * P5-3 `layer=bucket`：只列实桶层（按仓库+货主+商品聚合件数与折吨），
 * 聚合层与聚合待发在响应中固定为 0，避免把两层混成一列。
 */
async function bucketPage(
  db: Database,
  query: ListReadQuery<WebStockQuery>,
  owners: OwnerScope,
) {
  const predicate = bucketPredicate(query, owners);
  const total = Number(
    (
      await db.get(`SELECT COUNT(*) AS total FROM (SELECT 1 ${predicate.sql}) grouped`, predicate.values)
    )?.total ?? 0,
  );
  const sort = {
    warehouseCode: 's.warehouse_code',
    productCode: 'p.code',
    productName: 'p.name',
    packages: 'bucketPieces',
    weightGrams: 'bucketGrams',
  }[query.sortBy];
  return readPage(
    db,
    {
      fields: `s.warehouse_code AS warehouseCode,COALESCE(w.name,s.warehouse_code) AS warehouseName,
        s.owner_code AS ownerCode,COALESCE(o.name,'${SNAPSHOT_MISSING_TEXT}') AS ownerName,
        p.code AS productCode,p.name AS productName,p.source_kind AS sourceKind,
        0 AS aggPackages,'0.0000' AS aggTonnes,
        SUM(s.pieces) AS bucketPieces,SUM(s.pieces*s.piece_weight_grams) AS bucketGrams`,
      predicate,
      keys: ['s.warehouse_code', 's.owner_code', 'p.id'],
      order: `${sort} ${query.direction},s.warehouse_code ${query.direction},s.owner_code ${query.direction},p.code ${query.direction}`,
    },
    { ...query, knownTotal: total, exportKeyset: undefined },
  );
}

function bucketPredicate(query: ListReadQuery<WebStockQuery>, owners: OwnerScope) {
  const parts = {
    sql: `FROM stock_buckets s JOIN master_products p ON p.id=s.product_id
    LEFT JOIN master_warehouses w ON w.code=s.warehouse_code
    LEFT JOIN master_owners o ON o.code=s.owner_code
    WHERE s.is_shadow=0 AND s.pieces>0 AND p.inventory_eligible=1${query.source ? " AND p.source_kind='erp-product'" : ''}`,
    values: [] as string[],
  };
  textFilter(parts, ['p.code', 'p.name'], query.product);
  textFilter(parts, ['s.warehouse_code', 'w.name'], query.warehouse);
  ownerScopeFilter(parts, 's.owner_code', owners);
  const warehouses = reportSelections(query.warehouseCodes);
  if (warehouses.length) {
    parts.sql += ` AND s.warehouse_code IN (${warehouses.map(() => '?').join(',')})`;
    parts.values.push(...warehouses);
  }
  if (query.productCode) {
    parts.sql += ' AND p.code=?';
    parts.values.push(query.productCode);
  }
  parts.sql += ' GROUP BY s.warehouse_code,s.owner_code,p.id,p.code,p.name,p.source_kind,w.name,o.name';
  return parts;
}
async function stockSubtotal(db: Database, predicate: Predicate) {
  const sum = await db.get(
    `SELECT COALESCE(SUM(s.packages),0) AS packages,
    COALESCE(SUM(s.weight_tonnes),0.0000) AS tonnes ${predicate.sql}`,
    predicate.values,
  );
  return { packages: Number(sum?.packages ?? 0), weightGrams: aggregateGrams(sum?.tonnes ?? '0.0000') };
}
