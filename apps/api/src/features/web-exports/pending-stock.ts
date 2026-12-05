import type { WebStockRow } from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { pendingStockSql } from '../stock/pending-query.ts';
import { pendingLayers, type PendingLayers } from '../stock/pending.ts';

// The extra product bound is implied by the warehouse/product pairs. It lets
// MySQL seek outbound_product_fk instead of rescanning every open order per batch.
export async function pendingExportStock(
  db: Database,
  keys: Pick<WebStockRow, 'warehouseCode' | 'ownerCode' | 'productCode'>[],
): Promise<Map<string, PendingLayers>> {
  if (!keys.length) return new Map();
  const products = [...new Set(keys.map((key) => key.productCode))];
  const rows = await db.all(pendingStockSql(keys.length, products.length), [
    ...products,
    ...keys.flatMap((key) => [key.warehouseCode, key.ownerCode, key.productCode]),
  ]);
  return new Map(
    rows.map((row) => [JSON.stringify([row.warehouseCode, row.ownerCode, row.productCode]), pendingLayers(row)]),
  );
}
