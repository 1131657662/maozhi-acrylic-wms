import { randomUUID } from 'node:crypto';
import { correctionInputSchema, correctionSchema, type CorrectionInput, type CorrectionTarget } from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { gramsToDecimal } from '../../db/weight.ts';
import { audit, type Actor } from '../../shared/audit.ts';
import { replayCommand, saveCommand } from '../../shared/idempotency.ts';
import { allocateNumber } from '../document-numbering/service.ts';
import { createOperation, lockInventoryWriter } from '../inventory/operation.ts';
import { resolveCorrectionEffectiveDate } from '../inventory/effective-date.ts';
import { postInboundLines, postPreparedInventory } from '../inventory/posting.ts';
import { postOutboundBuckets, type OutboundBucketChange } from '../inventory/outbound-bucket-posting.ts';
import { postInboundBucketDeltas, type InboundBucketChange } from '../inventory/bucket-posting.ts';
import { prepareCorrection } from './prepare.ts';
import { readCorrection } from './read.ts';
import { settleCorrectedOutbound } from './settle-outbound.ts';
import { AppError } from '../../shared/errors.ts';
import { correctionNetZeroReady } from '../../db/schema-support.ts';

interface Command extends CorrectionTarget {
  input: CorrectionInput;
  key: string;
  actor: Actor;
}
type Prepared = Awaited<ReturnType<typeof prepareCorrection>>;
async function saveHeader(db: Database, command: Command, prepared: Prepared) {
  const id = randomUUID(),
    number = await allocateNumber(db, 'correction');
  const operation = await createOperation(db, 'stock.correct', id, command.input.reason, command.actor);
  const ref = command.kind === 'inbound' ? 'inbound_receipt_id' : 'outbound_order_id';
  await db.run(
    `INSERT INTO document_corrections(id,number,${ref},previous_correction_id,revision,reason,actor,created_at,operation_id)
    VALUES(?,?,?,?,?,?,?,UTC_TIMESTAMP(3),?)`,
    [
      id,
      number,
      command.id,
      command.input.previousCorrectionId,
      prepared.summary.revision + 1,
      command.input.reason,
      command.actor.username,
      operation.id,
    ],
  );
  return { id, operation };
}
async function saveLines(
  db: Database,
  target: { kind: Command['kind']; correctionId: string },
  lines: Prepared['lines'],
) {
  const ref = target.kind === 'inbound' ? 'inbound_line_id' : 'outbound_line_id';
  const netZeroReady = await correctionNetZeroReady(db);
  for (const line of lines) {
    // R1-F07（T-01）：行级 before/after/delta = Σ桶；逐桶可互相抵消导致行级包/吨差为 0。
    // 净零逐桶更正（入/出库统一）仍写行级汇总行（068 放宽 correction_line_nonzero）作为详情/历史链/审计锚点；
    // 服务层在此校验“包 delta≠0 OR 吨 delta≠0 OR 逐桶存在非零变化且 Σ桶 delta=行 delta”。
    const bucketList = line.buckets ?? [];
    const bucketChanged = bucketList.some((b) => b.delta.packages !== 0 || b.delta.weightGrams !== 0);
    if (bucketList.length) {
      const sumPackages = bucketList.reduce((sum, b) => sum + b.delta.packages, 0);
      const sumWeightGrams = bucketList.reduce((sum, b) => sum + b.delta.weightGrams, 0);
      if (sumPackages !== line.delta.packages || sumWeightGrams !== line.delta.weightGrams)
        throw new AppError('CORRECTION_BUCKET_INVALID', '件重明细的差额合计与整行差额不一致，不能保存更正。请逐项核对单件重量和件数。', 422);
    }
    if (line.delta.packages === 0 && line.delta.weightGrams === 0) {
      if (!(line.measureMode === 'piece_weight' && bucketChanged))
        throw new AppError('CORRECTION_NO_CHANGE', '数量与件重明细均未变化，无需更正。', 422);
      if (!netZeroReady)
        throw new AppError(
          'SCHEMA_NOT_MIGRATED',
          '当前系统版本暂不支持按件重净额更正，请联系管理员完成升级后再试。',
          409,
        );
    }
    await db.run(
      `INSERT INTO document_correction_lines
    (correction_id,product_code,${ref},original_line_id,packages_before,packages_after,tonnes_before,tonnes_after,packages_delta,tonnes_delta,shipment_line_id)
    VALUES(?,?,?,?,?,?,?,?,?,?,?)`,
      [
        target.correctionId,
        line.productCode,
        line.originalLineId,
        line.originalLineId,
        line.before.packages,
        line.after.packages,
        gramsToDecimal(line.before.weightGrams),
        gramsToDecimal(line.after.weightGrams),
        line.delta.packages,
        gramsToDecimal(line.delta.weightGrams),
        line.shipmentLineId,
      ],
    );
  }
}
async function saveBucketLines(
  db: Database,
  command: Command,
  correctionId: string,
  ownerCode: string,
  lines: Prepared['lines'],
): Promise<OutboundBucketChange[]> {
  const bucketLines = lines.filter((line) => line.measureMode === 'piece_weight');
  if (!bucketLines.length) return [];
  const ids = bucketLines.map((line) => line.originalLineId);
  const rows = await db.all(
    `SELECT id,product_id AS productId FROM outbound_lines WHERE order_id=? AND id IN (${ids.map(() => '?').join(',')})`,
    [command.id, ...ids],
  );
  const productByLine = new Map(
    rows.map((row) => [String(row.id), row.productId == null ? null : String(row.productId)]),
  );
  const changes: OutboundBucketChange[] = [];
  for (const line of bucketLines) {
    const productId = productByLine.get(line.originalLineId);
    if (!productId) throw new AppError('CORRECTION_LINE_INVALID', '更正行不属于本单', 422);
    for (const bucket of line.buckets ?? []) {
      await db.run(
        `INSERT INTO document_correction_bucket_lines
          (correction_id,outbound_line_id,shipment_line_id,owner_code,product_id,batch_id,grade,
           piece_weight_grams,pieces_before,pieces_after,pieces_delta)
        VALUES(?,?,?,?,?,?,?,?,?,?,?)`,
        [
          correctionId,
          line.originalLineId,
          line.shipmentLineId,
          ownerCode,
          productId,
          bucket.batchId,
          bucket.grade,
          bucket.pieceWeightGrams,
          bucket.before.packages,
          bucket.after.packages,
          bucket.delta.packages,
        ],
      );
      changes.push({
        ownerCode,
        sourceLineId: line.originalLineId,
        productCode: line.productCode,
        productId,
        batchId: bucket.batchId,
        grade: bucket.grade,
        pieceWeightGrams: bucket.pieceWeightGrams,
        // 少发=回补桶（正），超发=继续扣桶（负）。
        piecesDelta: -bucket.delta.packages,
      });
    }
  }
  return changes;
}
/** P3-3b2c：入库件重行的逐桶差额；桶键/商品由原行与请求桶键派生，不信任客户端汇总。 */
async function inboundBucketChanges(
  db: Database,
  command: Command,
  ownerCode: string,
  lines: Prepared['lines'],
): Promise<InboundBucketChange[]> {
  const bucketLines = lines.filter((line) => line.measureMode === 'piece_weight');
  if (!bucketLines.length) return [];
  const ids = bucketLines.map((line) => line.originalLineId);
  const rows = await db.all(
    `SELECT id,product_id AS productId FROM inbound_lines
    WHERE receipt_id=? AND source_del_flag=0 AND id IN (${ids.map(() => '?').join(',')})`,
    [command.id, ...ids],
  );
  const productByLine = new Map(
    rows.map((row) => [String(row.id), row.productId == null ? null : String(row.productId)]),
  );
  const changes: InboundBucketChange[] = [];
  for (const line of bucketLines) {
    const productId = productByLine.get(line.originalLineId);
    if (!productId) throw new AppError('CORRECTION_LINE_INVALID', '更正行不属于本单', 422);
    for (const bucket of line.buckets ?? []) {
      changes.push({
        ownerCode,
        sourceLineId: line.originalLineId,
        productCode: line.productCode,
        productId,
        batchId: bucket.batchId,
        grade: bucket.grade,
        pieceWeightGrams: bucket.pieceWeightGrams,
        // 入库更正：加件为正差额，减件为负差额。
        piecesDelta: bucket.delta.packages,
      });
    }
  }
  return changes;
}
async function execute(db: Database, command: Command) {
  const prepared = await prepareCorrection(db, command, command.input);
  // P3-0c：先定归属日（显式日期合法性与非未来校验在这里失败，不写任何更正行）。
  const effective = await resolveCorrectionEffectiveDate(
    db,
    command.kind,
    command.id,
    prepared.lines,
    command.input.effectiveBusinessDate,
  );
  const { id, operation } = await saveHeader(db, command, prepared);
  await saveLines(db, { kind: command.kind, correctionId: id }, prepared.lines);
  const bucketChanges =
    command.kind === 'outbound'
      ? await saveBucketLines(db, command, id, prepared.owner, prepared.lines)
      : await inboundBucketChanges(db, command, prepared.owner, prepared.lines);
  const attribution = { date: effective.date, source: effective.source };
  if (command.kind === 'inbound') {
    const aggregate = prepared.lines.filter((line) => line.measureMode !== 'piece_weight');
    if (aggregate.length)
      await postInboundLines(db, {
        operation,
        warehouse: prepared.warehouse,
        effective: attribution,
        changes: aggregate.map((line) => ({
          ownerCode: prepared.owner,
          productCode: line.productCode,
          sourceLineId: line.originalLineId,
          packagesDelta: line.delta.packages,
          weightDeltaGrams: line.delta.weightGrams,
        })),
      });
    if (bucketChanges.length)
      await postInboundBucketDeltas(db, {
        operation,
        warehouse: prepared.warehouse,
        inboundReceiptId: null,
        correctionId: id,
        changes: bucketChanges,
        effective: attribution,
      });
  } else {
    if (prepared.posted.length)
      await postPreparedInventory(db, {
        operation,
        warehouse: prepared.warehouse,
        changes: prepared.posted,
        effective: attribution,
      });
    await postOutboundBuckets(db, {
      operation,
      warehouse: prepared.warehouse,
      orderId: null,
      correctionId: id,
      changes: bucketChanges,
      effective: attribution,
    });
  }
  const table = command.kind === 'inbound' ? 'inbound_receipts' : 'outbound_orders';
  const version = command.kind === 'outbound' ? ',revision=revision+1' : '';
  await db.run(`UPDATE ${table} SET correction_revision=correction_revision+1${version} WHERE id=?`, [command.id]);
  if (command.kind === 'outbound')
    await settleCorrectedOutbound(db, command.id, {
      before: prepared.state,
      actor: command.actor,
      correctionId: id,
      correctionReason: command.input.reason,
    });
  const after = await readCorrection(db, id);
  await audit(db, command.actor, {
    action: 'stock.correct',
    targetId: id,
    before: {
      ...prepared.summary,
      effectiveBusinessDate: effective.defaultDate,
      effectiveBusinessDateBasis: effective.defaultBasis,
      effectiveBusinessDateSource: effective.defaultSource,
      originalEffectiveDates: effective.originalDates,
    },
    after: {
      ...after,
      effectiveBusinessDate: effective.date,
      effectiveBusinessDateBasis: effective.basis,
      effectiveBusinessDateSource: effective.source,
      originalEffectiveDates: effective.originalDates,
    },
  });
  return after;
}
export async function createCorrection(db: Database, command: Command) {
  const input = correctionInputSchema.parse(command.input);
  if (new Set(input.lines.map((l) => l.originalLineId)).size !== input.lines.length)
    throw new AppError('CORRECTION_ORDER_LINE_DUPLICATE', '该订单行在本单已更正，请为另一批发货另开更正单', 422);
  return db.transaction(async (tx) => {
    await lockInventoryWriter(tx);
    const scope = 'correction.create',
      payload = { kind: command.kind, id: command.id, ...input };
    const previous = await replayCommand(tx, scope, command.key, payload, command.actor, correctionSchema);
    if (previous) return previous;
    const result = await execute(tx, { ...command, input });
    await saveCommand(tx, scope, command.key, payload, command.actor, result);
    return result;
  });
}
