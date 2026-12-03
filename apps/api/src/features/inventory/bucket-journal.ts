import type { Database } from '../../db/mysql.ts';
import type { InventoryOperation } from './operation.ts';
import type { EffectiveDate } from './effective-date.ts';

export interface BucketJournalChange {
  ownerCode: string;
  /** 商品当前 code（历史别名，NOT NULL；桶身份仍是 productId）。 */
  productCode: string;
  productId: string;
  batchId: string | null;
  grade: string | null;
  pieceWeightGrams: number;
  piecesDelta: number;
  piecesBefore: number;
  piecesAfter: number;
}

/**
 * 桶层流水：inventory_layer='bucket'、完整桶键、聚合列与前后值全 0。
 * 调用方负责库存事务、仓库锁仓/会计期间守卫与桶件数更新；本函数只写流水。
 */
export async function insertBucketJournal(
  db: Database,
  operation: InventoryOperation,
  warehouse: string,
  rows: BucketJournalChange[],
  effective: EffectiveDate,
): Promise<void> {
  if (!rows.length) return;
  const values = rows.flatMap((row) => [
    operation.id,
    warehouse,
    row.ownerCode,
    row.productCode,
    row.productId,
    row.batchId,
    row.grade,
    row.piecesDelta,
    row.pieceWeightGrams,
    row.piecesBefore,
    row.piecesAfter,
    effective.date,
    effective.source,
  ]);
  await db.run(
    `INSERT INTO stock_journal(operation_id,warehouse_code,owner_code,product_code,product_id,batch_id,grade,
    inventory_layer,pieces_delta,piece_weight_grams,pieces_before,pieces_after,
    packages_delta,tonnes_delta,packages_before,packages_after,tonnes_before,tonnes_after,
    effective_date,effective_date_source,created_at)
    VALUES ${rows.map(() => "(?,?,?,?,?,?,?,'bucket',?,?,?,?,0,0,0,0,0,0,?,?,UTC_TIMESTAMP(3))").join(',')}`,
    values,
  );
}
