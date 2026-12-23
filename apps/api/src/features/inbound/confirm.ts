import { inboundReceiptSchema } from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { audit, type Actor } from '../../shared/audit.ts';
import { ensure } from '../../shared/errors.ts';
import { replayCommand, saveCommand } from '../../shared/idempotency.ts';
import { createOperation, lockInventoryWriter } from '../inventory/operation.ts';
import { postInboundLines } from '../inventory/posting.ts';
import { postInboundBuckets, type InboundBucketLine } from '../inventory/bucket-posting.ts';
import { effectiveDateFor } from '../inventory/effective-date.ts';
import { getInbound } from './repository.ts';

export async function confirmInbound(db: Database, id: string, key: string, actor: Actor) {
  return db.transaction(async (tx) => {
    await lockInventoryWriter(tx);
    const replay = await replayCommand(tx, 'inbound.confirm', key, { id }, actor, inboundReceiptSchema);
    if (replay) return replay;
    const row = await tx.get('SELECT source_id FROM inbound_receipts WHERE id=? FOR UPDATE', [id]);
    const before = await getInbound(tx, id);
    ensure(
      row?.source_id === null && before.postingState !== 'legacy',
      'LEGACY_RECEIPT',
      '历史入库单只读，不能再次入账',
    );
    ensure(
      before.postingState === 'pending' && before.status === 'pending',
      'ALREADY_CONFIRMED',
      '这张入库单已不在待确认状态。请刷新详情，核对入库状态和操作记录。',
    );
    const operation = await createOperation(tx, 'inbound.confirm', id, '明确确认入库', actor);
    const effective = await effectiveDateFor(tx, operation);
    // P3-3b1：一行一层。按包/吨行只写聚合层；按件重行只写桶层（stock_buckets + 桶层流水），不重复计入聚合层。
    const aggregateChanges = before.lines
      .filter((line) => line.measureMode !== 'piece_weight')
      .map((line) => ({
        ownerCode: before.ownerCode,
        sourceLineId: line.id,
        productCode: line.productCode,
        packagesDelta: line.packages,
        weightDeltaGrams: line.weightGrams,
      }));
    if (aggregateChanges.length)
      await postInboundLines(tx, { operation, warehouse: before.warehouseCode, changes: aggregateChanges, effective });
    const productIds = new Map(
      (await tx.all('SELECT id,product_id FROM inbound_lines WHERE receipt_id=?', [id])).map((row) => [
        String(row.id),
        row.product_id == null ? null : String(row.product_id),
      ]),
    );
    const bucketLines: InboundBucketLine[] = before.lines
      .filter((line) => line.measureMode === 'piece_weight')
      .map((line) => ({
        ownerCode: before.ownerCode,
        sourceLineId: line.id,
        productCode: line.productCode,
        productId: productIds.get(line.id) ?? '',
        batchId: line.batchId,
        grade: line.grade,
        pieceWeightsGrams: line.pieceWeightsGrams,
      }));
    if (bucketLines.length)
      await postInboundBuckets(tx, {
        operation,
        warehouse: before.warehouseCode,
        lines: bucketLines,
        effective,
      });
    await tx.run(
      "UPDATE inbound_receipts SET status='confirmed',posting_state='confirmed',confirmation_operation_id=? WHERE id=?",
      [operation.id, id],
    );
    const after = await getInbound(tx, id);
    await audit(tx, actor, { action: operation.type, targetId: id, before, after });
    await saveCommand(tx, 'inbound.confirm', key, { id }, actor, after);
    return after;
  });
}
