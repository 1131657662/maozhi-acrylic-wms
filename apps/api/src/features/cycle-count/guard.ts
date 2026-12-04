import type { Database } from '../../db/mysql.ts';
import { p3_0eReady } from '../../db/schema-support.ts';
import { AppError } from '../../shared/errors.ts';

export interface AggregateCell {
  ownerCode: string;
  productCode: string;
}
export interface BucketCell {
  ownerCode: string;
  productCode: string;
  batchId: string | null;
  grade: string | null;
  pieceWeightGrams: number;
}

const paused = (number: string, message: string) => new AppError('CYCLE_COUNT_CELL_PAUSED', message, 409, { number });

function uniqueAggregate(cells: AggregateCell[]): AggregateCell[] {
  const seen = new Set<string>();
  return cells.filter((cell) => {
    const key = `${cell.ownerCode}\u0000${cell.productCode}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
function uniqueBucket(cells: BucketCell[]): BucketCell[] {
  const seen = new Set<string>();
  return cells.filter((cell) => {
    const key = `${cell.ownerCode}\u0000${cell.productCode}\u0000${cell.batchId ?? ''}\u0000${cell.grade ?? ''}\u0000${cell.pieceWeightGrams}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/**
 * 循环盘点库存格暂停（P3-0e）。
 * - 聚合层：按 (仓 + 货主 + 商品) 匹配 `inventory_layer='aggregate'` 的活动格；
 * - 件重桶层：按完整桶键（含 NULL 归一）匹配 `inventory_layer='bucket'` 的活动格；
 * - 只暂停被抽中的格，不锁全仓；未应用 049 时 no-op，旧库日常写入不受影响。
 */
export async function assertAggregateCellsOpen(
  db: Database,
  warehouse: string,
  cells: AggregateCell[],
): Promise<void> {
  const list = uniqueAggregate(cells);
  if (!list.length || !(await p3_0eReady(db))) return;
  const condition = list.map(() => '(c.owner_code=? AND c.product_code=?)').join(' OR ');
  const row = await db.get(
    `SELECT t.number FROM cycle_count_cells c JOIN cycle_counts t ON t.id=c.cycle_count_id
     WHERE c.warehouse_code=? AND c.inventory_layer='aggregate' AND c.released_at IS NULL AND (${condition})
     LIMIT 1`,
    [warehouse, ...list.flatMap((cell) => [cell.ownerCode, cell.productCode])],
  );
  if (row)
    throw paused(
      String(row.number),
      `该仓库部分商品正在循环盘点 ${row.number}，暂停确认、调整、撤销与更正；请从「循环盘点」进入处理`,
    );
}

export async function assertBucketCellsOpen(db: Database, warehouse: string, cells: BucketCell[]): Promise<void> {
  const list = uniqueBucket(cells);
  if (!list.length || !(await p3_0eReady(db))) return;
  const condition = list
    .map(
      () =>
        `(c.owner_code=? AND c.product_code=? AND c.batch_key=IFNULL(?,'') AND c.grade_key=IFNULL(?,'')
          AND c.piece_weight_grams=?)`,
    )
    .join(' OR ');
  const row = await db.get(
    `SELECT t.number FROM cycle_count_cells c JOIN cycle_counts t ON t.id=c.cycle_count_id
     WHERE c.warehouse_code=? AND c.inventory_layer='bucket' AND c.released_at IS NULL AND (${condition})
     LIMIT 1`,
    [
      warehouse,
      ...list.flatMap((cell) => [
        cell.ownerCode,
        cell.productCode,
        cell.batchId,
        cell.grade,
        cell.pieceWeightGrams,
      ]),
    ],
  );
  if (row)
    throw paused(
      String(row.number),
      `该仓库部分件重桶正在循环盘点 ${row.number}，暂停桶层确认、调整、撤销与更正；请从「循环盘点」进入处理`,
    );
}

/** 同仓已有进行中循环盘点（不分层）时拒绝再次建单。 */
export async function assertNoActiveCycleCount(db: Database, warehouse: string): Promise<void> {
  if (!(await p3_0eReady(db))) return;
  const row = await db.get('SELECT number FROM cycle_counts WHERE active_warehouse=? LIMIT 1', [warehouse]);
  if (row)
    throw new AppError(
      'CYCLE_COUNT_ACTIVE_EXISTS',
      `该仓库已有进行中的循环盘点 ${row.number}，请先完成或作废`,
      409,
    );
}

/** 全仓盘点进行中时不能建循环盘点（同仓两类盘点互斥）。 */
export async function assertNoWarehouseStocktake(db: Database, warehouse: string): Promise<void> {
  const row = await db.get(
    `SELECT t.number FROM stocktake_windows w JOIN stocktakes t ON t.id=w.stocktake_id WHERE w.active_warehouse=?`,
    [warehouse],
  );
  if (row)
    throw new AppError(
      'CYCLE_COUNT_WAREHOUSE_PAUSED',
      `该仓库正在全仓盘点 ${row.number}，不能新建循环盘点；请先完成或作废`,
      409,
    );
}
