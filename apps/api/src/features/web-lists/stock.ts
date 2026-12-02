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
import { pendingStock } from '../stock/pending.ts';
import { pendingExportStock } from '../web-exports/pending-stock.ts';
import { agingStock } from '../stock/aging.ts';
import { stockBucketSubtotal } from '../stock/buckets.ts';
import { stockBucketsReady } from '../../db/schema-support.ts';
import { aggregateGrams, pageResult, readPage, textFilter, type ListReadQuery, type Predicate } from './query.ts';
import { ownerScopeFilter, resolveOwnerScope, type OwnerScope } from '../master-data/owner-filter.ts';

const fields = `s.warehouse_code AS warehouseCode,COALESCE(w.name,s.warehouse_code) AS warehouseName,
  s.owner_code AS ownerCode,COALESCE(o.name,'${SNAPSHOT_MISSING_TEXT}') AS ownerName,
  s.product_code AS productCode,p.name AS productName,p.source_kind AS sourceKind,s.packages,s.weight_tonnes,s.source_row_json`;
const sortColumns = {
  warehouseCode: 's.warehouse_code',
  productCode: 's.product_code',
  productName: 'p.name',
  packages: 's.packages',
  weightGrams: 's.weight_tonnes',
};
export function stockPredicate(query: Omit<WebStockQuery, 'pageSize'> & { pageSize: number }, owners: OwnerScope) {
  const parts = {
    sql: `FROM stock s JOIN master_products p ON p.code=s.product_code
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
    const predicate = stockPredicate(query, owners);
    const orderedIndex =
      query.exportKeyset &&
      (query.sortBy === 'productCode' ? 'stock_product_fk' : query.sortBy === 'warehouseCode' ? 'PRIMARY' : undefined);
    const page = await readPage(
      tx,
      {
        fields,
        predicate: orderedIndex
          ? { ...predicate, sql: predicate.sql.replace('FROM stock s', `FROM stock s FORCE INDEX(${orderedIndex})`) }
          : predicate,
        hint: orderedIndex ? '/*+ JOIN_ORDER(s,p,w) NO_BNL(w) */' : undefined,
        keys: [sortColumns[query.sortBy], 's.warehouse_code', 's.product_code'],
        order: `${sortColumns[query.sortBy]} ${query.direction},s.warehouse_code ${query.direction},s.product_code ${query.direction}`,
      },
      query,
    );
    const subtotal = query.exportSnapshot?.subtotal ?? (await stockSubtotal(tx, predicate));
    // P3-3b1：件重桶独立一层，只读实桶；聚合层小计不能把它算进来，页面按层展示。
    const bucketSubtotal = (await stockBucketsReady(tx))
      ? await stockBucketSubtotal(tx, query, owners)
      : { packages: 0, weightGrams: 0 };
    const clock = await tx.get('SELECT UTC_TIMESTAMP(3) AS asOf');
    const asOf = isoDate(clock?.asOf);
    const items = await stockItems(tx, page.rows, { query, asOf });
    const result = {
      ...pageResult(items, page.total, query),
      source: query.scope ?? query.source,
      subtotal,
      bucketSubtotal,
    };
    const watermark = hash(JSON.stringify(result));
    return webStockListSchema.parse({ ...result, viewToken: watermark, watermark, asOf });
  });
}
async function stockItems(
  db: Database,
  rows: Row[],
  { query, asOf }: { query: ListReadQuery<WebStockQuery>; asOf: string },
) {
  const keys = rows.map((row) => ({ warehouseCode: String(row.warehouseCode), productCode: String(row.productCode) }));
  const balances = await (query.exportKeyset ? pendingExportStock(db, keys) : pendingStock(db, keys));
  const ages = await agingStock(db, rows, asOf);
  return rows.map(({ weight_tonnes, source_row_json: _source, ...row }) => {
    const id = JSON.stringify([row.warehouseCode, row.productCode]);
    const onHand = { packages: Number(row.packages), weightGrams: aggregateGrams(weight_tonnes) };
    const pending: WebStockRow['pending'] = balances.get(id) ?? { packages: 0, weightGrams: 0 };
    return {
      ...row,
      id,
      source: query.scope ?? query.source,
      ...onHand,
      ...ages.get(id),
      onHand,
      pending,
      available: {
        packages: onHand.packages - pending.packages,
        weightGrams: onHand.weightGrams - pending.weightGrams,
      },
    };
  });
}
async function stockSubtotal(db: Database, predicate: Predicate) {
  const sum = await db.get(
    `SELECT COALESCE(SUM(s.packages),0) AS packages,
    COALESCE(SUM(s.weight_tonnes),0.0000) AS tonnes ${predicate.sql}`,
    predicate.values,
  );
  return { packages: Number(sum?.packages ?? 0), weightGrams: aggregateGrams(sum?.tonnes ?? '0.0000') };
}
