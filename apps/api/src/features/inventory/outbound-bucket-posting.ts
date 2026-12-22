import type { Database } from '../../db/mysql.ts';
import { AppError } from '../../shared/errors.ts';
import { activeMaster } from '../master-data/catalogs.ts';
import { assertPeriodsOpen } from '../accounting-periods/guard.ts';
import { assertWarehouseOpen } from '../stocktake/window.ts';
import { effectiveDateFor, type EffectiveDate } from './effective-date.ts';
import type { InventoryOperation } from './operation.ts';
import { requireInventoryProduct } from './posting.ts';
import { assertBucketCellsOpen } from '../cycle-count/guard.ts';

const MAX_PIECES = 2_147_483_647;

/** 出库桶层一次变化：piecesDelta<0=实发扣桶，>0=撤销/更正回补；必须回原桶键。 */
export interface OutboundBucketChange {
  ownerCode: string;
  sourceLineId: string | null;
  productCode: string;
  productId: string;
  batchId: string | null;
  grade: string | null;
  pieceWeightGrams: number;
  piecesDelta: number;
}

export interface OutboundBucketPostInput {
  operation: InventoryOperation;
  warehouse: string;
  /** 确认/撤销写 order_id；更正与聚合更正一致写 NULL，只靠 correction_id 归属。 */
  orderId: string | null;
  changes: OutboundBucketChange[];
  correctionId?: string | null;
  effective?: EffectiveDate;
}

function bucketKeySql() {
  return `warehouse_code=? AND owner_code=? AND product_id=? AND batch_id <=> ? AND grade <=> ?
    AND piece_weight_grams=? AND is_shadow=0`;
}

function keyValues(input: { warehouse: string }, change: OutboundBucketChange): (string | number | null)[] {
  return [input.warehouse, change.ownerCode, change.productId, change.batchId, change.grade, change.pieceWeightGrams];
}

/**
 * P3-3b2a：出库确认/撤销/更正的桶层写入口。
 * - 只改 `stock_buckets`（实桶）与 `stock_journal` 的 bucket 行，不写 stock 聚合层；
 * - 桶行聚合列全 0、带完整桶键与 product_code 历史别名、order_id/source_line_id/effective_date；
 * - 任一步失败由调用方事务整体回滚（本函数不吞错、不自行提交）。
 */
export async function postOutboundBuckets(db: Database, input: OutboundBucketPostInput): Promise<void> {
  if (!input.changes.length) return;
  await assertWarehouseOpen(db, input.warehouse);
  await assertBucketCellsOpen(
    db,
    input.warehouse,
    input.changes.map((change) => ({
      ownerCode: change.ownerCode,
      productCode: change.productCode,
      batchId: change.batchId,
      grade: change.grade,
      pieceWeightGrams: change.pieceWeightGrams,
    })),
  );
  await activeMaster(db, 'warehouses', input.warehouse);
  const effective = input.effective ?? (await effectiveDateFor(db, input.operation));
  await assertPeriodsOpen(db, [effective.date]);
  const checkedProducts = new Set<string>();
  for (const change of input.changes) {
    if (change.piecesDelta === 0) throw new AppError('BUCKET_QUANTITY_MISMATCH', '件数变化不能为 0，请核对后重试。', 422);
    if (!Number.isInteger(change.piecesDelta))
      throw new AppError('BUCKET_KEY_INVALID', '件数必须是整数，请核对后重试。', 422);
    if (!checkedProducts.has(change.productCode)) {
      await requireInventoryProduct(db, change.productCode);
      checkedProducts.add(change.productCode);
    }
    const row = await db.get(
      `SELECT pieces FROM stock_buckets WHERE ${bucketKeySql()} FOR UPDATE`,
      keyValues(input, change),
    );
    if (!row)
      throw new AppError('BUCKET_ROW_MISSING', '找不到原来所选的件重记录，请刷新可用量后重新选择。', 409);
    const before = Number(row.pieces);
    const after = before + change.piecesDelta;
    if (after < 0)
      throw new AppError('INSUFFICIENT_BUCKET_STOCK', '所选单件重量的可用件数不足。请刷新可用量，再按实际装车情况核对件数。', 409);
    if (after > MAX_PIECES)
      throw new AppError('STOCK_OVERFLOW', '件数超过系统上限，本次未执行。请核对件数和单位。', 409);
    await db.run(
      `UPDATE stock_buckets SET pieces=?,updated_at=UTC_TIMESTAMP(3)
      WHERE ${bucketKeySql()}`,
      [after, ...keyValues(input, change)],
    );
    await db.run(
      `INSERT INTO stock_journal
        (operation_id,order_id,warehouse_code,owner_code,product_code,product_id,batch_id,grade,
         inventory_layer,pieces_delta,piece_weight_grams,pieces_before,pieces_after,
         packages_delta,tonnes_delta,packages_before,packages_after,tonnes_before,tonnes_after,
         correction_id,source_line_id,effective_date,effective_date_source,created_at)
      VALUES(?,?,?,?,?,?,?,?,'bucket',?,?,?,?,0,0,0,0,0,0,?,?,?,?,UTC_TIMESTAMP(3))`,
      [
        input.operation.id,
        input.orderId,
        input.warehouse,
        change.ownerCode,
        change.productCode,
        change.productId,
        change.batchId,
        change.grade,
        change.piecesDelta,
        change.pieceWeightGrams,
        before,
        after,
        input.correctionId ?? null,
        change.sourceLineId,
        effective.date,
        effective.source,
      ],
    );
  }
}
