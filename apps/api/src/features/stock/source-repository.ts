import type { StockSource } from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { journalFields, journalOperationJoin } from './journal-row.ts';

// Legacy source filters retain their exact provenance subset; inventory scope uses explicit eligibility.
const sourceExpression =
  "CASE WHEN p.source_kind IN ('erp-product','sku-spec') THEN p.source_kind ELSE 'unclassified' END";
const filter = (source: StockSource) =>
  source === 'inventory' ? 'p.inventory_eligible=1' : `${sourceExpression}=?`;
const stockSelect = (source: StockSource) => `SELECT s.warehouse_code,s.product_code,p.name AS product_name,p.source_kind,
  ${source === 'inventory' ? "'inventory'" : sourceExpression} AS source,s.packages,s.weight_tonnes
  FROM stock s LEFT JOIN master_products p ON p.code=s.product_code
  WHERE s.source_del_flag=0 AND ${filter(source)}`;
const bucketSelect = (source: StockSource) => `SELECT b.warehouse_code,p.code AS product_code,p.name AS product_name,
  p.source_kind,${source === 'inventory' ? "'inventory'" : sourceExpression} AS source,SUM(b.pieces) AS packages,
  CAST(SUM(b.pieces*b.piece_weight_grams)/1000000 AS DECIMAL(12,4)) AS weight_tonnes
  FROM stock_buckets b JOIN master_products p ON p.id=b.product_id
  WHERE b.is_shadow=0 AND ${filter(source)}
  GROUP BY b.warehouse_code,p.code,p.name,p.source_kind`;
const combined = (source: StockSource) =>
  `FROM (${stockSelect(source)} UNION ALL ${bucketSelect(source)}) x`;
const sourceParams = (source: StockSource) => (source === 'inventory' ? [] : [source, source]);

export async function sourceStockRows(db: Database, source: StockSource) {
  return db.all(
    `SELECT warehouse_code,product_code,MAX(product_name) AS product_name,MAX(source_kind) AS source_kind,source,
    SUM(packages) AS packages,SUM(weight_tonnes) AS weight_tonnes ${combined(source)}
    GROUP BY warehouse_code,product_code,source,source_kind
    ORDER BY warehouse_code,product_code`,
    sourceParams(source),
  );
}
export async function sourceStockSubtotal(db: Database, source: StockSource) {
  if (source === 'unclassified') return null;
  return db.get(
    `SELECT COALESCE(SUM(packages),0) AS packages,
    COALESCE(SUM(weight_tonnes),0) AS weight_tonnes ${combined(source)}`,
    sourceParams(source),
  );
}
export async function unclassifiedStockCount(db: Database): Promise<number> {
  const row = await db.get(
    `SELECT COUNT(*) AS stock_rows FROM stock s LEFT JOIN master_products p ON p.code=s.product_code WHERE s.source_del_flag=0 AND (p.code IS NULL OR (p.inventory_eligible=0 AND p.source_kind<>'sku-spec'))`,
  );
  return Number(row?.stock_rows ?? 0);
}
export async function sourceJournalRows(db: Database, source: StockSource, limit: number) {
  return db.all(
    `SELECT ${journalFields},${source === 'inventory' ? "'inventory'" : sourceExpression} AS source
    FROM stock_journal j ${journalOperationJoin} LEFT JOIN master_products p ON p.code=j.product_code
    WHERE j.source_del_flag=0 AND ${source === 'inventory' ? 'p.inventory_eligible=1' : `${sourceExpression}=?`} ORDER BY j.id DESC LIMIT ?`,
    source === 'inventory' ? [limit] : [source, limit],
  );
}
