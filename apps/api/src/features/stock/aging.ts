import type { StockAging } from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { balanceFields, balanceFrom } from '../reports/sql.ts';
import { normalizeEvent } from '../reports/normalize.ts';
import type { LedgerEvent } from '../reports/types.ts';
import { projectStockAging, type AgingChain } from './aging-projection.ts';
import { stockJournalLayersReady } from '../../db/schema-support.ts';
import { bucketKeyBalances } from './balance.ts';

export interface AgingCell {
  warehouseCode: string;
  productCode: string;
  /** 聚合层当前余额（合并行只有桶库存时为 0）。 */
  aggregate: { packages: number; grams: number };
  sourceRow?: unknown;
}
/**
 * P3-3b2b-2 库存页库龄：按层链（聚合层 + 每个实桶键）分别 FIFO，再合计五档。
 * 影子桶不参与；桶键余额取自 `stock_buckets.pieces`，缺证据的链只把自身余额计入无法归龄。
 */
export async function agingStock(
  db: Database,
  cells: AgingCell[],
  asOf: string,
  includeBuckets = true,
): Promise<Map<string, StockAging>> {
  const result = new Map<string, StockAging>();
  if (!cells.length) return result;
  const layered = await stockJournalLayersReady(db);
  const events = await db.all(
    `SELECT /* stock-aging-batch */ ${balanceFields(layered)} ${balanceFrom(layered)}
     WHERE s.source_del_flag=0 AND (s.warehouse_code,s.product_code) IN (${cells.map(() => '(?,?)').join(',')})
     ORDER BY s.id`,
    cells.flatMap((cell) => [cell.warehouseCode, cell.productCode]),
  );
  const grouped = new Map<string, LedgerEvent[]>();
  for (const row of events) {
    const event = normalizeEvent(row),
      key = JSON.stringify([event.warehouseCode, event.productCode]);
    const group = grouped.get(key) ?? [];
    group.push(event);
    grouped.set(key, group);
  }
  const buckets = layered && includeBuckets
    ? await bucketKeyBalances(
        db,
        cells.map((cell) => ({ warehouseCode: cell.warehouseCode, productCode: cell.productCode })),
      )
    : new Map();
  for (const cell of cells) {
    const key = JSON.stringify([cell.warehouseCode, cell.productCode]),
      cellEvents = grouped.get(key) ?? [],
      chains: AgingChain[] = [
        {
          layer: 'aggregate',
          events: cellEvents.filter((event) => event.inventoryLayer === 'aggregate'),
          closing: cell.aggregate,
          sourceRow: cell.sourceRow,
        },
      ];
    const chainKeys = new Set<string>();
    for (const bucket of buckets.get(key) ?? []) {
      const chainKey = `bucket:${String(bucket.productId)}:${String(bucket.batchId ?? '')}:${String(bucket.grade ?? '')}:${String(bucket.pieceWeightGrams)}`,
        pieces = Number(bucket.pieces);
      chainKeys.add(chainKey);
      chains.push({
        layer: 'bucket',
        events: cellEvents.filter((event) => event.chainKey === chainKey),
        closing: { packages: pieces, grams: pieces * Number(bucket.pieceWeightGrams) },
      });
    }
    for (const event of cellEvents)
      if (event.inventoryLayer === 'bucket' && !chainKeys.has(event.chainKey)) {
        chainKeys.add(event.chainKey);
        chains.push({ layer: 'bucket', events: cellEvents.filter((item) => item.chainKey === event.chainKey), closing: null });
      }
    result.set(key, projectStockAging(chains, asOf));
  }
  return result;
}
