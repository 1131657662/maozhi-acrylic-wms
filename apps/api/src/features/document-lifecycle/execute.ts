import { randomUUID } from 'node:crypto';
import {
  lifecyclePreviewSchema,
  type LifecycleAction,
  type LifecycleCommand,
  type LifecyclePreview,
} from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { audit, type Actor } from '../../shared/audit.ts';
import { ensure } from '../../shared/errors.ts';
import { replayCommand, saveCommand } from '../../shared/idempotency.ts';
import { createOperation, lockInventoryWriter } from '../inventory/operation.ts';
import { resolveReverseEffectiveDate, type EffectiveDateResolution } from '../inventory/effective-date.ts';
import { postInventory, postInboundLines } from '../inventory/posting.ts';
import { postOutboundBuckets } from '../inventory/outbound-bucket-posting.ts';
import { postInboundBucketDeltas } from '../inventory/bucket-posting.ts';
import { documentTables, lockDocument, type DocumentTarget } from './document.ts';
import { lifecyclePreview } from './preview.ts';

interface CloseCommand extends DocumentTarget {
  action: LifecycleAction;
  input: LifecycleCommand;
  key: string;
  actor: Actor;
}
async function documentOwner(db: Database, command: CloseCommand): Promise<string> {
  const row = await db.get(`SELECT owner_code FROM ${documentTables[command.kind].table} WHERE id=?`, [command.id]);
  // 033 closed the nullable-owner transition: never borrow the default owner for a live document.
  ensure(row?.owner_code, 'OWNER_MISSING', '单据缺少货主，无法继续；请先核对单据的货主信息并联系管理员。');
  return String(row.owner_code);
}
async function compensate(
  db: Database,
  command: CloseCommand,
  before: LifecyclePreview,
  effective: EffectiveDateResolution | null,
) {
  if (command.action === 'void') return null;
  ensure(effective, 'EFFECTIVE_DATE_MISSING', '撤销缺少业务日期归属，操作未执行');
  const ownerCode = await documentOwner(db, command);
  const operation = await createOperation(
    db,
    `${command.kind}.reverse`,
    command.id,
    command.input.reason,
    command.actor,
  );
  const attribution = { date: effective.date, source: effective.source };
  // F6：净额为零（如件重桶全部更正为 0）时没有补偿行，仍写撤销操作/关闭证据，但不触碰库存。
  if (!before.lines.length) return operation.id;
  if (command.kind === 'inbound') {
    const rows = await db.all(
      "SELECT id,source_line_id FROM stock_journal WHERE operation_id=? AND inventory_layer='aggregate'",
      [before.originalOperationId],
    );
    const refs = new Map(rows.map((row) => [Number(row.id), String(row.source_line_id)]));
    const aggregateLines = before.lines.filter((line) => line.layer !== 'bucket');
    const bucketLines = before.lines.filter((line) => line.layer === 'bucket');
    if (aggregateLines.length)
      await postInboundLines(db, {
        operation,
        warehouse: before.lines[0]!.warehouseCode,
        effective: attribution,
        changes: aggregateLines.map((line) => ({
          ownerCode,
          sourceLineId: refs.get(line.journalId)!,
          productCode: line.productCode,
          packagesDelta: line.packagesDelta,
          weightDeltaGrams: line.weightDeltaGrams,
          expected: { packages: line.packagesBefore, weightGrams: line.weightBeforeGrams },
        })),
      });
    if (bucketLines.length) {
      const bucketRows = await db.all(
        `SELECT id,source_line_id FROM stock_journal WHERE id IN (${bucketLines.map(() => '?').join(',')})`,
        bucketLines.map((line) => line.journalId),
      );
      const bucketRefs = new Map(bucketRows.map((row) => [Number(row.id), String(row.source_line_id)]));
      await postInboundBucketDeltas(db, {
        operation,
        warehouse: before.lines[0]!.warehouseCode,
        inboundReceiptId: command.id,
        correctionId: null,
        changes: bucketLines.map((line) => ({
          ownerCode,
          sourceLineId: bucketRefs.get(line.journalId) ?? null,
          productCode: line.productCode,
          productId: line.productId!,
          batchId: line.batchId,
          grade: line.grade,
          pieceWeightGrams: line.pieceWeightGrams!,
          piecesDelta: line.piecesDelta!,
        })),
        effective: attribution,
      });
    }
    return operation.id;
  }
  const aggregateLines = before.lines.filter((line) => line.layer !== 'bucket');
  const bucketLines = before.lines.filter((line) => line.layer === 'bucket');
  if (aggregateLines.length)
    await postInventory(
      db,
      operation,
      before.lines[0]!.warehouseCode,
      aggregateLines.map((line) => ({
        ownerCode,
        productCode: line.productCode,
        packagesDelta: line.packagesDelta,
        weightDeltaGrams: line.weightDeltaGrams,
        expected: { packages: line.packagesBefore, weightGrams: line.weightBeforeGrams },
      })),
      attribution,
    );
  if (bucketLines.length)
    await postOutboundBuckets(db, {
      operation,
      warehouse: before.lines[0]!.warehouseCode,
      orderId: command.id,
      changes: bucketLines.map((line) => ({
        ownerCode,
        sourceLineId: null, // 撤销回原桶键；反向流水不改变原发货明细归属。
        productCode: line.productCode,
        productId: line.productId!,
        batchId: line.batchId,
        grade: line.grade,
        pieceWeightGrams: line.pieceWeightGrams!,
        piecesDelta: line.piecesDelta!,
      })),
      effective: attribution,
    });
  return operation.id;
}
async function closeDocument(
  db: Database,
  command: CloseCommand,
  before: LifecyclePreview,
  effective: EffectiveDateResolution | null,
) {
  const compensationId = await compensate(db, command, before, effective);
  if (compensationId)
    await db.run(
      `UPDATE document_corrections SET offset_operation_id=? WHERE ${documentTables[command.kind].reference}=?`,
      [compensationId, command.id],
    );
  const status = command.action === 'reverse' ? 'cancelled' : 'voided';
  if (command.kind === 'inbound')
    await db.run('UPDATE inbound_receipts SET status=?,posting_state=? WHERE id=?', [
      status,
      command.action === 'reverse' ? 'reversed' : 'voided',
      command.id,
    ]);
  else await db.run('UPDATE outbound_orders SET status=?,revision=revision+1 WHERE id=?', [status, command.id]);
  await db.run(
    `INSERT INTO document_closures(id,${documentTables[command.kind].reference},action,reason,
    original_operation_id,compensation_operation_id,actor,created_at) VALUES(?,?,?,?,?,?,?,UTC_TIMESTAMP(3))`,
    [
      randomUUID(),
      command.id,
      command.action,
      command.input.reason,
      before.originalOperationId,
      compensationId,
      command.actor.username,
    ],
  );
}
export async function executeLifecycle(db: Database, command: CloseCommand): Promise<LifecyclePreview> {
  return db.transaction(async (tx) => {
    await lockInventoryWriter(tx);
    await lockDocument(tx, command);
    const scope = `${command.kind}.${command.action}`,
      payload = { id: command.id, ...command.input };
    const replay = await replayCommand(tx, scope, command.key, payload, command.actor, lifecyclePreviewSchema);
    if (replay) return replay;
    const before = await lifecyclePreview(tx, command);
    ensure(
      before.action === command.action,
      'INVALID_TRANSITION',
      '已入账单据只能撤销；作废仅限未入账单据，终态不能重开',
    );
    ensure(
      before.allowed,
      before.blockers[0]?.code ?? 'LIFECYCLE_BLOCKED',
      before.blockers[0]?.message ?? '单据不能执行此操作',
    );
    ensure(
      before.token === command.input.expectedToken,
      'STALE_LIFECYCLE',
      '单据或库存已变化；原因已保留，请刷新预览并重新核对',
    );
    const effective =
      command.action === 'reverse'
        ? await resolveReverseEffectiveDate(tx, command.kind, command.id, command.input.effectiveBusinessDate)
        : null;
    await closeDocument(tx, command, before, effective);
    const after = await lifecyclePreview(tx, command);
    await audit(tx, command.actor, {
      action: scope,
      targetId: command.id,
      before: {
        ...before,
        ...(effective
          ? {
              effectiveBusinessDate: effective.defaultDate,
              effectiveBusinessDateBasis: effective.defaultBasis,
              effectiveBusinessDateSource: effective.defaultSource,
              originalEffectiveDates: effective.originalDates,
            }
          : {}),
      },
      after: {
        ...after,
        ...(effective
          ? {
              effectiveBusinessDate: effective.date,
              effectiveBusinessDateBasis: effective.basis,
              effectiveBusinessDateSource: effective.source,
              originalEffectiveDates: effective.originalDates,
            }
          : {}),
      },
    });
    await saveCommand(tx, scope, command.key, payload, command.actor, after);
    return after;
  });
}
