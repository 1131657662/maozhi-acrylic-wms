import type { Database } from '../../db/mysql.ts';
import { AppError, ensure } from '../../shared/errors.ts';
import { activeMaster } from '../master-data/catalogs.ts';
import { assertPeriodsOpen } from '../accounting-periods/guard.ts';
import { assertWarehouseOpen } from '../stocktake/window.ts';
import { effectiveDateFor, type EffectiveDate } from './effective-date.ts';
import type { InventoryOperation } from './operation.ts';
import { requireInventoryProduct } from './posting.ts';
import { assertBucketCellsOpen } from '../cycle-count/guard.ts';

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
  await assertBucketCellsOpen(
    db,
    input.warehouse,
    input.lines.flatMap((line) =>
      groupWeights(line.pieceWeightsGrams).map(([pieceWeightGrams]) => ({
        ownerCode: line.ownerCode,
        productCode: line.productCode,
        batchId: line.batchId,
        grade: line.grade,
        pieceWeightGrams,
      })),
    ),
  );
  await activeMaster(db, 'warehouses', input.warehouse);
  const effective = input.effective ?? (await effectiveDateFor(db, input.operation));
  await assertPeriodsOpen(db, [effective.date]);
  let totalPieces = 0;
  let totalWeightGrams = 0;
  for (const line of input.lines) {
    if (!line.productId)
      throw new AppError('LINE_PRODUCT_NOT_UNIQUE', '无法确定这行对应的商品。请核对货主和商品，仍无法确认时联系管理员。', 422);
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
      ensure(after <= MAX_PIECES, 'STOCK_OVERFLOW', '件数超过系统上限，本次未执行。请核对件数和单位。');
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

/** P3-3b2c：按完整桶键的件数差额（撤销回补 / 更正差额），只改实桶与桶层流水。 */
export interface InboundBucketChange {
  ownerCode: string;
  /** 原入库行 id（撤销/更正的 source_line_id 归属）。 */
  sourceLineId: string | null;
  /** 商品当前 code（历史别名，NOT NULL）。 */
  productCode: string;
  productId: string;
  batchId: string | null;
  grade: string | null;
  pieceWeightGrams: number;
  piecesDelta: number;
}

export interface InboundBucketDeltaInput {
  operation: InventoryOperation;
  warehouse: string;
  /** 撤销/更正写本单或为空：确认行 inbound_receipt_id=本单，更正行与聚合更正一致为 NULL。 */
  inboundReceiptId: string | null;
  correctionId: string | null;
  changes: InboundBucketChange[];
  effective?: EffectiveDate;
}

function bucketKeyInput(warehouse: string, change: InboundBucketChange) {
  return [
    warehouse,
    change.ownerCode,
    change.productId,
    change.batchId,
    change.grade,
    change.pieceWeightGrams,
  ] as const;
}

/**
 * P3-3b2c：入库件重桶的差额写入口（撤销按有效净额回补、更正按原桶键差额）。
 * - 只更新 `stock_buckets.pieces`（实桶）与 `stock_journal` bucket 行，不写 `stock` 聚合层；
 * - 必须回原桶键：完整桶键（NULL 安全）定位；空桶保留行、不删除；
 * - 任一步失败由调用方事务整体回滚（本函数不吞错、不自行提交）。
 */
export async function postInboundBucketDeltas(db: Database, input: InboundBucketDeltaInput): Promise<void> {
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
  const ordered = [...input.changes].sort((a, b) =>
    `${a.ownerCode}\u0000${a.productId}\u0000${a.batchId ?? ''}\u0000${a.grade ?? ''}\u0000${String(a.pieceWeightGrams).padStart(10, '0')}`.localeCompare(
      `${b.ownerCode}\u0000${b.productId}\u0000${b.batchId ?? ''}\u0000${b.grade ?? ''}\u0000${String(b.pieceWeightGrams).padStart(10, '0')}`,
    ),
  );
  for (const change of ordered) {
    if (change.piecesDelta === 0) throw new AppError('BUCKET_QUANTITY_MISMATCH', '件数变化不能为 0，请核对后重试。', 422);
    if (!Number.isInteger(change.piecesDelta))
      throw new AppError('BUCKET_KEY_INVALID', '件数必须是整数，请核对后重试。', 422);
    if (!checkedProducts.has(change.productCode)) {
      await requireInventoryProduct(db, change.productCode);
      checkedProducts.add(change.productCode);
    }
    const row = await db.get(
      `SELECT pieces FROM stock_buckets
      WHERE warehouse_code=? AND owner_code=? AND product_id=? AND batch_id <=> ? AND grade <=> ?
        AND piece_weight_grams=? AND is_shadow=0 FOR UPDATE`,
      [...bucketKeyInput(input.warehouse, change)],
    );
    if (!row)
      throw new AppError('BUCKET_ROW_MISSING', '找不到原来所选的件重记录，请刷新可用量后重新选择。', 409);
    const before = Number(row.pieces);
    const after = before + change.piecesDelta;
    if (after < 0)
      throw new AppError('INSUFFICIENT_BUCKET_STOCK', '所选件重的库存不足，请刷新可用量并核对件数。', 409);
    if (after > MAX_PIECES)
      throw new AppError('STOCK_OVERFLOW', '件数超过系统上限，本次未执行。请核对件数和单位。', 409);
    await db.run(
      `UPDATE stock_buckets SET pieces=?,updated_at=UTC_TIMESTAMP(3)
      WHERE warehouse_code=? AND owner_code=? AND product_id=? AND batch_id <=> ? AND grade <=> ?
        AND piece_weight_grams=? AND is_shadow=0`,
      [after, ...bucketKeyInput(input.warehouse, change)],
    );
    await db.run(
      `INSERT INTO stock_journal
        (operation_id,warehouse_code,owner_code,product_code,product_id,batch_id,grade,
         inventory_layer,pieces_delta,piece_weight_grams,pieces_before,pieces_after,
         packages_delta,tonnes_delta,packages_before,packages_after,tonnes_before,tonnes_after,
         inbound_receipt_id,correction_id,source_line_id,effective_date,effective_date_source,created_at)
      VALUES(?,?,?,?,?,?,?,'bucket',?,?,?,?,0,0,0,0,0,0,?,?,?,?,?,UTC_TIMESTAMP(3))`,
      [
        input.operation.id,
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
        input.inboundReceiptId,
        input.correctionId,
        change.sourceLineId,
        effective.date,
        effective.source,
      ],
    );
  }
}
