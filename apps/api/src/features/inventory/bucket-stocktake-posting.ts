import type { Database, Row } from '../../db/mysql.ts';
import { AppError } from '../../shared/errors.ts';
import type { InventoryOperation } from './operation.ts';
import { effectiveDateFor } from './effective-date.ts';
import { assertPeriodsOpen } from '../accounting-periods/guard.ts';
import { insertBucketJournal, type BucketJournalChange } from './bucket-journal.ts';

const PAGE = 500;

async function changedRows(db: Database, id: string, last: Row): Promise<Row[]> {
  return db.all(
    `SELECT s.owner_code,s.product_id,s.batch_id,s.grade,s.batch_key,s.grade_key,s.piece_weight_grams,
      s.pieces AS snapshot_pieces,r.pieces AS actual_pieces,p.code AS current_product_code
     FROM stocktake_bucket_snapshots s
     JOIN stocktake_bucket_readings r USING(stocktake_id,owner_code,product_id,batch_key,grade_key,piece_weight_grams)
     JOIN master_products p ON p.id=s.product_id
     WHERE s.stocktake_id=? AND r.pieces IS NOT NULL AND r.pieces<>s.pieces
       AND (s.owner_code,s.product_id,s.batch_key,s.grade_key,s.piece_weight_grams) > (?,?,?,?,?)
     ORDER BY s.owner_code,s.product_id,s.batch_key,s.grade_key,s.piece_weight_grams LIMIT ${PAGE}`,
    [
      id,
      String(last.owner_code ?? ''),
      String(last.product_id ?? ''),
      String(last.batch_key ?? ''),
      String(last.grade_key ?? ''),
      Number(last.piece_weight_grams ?? 0),
    ],
  );
}

/**
 * 桶层盘点回写：只改 stock_buckets.pieces 并写桶层流水。
 * 不写 stock/聚合流水、不把聚合 cell 置 0、不写 stock.bucket_switch。
 */
export async function postCountedBuckets(
  db: Database,
  operation: InventoryOperation,
  warehouse: string,
  stocktakeId: string,
): Promise<number> {
  const effective = await effectiveDateFor(db, operation);
  await assertPeriodsOpen(db, [effective.date]);
  let last: Row = {};
  let count = 0;
  for (;;) {
    const rows = await changedRows(db, stocktakeId, last);
    if (!rows.length) return count;
    const journal: BucketJournalChange[] = [];
    for (const row of rows) {
      const before = Number(row.snapshot_pieces);
      const after = Number(row.actual_pieces);
      const update = await db.run(
        `UPDATE stock_buckets SET pieces=?,updated_at=UTC_TIMESTAMP(3)
         WHERE warehouse_code=? AND owner_code=? AND product_id=? AND batch_key=? AND grade_key=?
           AND piece_weight_grams=? AND is_shadow=0 AND pieces=?`,
        [
          after,
          warehouse,
          String(row.owner_code),
          String(row.product_id),
          String(row.batch_key),
          String(row.grade_key),
          Number(row.piece_weight_grams),
          before,
        ],
      );
      if (update.changes !== 1)
        throw new AppError('STOCKTAKE_BUCKET_DRIFT', '盘点期间件数已变化，不能覆盖；请作废后重新盘点。', 409);
      journal.push({
        ownerCode: String(row.owner_code),
        productCode: String(row.current_product_code),
        productId: String(row.product_id),
        batchId: row.batch_id == null ? null : String(row.batch_id),
        grade: row.grade == null ? null : String(row.grade),
        pieceWeightGrams: Number(row.piece_weight_grams),
        piecesDelta: after - before,
        piecesBefore: before,
        piecesAfter: after,
      });
    }
    await insertBucketJournal(db, operation, warehouse, journal, effective);
    last = rows.at(-1)!;
    count += rows.length;
  }
}
