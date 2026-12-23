import {
  bucketSwitchPromoteResultSchema,
  bucketSwitchReasonSchema,
  type BucketSwitchBlocker,
  type BucketSwitchPromoteResult,
} from '@wms/contracts';
import type { Database, Row } from '../../../db/mysql.ts';
import { decimalToGrams, gramsToDecimal } from '../../../db/weight.ts';
import { audit, type Actor } from '../../../shared/audit.ts';
import { AppError, ensure } from '../../../shared/errors.ts';
import { replayCommand, saveCommand } from '../../../shared/idempotency.ts';
import { createOperation, lockInventoryWriter } from '../../inventory/operation.ts';
import { effectiveDateFor } from '../../inventory/effective-date.ts';
import { insertBucketJournal } from '../../inventory/bucket-journal.ts';
import { assertPeriodsOpen } from '../../accounting-periods/guard.ts';
import { activeMaster } from '../../master-data/catalogs.ts';
import { assertWarehouseOpen } from '../../stocktake/window.ts';
import {
  blocker,
  evidenceFromDetail,
  readRunDetail,
  readRunOrThrow,
  shadowTotals,
  type SwitchEvidence,
} from './shared.ts';
import { requireSwitchReady } from './cells.ts';
import { assertAggregateCellsOpen, assertBucketCellsOpen } from '../../cycle-count/guard.ts';

interface ShadowRow extends Row {
  batch_id: string | null;
  grade: string | null;
  piece_weight_grams: number;
  pieces: number;
}

const INT_MAX = 2_147_483_647;
type PromoteOutcome =
  | { result: BucketSwitchPromoteResult }
  | { stale: true; blockers: BucketSwitchBlocker[] };

async function abortedForStale(
  tx: Database,
  runId: string,
  reason: string,
  blockers: BucketSwitchBlocker[],
  actor: Actor,
  evidence: SwitchEvidence,
): Promise<void> {
  await tx.run("UPDATE stock_bucket_switch_runs SET status='aborted' WHERE id=? AND status='shadow'", [runId]);
  await audit(tx, actor, {
    action: 'stock.bucket_switch.abort',
    targetId: runId,
    before: evidence,
    after: {
      ...evidence,
      status: 'aborted',
      reason: `切换检查未通过，已自动中止：${reason}`,
      blocker: blockers.map((item) => item.message).join('；'),
    },
  });
}

/**
 * 提升：单事务、全局写锁 + run 行锁 + cell 行锁 + 水位 backstop。
 * 只把 del=0 聚合 cell 置 0；同键无实桶转正、已有实桶并入并把影子行 pieces=0 保留。
 * 校验失败时零库存写入，run 置 aborted 并留审计。
 */
export async function promoteRun(
  db: Database,
  id: string,
  input: unknown,
  key: string,
  actor: Actor,
): Promise<BucketSwitchPromoteResult> {
  const payload = bucketSwitchReasonSchema.parse(input);
  const outcome: PromoteOutcome = await db.transaction(async (tx) => {
    await lockInventoryWriter(tx);
    const replay = await replayCommand(
      tx,
      'stock.bucket-switch.promote',
      key,
      { id, ...payload },
      actor,
      bucketSwitchPromoteResultSchema,
    );
    if (replay) return { result: replay };
    await requireSwitchReady(tx);
    // F4：锁顺序固定为 run → cell（run 状态是提升唯一闸门；写入由 lockInventoryWriter 全局串行）。
    const row = await tx.get('SELECT * FROM stock_bucket_switch_runs WHERE id=? FOR UPDATE', [id]);
    if (!row) throw new AppError('BUCKET_SWITCH_RUN_NOT_FOUND', '切换运行不存在', 404);
    if (String(row.status) !== 'shadow')
      throw new AppError('BUCKET_SWITCH_NOT_PROMOTABLE', '只有仍在临时记录核对中的切换运行可以确认转换。', 409);
    const run = {
      id: String(row.id),
      warehouseCode: String(row.warehouse_code),
      ownerCode: String(row.owner_code),
      productId: String(row.product_id),
      expectedPackages: Number(row.expected_packages),
      expectedWeightGrams: decimalToGrams(row.expected_tonnes),
      watermark: Number(row.journal_watermark),
    };
    const beforeEvidence = evidenceFromDetail(await readRunDetail(tx, id));
    await activeMaster(tx, 'warehouses', run.warehouseCode);
    await activeMaster(tx, 'owners', run.ownerCode);
    await assertWarehouseOpen(tx, run.warehouseCode);
    const product = await tx.get(
      'SELECT id,code,active,inventory_eligible,source_del_flag FROM master_products WHERE id=?',
      [run.productId],
    );
    const productCode = product ? String(product.code) : '';
    if (productCode)
      await assertAggregateCellsOpen(tx, run.warehouseCode, [
        { ownerCode: run.ownerCode, productCode },
      ]);
    const stock = product
      ? await tx.get(
          `SELECT packages,weight_tonnes FROM stock_aggregate
           WHERE warehouse_code=? AND owner_code=? AND product_code=? AND source_del_flag=0 FOR UPDATE`,
          [run.warehouseCode, run.ownerCode, productCode],
        )
      : null;
    const blockers: BucketSwitchBlocker[] = [];
    if (!product || Number(product.active) !== 1 || Number(product.inventory_eligible) !== 1)
    blockers.push(blocker('BUCKET_SWITCH_NOT_LIVE', '商品不存在或已停用，不能确认转换。'));
  if (!stock)
    blockers.push(blocker('BUCKET_SWITCH_NOT_LIVE', '该库存已没有可按包数和吨数登记的余额，不能确认转换。'));
    if (stock) {
      const currentGrams = decimalToGrams(stock.weight_tonnes);
      if (Number(stock.packages) !== run.expectedPackages || currentGrams !== run.expectedWeightGrams)
      blockers.push(blocker('BUCKET_SWITCH_STALE', '按包数和吨数登记的库存已变化，切换已中止。'));
    }
    const watermark = await tx.get(
      `SELECT COALESCE(MAX(id),0) AS n FROM stock_journal
       WHERE warehouse_code=? AND owner_code=? AND product_code=?
         AND inventory_layer='aggregate' AND source_del_flag=0`,
      [run.warehouseCode, run.ownerCode, productCode],
    );
    if (Number(watermark?.n ?? 0) > run.watermark)
    blockers.push(blocker('BUCKET_SWITCH_STALE', '切换临时记录期间存在按包数和吨数登记的库存流水，切换已中止。'));
    if (blockers.length) {
      await abortedForStale(tx, run.id, payload.reason, blockers, actor, beforeEvidence);
      return { stale: true, blockers };
    }
    const rows = (await tx.all(
      `SELECT batch_id,grade,piece_weight_grams,pieces FROM stock_buckets
       WHERE switch_run_id=? AND is_shadow=1 ORDER BY batch_key,grade_key,piece_weight_grams FOR UPDATE`,
      [id],
    )) as ShadowRow[];
    const totals = await shadowTotals(tx, id);
    if (!rows.length || totals.pieces !== run.expectedPackages || totals.weightGrams !== run.expectedWeightGrams) {
    const mismatch = [blocker('BUCKET_SWITCH_STALE', '切换临时记录的合计与切换前库存不一致，切换已中止。')];
      await abortedForStale(tx, run.id, payload.reason, mismatch, actor, beforeEvidence);
      return { stale: true, blockers: mismatch };
    }
    // R1-F04：同一全局写锁事务内、任何库存/流水写入之前，对每个目标实桶完整桶键校验循环盘点暂停（含 NULL 批次/等级归一）。
    // 命中 409 CYCLE_COUNT_CELL_PAUSED：整笔事务回滚、run 保持 shadow（不置 aborted，盘点解除后可重试提升）。
    await assertBucketCellsOpen(
      tx,
      run.warehouseCode,
      rows.map((item) => ({
        ownerCode: run.ownerCode,
        productCode,
        batchId: item.batch_id,
        grade: item.grade,
        pieceWeightGrams: Number(item.piece_weight_grams),
      })),
    );
    // 提升前冻结证据：影子行会被转正/置 0，审计必须保留原键与件数。
    const before = beforeEvidence;
    const operation = await createOperation(tx, 'stock.bucket_switch', run.id, payload.reason, actor);
    const effective = await effectiveDateFor(tx, operation);
    await assertPeriodsOpen(tx, [effective.date]);
    const latest = await tx.get(
      `SELECT MAX(effective_date) AS day FROM stock_journal
       WHERE warehouse_code=? AND owner_code=? AND product_code=?
         AND inventory_layer='aggregate' AND source_del_flag=0`,
      [run.warehouseCode, run.ownerCode, productCode],
    );
    if (latest?.day != null && effective.date < String(latest.day))
    throw new AppError('BUCKET_SWITCH_EFFECTIVE_DATE_INVALID', '切换生效日期早于该库存现有流水，操作未执行。', 422);
    await tx.run(
      `INSERT INTO stock_journal(operation_id,warehouse_code,owner_code,product_code,inventory_layer,
        packages_delta,tonnes_delta,packages_before,packages_after,tonnes_before,tonnes_after,
        effective_date,effective_date_source,created_at)
       VALUES(?,?,?,?,'aggregate',?,?,?,0,?,0,?,?,UTC_TIMESTAMP(3))`,
      [
        operation.id,
        run.warehouseCode,
        run.ownerCode,
        productCode,
        -run.expectedPackages,
        gramsToDecimal(-run.expectedWeightGrams),
        run.expectedPackages,
        gramsToDecimal(run.expectedWeightGrams),
        effective.date,
        effective.source,
      ],
    );
    const changes: Array<Parameters<typeof insertBucketJournal>[3][number]> = [];
    let bucketPieces = 0;
    let bucketGrams = 0;
    for (const item of rows) {
      const grams = Number(item.piece_weight_grams);
      const pieces = Number(item.pieces);
      const real = await tx.get(
        `SELECT pieces FROM stock_buckets
         WHERE warehouse_code=? AND owner_code=? AND product_id=? AND batch_key=IFNULL(?,'')
           AND grade_key=IFNULL(?,'') AND piece_weight_grams=? AND is_shadow=0 FOR UPDATE`,
        [run.warehouseCode, run.ownerCode, run.productId, item.batch_id, item.grade, grams],
      );
      const before = real ? Number(real.pieces) : 0;
      const after = before + pieces;
  ensure(after <= INT_MAX, 'BUCKET_OVERFLOW', '切换后的件数超过系统上限，操作未执行。');
      if (real) {
        await tx.run(
          `UPDATE stock_buckets SET pieces=?,updated_at=UTC_TIMESTAMP(3)
           WHERE warehouse_code=? AND owner_code=? AND product_id=? AND batch_key=IFNULL(?,'')
             AND grade_key=IFNULL(?,'') AND piece_weight_grams=? AND is_shadow=0 AND pieces=?`,
          [after, run.warehouseCode, run.ownerCode, run.productId, item.batch_id, item.grade, grams, before],
        );
        await tx.run(
          `UPDATE stock_buckets SET pieces=0,updated_at=UTC_TIMESTAMP(3)
           WHERE warehouse_code=? AND owner_code=? AND product_id=? AND batch_key=IFNULL(?,'')
             AND grade_key=IFNULL(?,'') AND piece_weight_grams=? AND is_shadow=1 AND switch_run_id=?`,
          [run.warehouseCode, run.ownerCode, run.productId, item.batch_id, item.grade, grams, id],
        );
      } else {
        await tx.run(
          `UPDATE stock_buckets SET is_shadow=0,switch_run_id=NULL,pieces=?,updated_at=UTC_TIMESTAMP(3)
           WHERE warehouse_code=? AND owner_code=? AND product_id=? AND batch_key=IFNULL(?,'')
             AND grade_key=IFNULL(?,'') AND piece_weight_grams=? AND is_shadow=1 AND switch_run_id=?`,
          [after, run.warehouseCode, run.ownerCode, run.productId, item.batch_id, item.grade, grams, id],
        );
      }
      changes.push({
        ownerCode: run.ownerCode,
        productCode,
        productId: run.productId,
        batchId: item.batch_id,
        grade: item.grade,
        pieceWeightGrams: grams,
        piecesDelta: pieces,
        piecesBefore: before,
        piecesAfter: after,
      });
      bucketPieces += pieces;
      bucketGrams += pieces * grams;
    }
    await insertBucketJournal(tx, operation, run.warehouseCode, changes, effective);
    await tx.run(
      `UPDATE stock_aggregate SET packages=0,weight_tonnes=0
       WHERE warehouse_code=? AND owner_code=? AND product_code=? AND source_del_flag=0`,
      [run.warehouseCode, run.ownerCode, productCode],
    );
    await tx.run(
      `UPDATE stock_bucket_switch_runs SET status='promoted',promoted_operation_id=?,promoted_at=UTC_TIMESTAMP(3)
       WHERE id=? AND status='shadow'`,
      [operation.id, id],
    );
    const conserved = bucketPieces === run.expectedPackages && bucketGrams === run.expectedWeightGrams;
  ensure(conserved, 'BUCKET_SWITCH_NOT_CONSERVED', '切换前后总量不一致，操作未执行。');
    const result = bucketSwitchPromoteResultSchema.parse({
      run: await readRunOrThrow(tx, id),
      operationId: operation.id,
      aggregate: { packages: 0, weightGrams: 0 },
      bucket: { pieces: bucketPieces, weightGrams: bucketGrams },
      conserved,
    });
    await audit(tx, actor, {
      action: 'stock.bucket_switch.promote',
      targetId: id,
      before,
      after: {
        ...before,
        status: 'promoted',
        packages: 0,
        weightGrams: 0,
        aggregatePackages: 0,
        aggregateWeightGrams: 0,
        watermark: Number(watermark?.n ?? 0),
        reason: payload.reason,
        operationId: operation.id,
        bucketPieces,
        bucketWeightGrams: bucketGrams,
      },
    });
    await saveCommand(tx, 'stock.bucket-switch.promote', key, { id, ...payload }, actor, result);
    return { result };
  });
  if ('stale' in outcome)
    throw new AppError(
      'BUCKET_SWITCH_STALE',
      outcome.blockers.map((item) => item.message).join('；') || '切换检查未通过，已中止',
      409,
      { blockers: outcome.blockers },
    );
  return outcome.result;
}
