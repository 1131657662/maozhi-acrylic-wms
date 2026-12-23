import {
  bucketAdjustmentSchema,
  bucketAdjustmentResultSchema,
  type BucketAdjustment,
  type BucketAdjustmentResult,
} from '@wms/contracts';
import type { Database, Row } from '../../db/mysql.ts';
import { audit, type Actor } from '../../shared/audit.ts';
import { AppError, ensure } from '../../shared/errors.ts';
import { replayCommand, saveCommand } from '../../shared/idempotency.ts';
import { createOperation, lockInventoryWriter } from '../inventory/operation.ts';
import { effectiveDateFor } from '../inventory/effective-date.ts';
import { insertBucketJournal } from '../inventory/bucket-journal.ts';
import { assertPeriodsOpen } from '../accounting-periods/guard.ts';
import { activeMaster } from '../master-data/catalogs.ts';
import { assertWarehouseOpen } from '../stocktake/window.ts';
import { assertBucketCellsOpen } from '../cycle-count/guard.ts';
import { stockBucketsReady, stockJournalLayersReady } from '../../db/schema-support.ts';

const INT_MAX = 2_147_483_647;

interface ProductRow extends Row {
  id: string;
  owner_code: string;
  inventory_eligible: number;
  active: number;
  source_del_flag: number;
}

async function product(db: Database, input: BucketAdjustment): Promise<ProductRow> {
  const row = (await db.get(
    `SELECT id,owner_code,inventory_eligible,active,source_del_flag FROM master_products
     WHERE code=? FOR SHARE`,
    [input.productCode],
  )) as ProductRow | undefined;
  if (!row) throw new AppError('PRODUCT_NOT_INVENTORY', '商品没有库存资格；条码目录不参与入账', 422);
  ensure(Number(row.inventory_eligible) === 1, 'PRODUCT_NOT_INVENTORY', '商品没有库存资格；条码目录不参与入账');
  ensure(
    Number(row.active) === 1 && Number(row.source_del_flag) === 0,
    'MASTER_DATA_INACTIVE',
    '商品不存在或已停用',
  );
  if (String(row.owner_code) !== input.ownerCode)
    throw new AppError('BUCKET_OWNER_MISMATCH', '商品不属于所选货主，不能用该货主调整这项库存。', 422);
  return row;
}

async function batch(db: Database, input: BucketAdjustment, productId: string) {
  if (!input.batchId) return null;
  const row = await db.get('SELECT batch_no,owner_code,product_id FROM product_batches WHERE id=? FOR SHARE', [
    input.batchId,
  ]);
  if (!row) throw new AppError('LINE_BATCH_NOT_FOUND', '批次不存在或已删除', 422);
  if (String(row.owner_code) !== input.ownerCode || String(row.product_id) !== productId)
    throw new AppError('BUCKET_BATCH_MISMATCH', '批次不属于该货主或商品，不能用于这项库存。', 422);
  return String(row.batch_no);
}

function resultOf(
  input: BucketAdjustment,
  operationId: string,
  batchNo: string | null,
  before: number,
  after: number,
): BucketAdjustmentResult {
  return bucketAdjustmentResultSchema.parse({
    operationId,
    operationType: 'stock.adjust',
    warehouseCode: input.warehouseCode,
    ownerCode: input.ownerCode,
    productCode: input.productCode,
    batchId: input.batchId,
    batchNo,
    grade: input.grade,
    pieceWeightGrams: input.pieceWeightGrams,
    reason: input.reason,
    beforePieces: before,
    afterPieces: after,
  });
}

/**
 * 桶级手工调整：只调已有实桶件数；货主是桶键必需定位项，不跨货主、不新建桶键、不写聚合层。
 */
export async function adjustBucket(db: Database, input: BucketAdjustment, key: string, actor: Actor) {
  const payload = bucketAdjustmentSchema.parse(input);
  return db.transaction(async (tx) => {
    await lockInventoryWriter(tx);
    const replay = await replayCommand(tx, 'stock.bucket-adjust', key, payload, actor, bucketAdjustmentResultSchema);
    if (replay) return replay;
    if (!(await stockBucketsReady(tx)) || !(await stockJournalLayersReady(tx)))
      throw new AppError('BUCKET_LAYER_UNSUPPORTED', '暂时不能调整按件重登记的库存，请联系系统维护人员。', 409);
    await activeMaster(tx, 'warehouses', payload.warehouseCode);
    await assertWarehouseOpen(tx, payload.warehouseCode);
    await assertBucketCellsOpen(tx, payload.warehouseCode, [
      {
        ownerCode: payload.ownerCode,
        productCode: payload.productCode,
        batchId: payload.batchId,
        grade: payload.grade,
        pieceWeightGrams: payload.pieceWeightGrams,
      },
    ]);
    await activeMaster(tx, 'owners', payload.ownerCode);
    const productRow = await product(tx, payload);
    const batchNo = await batch(tx, payload, String(productRow.id));
    const row = await tx.get(
      `SELECT pieces FROM stock_buckets
       WHERE warehouse_code=? AND owner_code=? AND product_id=?
         AND batch_key=IFNULL(?,'') AND grade_key=IFNULL(?,'') AND piece_weight_grams=? AND is_shadow=0
       FOR UPDATE`,
      [
        payload.warehouseCode,
        payload.ownerCode,
        String(productRow.id),
        payload.batchId,
        payload.grade,
        payload.pieceWeightGrams,
      ],
    );
    if (!row)
      throw new AppError(
        'BUCKET_NOT_FOUND',
        '找不到可调整的件重库存。请刷新库存明细，核对货主、商品、批号和单件重量。',
        422,
      );
    const before = Number(row.pieces);
    if (before !== payload.expectedPieces)
      throw new AppError('STALE_BUCKET', '当前件数已变化，输入已保留；请刷新当前值并核对后重试。', 409);
    const after = before + payload.piecesDelta;
    if (after < 0)
      throw new AppError('INSUFFICIENT_BUCKET_STOCK', '减少的件数超过现有库存。请刷新当前件数，核对要减少的数量。', 422);
    if (after > INT_MAX)
      throw new AppError('BUCKET_OVERFLOW', '调整后件数超过系统上限，操作未执行。请核对调整数量。', 422);

    const operation = await createOperation(
      tx,
      'stock.adjust',
      `${payload.warehouseCode}/${payload.productCode}`,
      payload.reason,
      actor,
    );
    const effective = await effectiveDateFor(tx, operation);
    await assertPeriodsOpen(tx, [effective.date]);
    const update = await tx.run(
      `UPDATE stock_buckets SET pieces=?,updated_at=UTC_TIMESTAMP(3)
       WHERE warehouse_code=? AND owner_code=? AND product_id=?
         AND batch_key=IFNULL(?,'') AND grade_key=IFNULL(?,'') AND piece_weight_grams=? AND is_shadow=0 AND pieces=?`,
      [
        after,
        payload.warehouseCode,
        payload.ownerCode,
        String(productRow.id),
        payload.batchId,
        payload.grade,
        payload.pieceWeightGrams,
        before,
      ],
    );
    if (update.changes !== 1) throw new AppError('STALE_BUCKET', '件数已变化，操作未执行。请刷新当前值并核对后重试。', 409);
    await insertBucketJournal(tx, operation, payload.warehouseCode, [
      {
        ownerCode: payload.ownerCode,
        productCode: payload.productCode,
        productId: String(productRow.id),
        batchId: payload.batchId,
        grade: payload.grade,
        pieceWeightGrams: payload.pieceWeightGrams,
        piecesDelta: payload.piecesDelta,
        piecesBefore: before,
        piecesAfter: after,
      },
    ], effective);
    const result = resultOf(payload, operation.id, batchNo, before, after);
    await audit(tx, actor, {
      action: operation.type,
      targetId: operation.id,
      before: resultOf(payload, operation.id, batchNo, before, before),
      after: result,
    });
    await saveCommand(tx, 'stock.bucket-adjust', key, payload, actor, result);
    return result;
  });
}
