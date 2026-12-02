import type { Database } from '../../db/mysql.ts';
import { AppError, ensure } from '../../shared/errors.ts';
import { activeMaster } from '../master-data/catalogs.ts';
import { assertPeriodsOpen } from '../accounting-periods/guard.ts';
import { assertWarehouseOpen } from '../stocktake/window.ts';
import { effectiveDateFor, type EffectiveDate } from './effective-date.ts';
import type { InventoryOperation } from './operation.ts';
import { requireInventoryProduct } from './posting.ts';

/** 入库确认时一条按件重计量行的桶键素材（已由 P3-3a 契约保证件数=包数、合计=总重量、100g 精度）。 */
export interface InboundBucketLine {
  ownerCode: string;
  sourceLineId: string;
  productCode: string;
  productId: string;
  batchId: string | null;
  grade: string | null;
  pieceWeightsGrams: number[];
}

const MAX_PIECES = 2_147_483_647;

/** 同一行内同克重合并件数；按克重升序，保证流水/测试顺序稳定。 */
function groupWeights(weights: number[]): Array<[number, number]> {
  const counts = new Map<number, number>();
  for (const grams of weights) counts.set(grams, (counts.get(grams) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => a[0] - b[0]);
}

/**
 * P3-3b1：按件重行确认入库只写桶层（stock_buckets + stock_journal.inventory_layer='bucket'），
 * 不写 stock 聚合层，保证同一行只算一次。桶键 = 仓 + 货主 + 商品 UUID + 可选批次 + 可选等级 + 具体克重；
 * 无批号/无等级为 NULL（无批号=无等级）。影子桶只由切换工具写，本函数只写实桶 is_shadow=0。
 */
export async function postInboundBuckets(
  db: Database,
  input: {
    operation: InventoryOperation;
    warehouse: string;
    lines: InboundBucketLine[];
    effective?: EffectiveDate;
  },
): Promise<{ pieces: number; weightGrams: number }> {
  await assertWarehouseOpen(db, input.warehouse);
  await activeMaster(db, 'warehouses', input.warehouse);
  const effective = input.effective ?? (await effectiveDateFor(db, input.operation));
  await assertPeriodsOpen(db, [effective.date]);
  let totalPieces = 0;
  let totalWeightGrams = 0;
  for (const line of input.lines) {
    if (!line.productId)
      throw new AppError('LINE_PRODUCT_NOT_UNIQUE', '该行商品不能唯一定位，无法建立件重桶', 422);
    await requireInventoryProduct(db, line.productCode);
    for (const [pieceWeightGrams, pieces] of groupWeights(line.pieceWeightsGrams)) {
      const before = Number(
        (
          await db.get(
            `SELECT pieces FROM stock_buckets
            WHERE warehouse_code=? AND owner_code=? AND product_id=? AND batch_id <=> ? AND grade <=> ?
              AND piece_weight_grams=? AND is_shadow=0 FOR UPDATE`,
            [input.warehouse, line.ownerCode, line.productId, line.batchId, line.grade, pieceWeightGrams],
          )
        )?.pieces ?? 0,
      );
      const after = before + pieces;
      ensure(after <= MAX_PIECES, 'STOCK_OVERFLOW', '件重桶件数超过数据库精度上限，操作未执行');
      await db.run(
        `INSERT INTO stock_buckets
          (warehouse_code,owner_code,product_id,batch_id,grade,piece_weight_grams,pieces,is_shadow,
           last_inbound_at,created_at,updated_at)
        VALUES(?,?,?,?,?,?,?,0,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))
        ON DUPLICATE KEY UPDATE pieces=VALUES(pieces),last_inbound_at=VALUES(last_inbound_at),updated_at=VALUES(updated_at)`,
        [input.warehouse, line.ownerCode, line.productId, line.batchId, line.grade, pieceWeightGrams, after],
      );
      await db.run(
        `INSERT INTO stock_journal
          (operation_id,inbound_receipt_id,warehouse_code,owner_code,product_code,product_id,batch_id,grade,
           inventory_layer,pieces_delta,piece_weight_grams,pieces_before,pieces_after,
           packages_delta,tonnes_delta,packages_before,packages_after,tonnes_before,tonnes_after,
           source_line_id,effective_date,effective_date_source,created_at)
        VALUES(?,?,?,?,?,?,?,?,'bucket',?,?,?,?,0,0,0,0,0,0,?,?,?,UTC_TIMESTAMP(3))`,
        [
          input.operation.id,
          input.operation.targetId,
          input.warehouse,
          line.ownerCode,
          line.productCode,
          line.productId,
          line.batchId,
          line.grade,
          pieces,
          pieceWeightGrams,
          before,
          after,
          line.sourceLineId,
          effective.date,
          effective.source,
        ],
      );
      totalPieces += pieces;
      totalWeightGrams += pieces * pieceWeightGrams;
    }
  }
  return { pieces: totalPieces, weightGrams: totalWeightGrams };
}
