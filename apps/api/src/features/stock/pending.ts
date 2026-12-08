import type { WebStockRow } from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { pendingStockSql } from './pending-query.ts';

type StockKey = Pick<WebStockRow, 'warehouseCode' | 'ownerCode' | 'productCode'>;
export interface PendingLayers {
  aggregate: { packages: number; weightGrams: number };
  bucket: { pieces: number; weightGrams: number };
}
export function pendingLayers(row: Record<string, unknown>): PendingLayers {
  return {
    aggregate: { packages: Number(row.aggPackages ?? 0), weightGrams: Number(row.aggGrams ?? 0) },
    bucket: { pieces: Number(row.bucketPieces ?? 0), weightGrams: Number(row.bucketGrams ?? 0) },
  };
}
/** 待发按行计量模式拆层：package_tonne → 聚合层；piece_weight → 桶层件数/折吨（不预占）。 */
export async function pendingStock(db: Database, keys: StockKey[]): Promise<Map<string, PendingLayers>> {
  if (!keys.length) return new Map();
  const rows = await db.all(
    pendingStockSql(keys.length),
    keys.flatMap((key) => [key.warehouseCode, key.ownerCode, key.productCode]),
  );
  return new Map(
    rows.map((row) => [JSON.stringify([row.warehouseCode, row.ownerCode, row.productCode]), pendingLayers(row)]),
  );
}

/** 按 300 个键分块查询待发，避免一次绑定过多占位符。 */
export async function pendingByLayerChunked(
  db: Database,
  keys: StockKey[],
): Promise<Map<string, PendingLayers>> {
  const merged = new Map<string, PendingLayers>();
  for (let index = 0; index < keys.length; index += 300) {
    const chunk = keys.slice(index, index + 300);
    for (const [key, value] of await pendingStock(db, chunk)) merged.set(key, value);
  }
  return merged;
}
