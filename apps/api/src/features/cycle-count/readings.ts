import {
  saveCycleBucketReadingSchema,
  saveCycleReadingSchema,
  cycleCountLineSchema,
  type SaveCycleBucketReading,
  type SaveCycleReading,
} from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { gramsToDecimal } from '../../db/weight.ts';
import { p3_0eReady } from '../../db/schema-support.ts';
import { audit, type Actor } from '../../shared/audit.ts';
import { AppError, ensureStatus } from '../../shared/errors.ts';
import { replayCommand, saveCommand } from '../../shared/idempotency.ts';
import { aggregateLine, aggregateReadingLine, bucketLine, bucketReadingLine, getCycleCount } from './read-model.ts';
import { validateEstimatedWeight } from '../stocktake/weight-source.ts';

const notMigrated = () =>
  new AppError('SCHEMA_NOT_MIGRATED', '当前系统还需完成升级后才能使用循环盘点功能，请联系管理员处理。', 409);

interface ReadingCommand<T> {
  id: string;
  input: T;
  key: string;
  actor: Actor;
}

async function countingHeader(db: Database, id: string) {
  const head = await getCycleCount(db, id);
  ensureStatus(head.status === 'counting', 'CYCLE_COUNT_CLOSED', '循环盘点已完成或作废，不能重新录入');
  return head;
}

export async function saveCycleReading(db: Database, command: ReadingCommand<unknown>) {
  const input = saveCycleReadingSchema.parse(command.input) as SaveCycleReading;
  const { id, key, actor } = command;
  const weightSource = input.weightSource ?? 'manual';
  return db.transaction(async (tx) => {
    if (!(await p3_0eReady(tx))) throw notMigrated();
    await tx.get('SELECT id FROM cycle_counts WHERE id=? FOR UPDATE', [id]);
    const replay = await replayCommand(
      tx,
      'cycle_count.reading',
      key,
      // 幂等指纹保持旧客户端请求形状（未传 weightSource 时不补键），旧重试仍可重放。
      { id, ...input },
      actor,
      cycleCountLineSchema,
    );
    if (replay) return replay;
    const head = await countingHeader(tx, id);
    ensureStatus(
      head.inventoryLayer === 'aggregate',
      'CYCLE_COUNT_LAYER_MISMATCH',
      '这张单按件重盘点，请逐项填写实盘件数。',
      422,
    );
    const row = await aggregateReadingLine(tx, id, input.ownerCode, input.productCode);
    ensureStatus(row, 'CYCLE_COUNT_LINE_MISSING', '该商品不在本次抽盘范围中', 422);
    ensureStatus(Number(row.revision) === input.expectedRevision, 'STALE_READING', '该行已被修改，输入已保留；请刷新并核对后重试');
    const before = aggregateLine(row);
    // P19：循环盘点聚合层重量来源（与全仓盘点同一公式/舍入/手工规则；桶层不适用）。
    if (weightSource === 'estimated')
      validateEstimatedWeight({
        snapshotWeightGrams: before.snapshot.weightGrams,
        snapshotPackages: before.snapshot.packages,
        actualPackages: input.actual.packages,
        actualWeightGrams: input.actual.weightGrams,
      });
    await tx.run(
      `UPDATE cycle_count_readings SET packages=?,weight_tonnes=?,weight_source=?,revision=revision+1,updated_by=?,updated_at=UTC_TIMESTAMP(3)
       WHERE cycle_count_id=? AND owner_code=? AND product_code=?`,
      [
        input.actual.packages,
        gramsToDecimal(input.actual.weightGrams),
        weightSource,
        actor.username,
        id,
        input.ownerCode,
        input.productCode,
      ],
    );
    await tx.run('UPDATE cycle_counts SET revision=revision+1 WHERE id=?', [id]);
    const after = aggregateLine((await aggregateReadingLine(tx, id, input.ownerCode, input.productCode))!);
    await audit(tx, actor, {
      action: 'cycle_count.reading',
      targetId: id,
      before: {
        ownerName: before.ownerName,
        productName: before.productName,
        packages: before.actual?.packages ?? null,
        weightGrams: before.actual?.weightGrams ?? null,
      },
      after: {
        ownerName: after.ownerName,
        productName: after.productName,
        packages: after.actual?.packages ?? null,
        weightGrams: after.actual?.weightGrams ?? null,
      },
    });
    await saveCommand(tx, 'cycle_count.reading', key, { id, ...input }, actor, after);
    return after;
  });
}

export async function saveCycleBucketReading(db: Database, command: ReadingCommand<unknown>) {
  const input = saveCycleBucketReadingSchema.parse(command.input) as SaveCycleBucketReading;
  const { id, key, actor } = command;
  return db.transaction(async (tx) => {
    if (!(await p3_0eReady(tx))) throw notMigrated();
    await tx.get('SELECT id FROM cycle_counts WHERE id=? FOR UPDATE', [id]);
    const replay = await replayCommand(
      tx,
      'cycle_count.bucket-reading',
      key,
      { id, ...input },
      actor,
      cycleCountLineSchema,
    );
    if (replay) return replay;
    const head = await countingHeader(tx, id);
    ensureStatus(
      head.inventoryLayer === 'bucket',
      'CYCLE_COUNT_LAYER_MISMATCH',
      '这张单按包数和吨数盘点，请填写实盘包数和总吨数。',
      422,
    );
    const row = await bucketReadingLine(tx, id, input);
    ensureStatus(
      row,
      'CYCLE_COUNT_LINE_MISSING',
      '这项件重明细不在本次抽盘范围内。请刷新盘点单，核对要录入的商品和单件重量。',
      422,
    );
    ensureStatus(Number(row.revision) === input.expectedRevision, 'STALE_READING', '该行已被修改，输入已保留；请刷新并核对后重试');
    const before = bucketLine(row);
    await tx.run(
      `UPDATE cycle_count_bucket_readings SET pieces=?,revision=revision+1,updated_by=?,updated_at=UTC_TIMESTAMP(3)
       WHERE cycle_count_id=? AND owner_code=? AND product_code=?
         AND batch_key=IFNULL(?,'') AND grade_key=IFNULL(?,'') AND piece_weight_grams=?`,
      [input.pieces, actor.username, id, input.ownerCode, input.productCode, input.batchId, input.grade, input.pieceWeightGrams],
    );
    await tx.run('UPDATE cycle_counts SET revision=revision+1 WHERE id=?', [id]);
    const after = bucketLine((await bucketReadingLine(tx, id, input))!);
    await audit(tx, actor, {
      action: 'cycle_count.reading',
      targetId: id,
      before: {
        ownerName: before.ownerName,
        productName: before.productName,
        packages: before.actual?.packages ?? null,
        weightGrams: before.actual?.weightGrams ?? null,
      },
      after: {
        ownerName: after.ownerName,
        productName: after.productName,
        packages: after.actual?.packages ?? null,
        weightGrams: after.actual?.weightGrams ?? null,
      },
    });
    await saveCommand(tx, 'cycle_count.bucket-reading', key, { id, ...input }, actor, after);
    return after;
  });
}
