import type { StockAging } from '@wms/contracts';
import type { Database, Row } from '../../db/mysql.ts';
import { balanceFields, balanceFrom } from '../reports/sql.ts';
import { normalizeEvent } from '../reports/normalize.ts';
import type { LedgerEvent } from '../reports/types.ts';
import { projectStockAging, type AgingChain } from './aging-projection.ts';
import { stockJournalLayersReady } from '../../db/schema-support.ts';
import { bucketKeyBalances } from './balance.ts';

export interface AgingCell {
  warehouseCode: string;
  /** P20（N01）：库龄聚合/读取身份必须含货主，多货主同仓同商品不得混算。 */
  ownerCode: string;
  productCode: string;
  /** 聚合层当前余额（合并行只有桶库存时为 0）。 */
  aggregate: { packages: number; grams: number };
  sourceRow?: unknown;
  /** P20（S01/N02）：精确选择/层只包含聚合层时关闭聚合链。 */
  includeAggregate?: boolean;
  /** P20（S01/N02）：精确选择只包含部分实桶时限定桶维度；false 表示不含桶层。 */
  includeBuckets?: boolean;
  bucketFilters?: { batchNo?: string | null; grade?: string | null; pieceWeightGrams?: number }[];
}
/**
 * P3-3b2b-2 库存页库龄：按层链（聚合层 + 每个实桶键）分别 FIFO，再合计五档。
 * 影子桶不参与；桶键余额取自 `stock_buckets.pieces`，缺证据的链只把自身余额计入无法归龄。
 * P20（N01）：事件/桶链读取键 = 仓库 + 货主 + 商品，避免多货主混算。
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
     WHERE s.source_del_flag=0 AND (s.warehouse_code,s.owner_code,s.product_code) IN (${cells.map(() => '(?,?,?)').join(',')})
     ORDER BY s.id`,
    cells.flatMap((cell) => [cell.warehouseCode, cell.ownerCode, cell.productCode]),
  );
  const grouped = new Map<string, LedgerEvent[]>();
  // L3-R2：桶层事件按 cell + 实际桶链预分组一次；原实现在每个桶链上 filter 全量事件，
  // 10k 实桶 × 10k 桶流水会退化为 O(B×E) JS 循环（stock overview/list 秒级耗时）。
  // 预分组保持原 s.id 顺序，后续按链 O(1) 取事件，语义/链顺序不变。
  const bucketEventsByCell = new Map<string, Map<string, LedgerEvent[]>>();
  for (const row of events) {
    const event = normalizeEvent(row),
      key = JSON.stringify([event.warehouseCode, event.ownerCode, event.productCode]);
    const group = grouped.get(key) ?? [];
    group.push(event);
    grouped.set(key, group);
    if (event.inventoryLayer === 'bucket') {
      let byChain = bucketEventsByCell.get(key);
      if (!byChain) {
        byChain = new Map<string, LedgerEvent[]>();
        bucketEventsByCell.set(key, byChain);
      }
      const chainEvents = byChain.get(event.chainKey) ?? [];
      chainEvents.push(event);
      byChain.set(event.chainKey, chainEvents);
    }
  }
  const needBuckets = layered && includeBuckets && cells.some((cell) => cell.includeBuckets !== false);
  const buckets = needBuckets
    ? await bucketKeyBalances(
        db,
        cells
          .filter((cell) => cell.includeBuckets !== false)
          .map((cell) => ({
            warehouseCode: cell.warehouseCode,
            ownerCode: cell.ownerCode,
            productCode: cell.productCode,
          })),
      )
    : new Map();
  for (const cell of cells) {
    const key = JSON.stringify([cell.warehouseCode, cell.ownerCode, cell.productCode]),
      cellEvents = grouped.get(key) ?? [],
      chains: AgingChain[] = [];
    if (cell.includeAggregate !== false)
      chains.push({
          layer: 'aggregate',
          events: cellEvents.filter((event) => event.inventoryLayer === 'aggregate'),
          closing: cell.aggregate,
          sourceRow: cell.sourceRow,
      });
    const includeBucketsForCell = cell.includeBuckets !== false;
    const chainKeys = new Set<string>();
    const cellBucketEvents = bucketEventsByCell.get(key);
    const cellBuckets: Row[] = includeBucketsForCell
      ? (buckets.get(key) ?? []).filter((bucket: Record<string, unknown>) =>
          bucketMatches(bucket, cell.bucketFilters),
        )
      : [];
    for (const bucket of cellBuckets) {
      const chainKey = `bucket:${String(bucket.productId)}:${String(bucket.batchId ?? '')}:${String(bucket.grade ?? '')}:${String(bucket.pieceWeightGrams)}`,
        pieces = Number(bucket.pieces);
      chainKeys.add(chainKey);
      chains.push({
        layer: 'bucket',
        events: cellBucketEvents?.get(chainKey) ?? [],
        closing: { packages: pieces, grams: pieces * Number(bucket.pieceWeightGrams) },
      });
    }
    // 未限定桶维度时保留「缺余额证据的桶链」（仅自身计入无法归龄）；
    // 精确选择只含部分桶时不得把未选桶的事件混入。
    if (includeBucketsForCell && !cell.bucketFilters?.length) {
      for (const [chainKey, chainEvents] of cellBucketEvents ?? []) {
        if (chainKeys.has(chainKey)) continue;
        chainKeys.add(chainKey);
        chains.push({
          layer: 'bucket',
          events: chainEvents,
          closing: null,
        });
      }
    }
    result.set(key, projectStockAging(chains, asOf));
  }
  return result;
}

function bucketMatches(
  bucket: { batchNo?: unknown; grade?: unknown; pieceWeightGrams?: unknown },
  filters: { batchNo?: string | null; grade?: string | null; pieceWeightGrams?: number }[] | undefined,
): boolean {
  if (!filters?.length) return true;
  return filters.some(
    (filter) =>
      (filter.batchNo == null || filter.batchNo === String(bucket.batchNo ?? '')) &&
      (filter.grade == null || filter.grade === String(bucket.grade ?? '')) &&
      (filter.pieceWeightGrams === undefined || filter.pieceWeightGrams === Number(bucket.pieceWeightGrams)),
  );
}
