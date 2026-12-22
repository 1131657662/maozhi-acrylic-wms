import { randomUUID } from 'node:crypto';
import {
  bucketSwitchRetrySchema,
  bucketSwitchRunDetailSchema,
  type BucketSwitchCandidate,
} from '@wms/contracts';
import type { Database, Row } from '../../../db/mysql.ts';
import { gramsToDecimal } from '../../../db/weight.ts';
import { audit, type Actor } from '../../../shared/audit.ts';
import { AppError } from '../../../shared/errors.ts';
import { replayCommand, saveCommand } from '../../../shared/idempotency.ts';
import { lockInventoryWriter } from '../../inventory/operation.ts';
import { activeMaster } from '../../master-data/catalogs.ts';
import { assertWarehouseOpen } from '../../stocktake/window.ts';
import { assertReconciled, resolveCandidates } from './candidates.ts';
import { loadCellForWrite, requireSwitchReady } from './cells.ts';
import { bucketKey, emptyEvidence, evidenceFromDetail, readRunDetail, watermarkOf } from './shared.ts';

interface OldShadowRow extends Row {
  batch_id: string | null;
  grade: string | null;
  piece_weight_grams: number;
  pieces: number;
}

/**
 * 接管（重开）：旧 run 必须 aborted，或 shadow 且显式放弃。
 * 旧 run → superseded 并写链接；影子行原地改归属/件数，不再候选置 0 保留；新键插入；零删除。
 */
export async function retryRun(
  db: Database,
  id: string,
  input: unknown,
  key: string,
  actor: Actor,
) {
  const payload = bucketSwitchRetrySchema.parse(input);
  return db.transaction(async (tx) => {
    await lockInventoryWriter(tx);
    const replay = await replayCommand(
      tx,
      'stock.bucket-switch.retry',
      key,
      { id, ...payload },
      actor,
      bucketSwitchRunDetailSchema,
    );
    if (replay) return replay;
    await requireSwitchReady(tx);
    const old = await tx.get('SELECT * FROM stock_bucket_switch_runs WHERE id=? FOR UPDATE', [id]);
    if (!old) throw new AppError('BUCKET_SWITCH_RUN_NOT_FOUND', '切换运行不存在', 404);
    const oldStatus = String(old.status);
    if (oldStatus !== 'aborted' && oldStatus !== 'shadow')
      throw new AppError('BUCKET_SWITCH_NOT_RETRYABLE', '已确认转换的切换运行不能再次重新处理。', 409);
    if (oldStatus === 'shadow' && !payload.abandonShadow)
    throw new AppError(
      'BUCKET_SWITCH_NOT_RETRYABLE',
      '切换临时记录仍在核对中；如确认放弃当前核对记录，请勾选确认后再重新处理。',
      409,
    );
    // 接管会原地改写旧影子行；先把旧 run 的键/件数/expected/水位冻结进审计证据（F3）。
    const oldEvidence = evidenceFromDetail(await readRunDetail(tx, id));
    const product = await tx.get('SELECT code FROM master_products WHERE id=?', [String(old.product_id)]);
    if (!product) throw new AppError('BUCKET_SWITCH_NOT_LIVE', '商品不存在，不能重新处理这次切换。', 422);
    const productCode = String(product.code);
    await activeMaster(tx, 'warehouses', String(old.warehouse_code));
    await activeMaster(tx, 'owners', String(old.owner_code));
    await assertWarehouseOpen(tx, String(old.warehouse_code));
    const cell = await loadCellForWrite(tx, {
      warehouseCode: String(old.warehouse_code),
      ownerCode: String(old.owner_code),
      productCode,
    });
    if (cell.packages === 0 && cell.weightGrams === 0)
    throw new AppError('BUCKET_SWITCH_NOT_LIVE', '该库存余额为 0，没有可按包数和吨数登记的库存可切换。', 422);
    const other = await tx.get(
      `SELECT id FROM stock_bucket_switch_runs
       WHERE status='shadow' AND warehouse_code=? AND owner_code=? AND product_id=? AND id<>? LIMIT 1`,
      [cell.warehouseCode, cell.ownerCode, cell.productId, id],
    );
    if (other) throw new AppError('BUCKET_SWITCH_IN_PROGRESS', '该库存已有其它进行中的切换运行', 409);
    const resolved = await resolveCandidates(tx, cell, payload.sourceType, payload.candidates);
    assertReconciled(resolved.blockers);
    const watermark = await watermarkOf(tx, cell);
    const newId = randomUUID();
    await tx.run(
      `INSERT INTO stock_bucket_switch_runs
        (id,warehouse_code,owner_code,product_id,source_del_flag,expected_packages,expected_tonnes,
         journal_watermark,status,created_by,created_at,reopened_from_run_id)
       VALUES(?,?,?,?,0,?,?,?,'shadow',?,UTC_TIMESTAMP(3),?)`,
      [
        newId,
        cell.warehouseCode,
        cell.ownerCode,
        cell.productId,
        cell.packages,
        gramsToDecimal(cell.weightGrams),
        watermark,
        actor.username,
        id,
      ],
    );
    const oldRows = (await tx.all(
      `SELECT batch_id,grade,piece_weight_grams,pieces FROM stock_buckets
       WHERE switch_run_id=? AND is_shadow=1
       ORDER BY batch_key,grade_key,piece_weight_grams FOR UPDATE`,
      [id],
    )) as OldShadowRow[];
    const wanted = new Map<string, BucketSwitchCandidate>(
      resolved.rows.map((row) => [bucketKey(row), row as BucketSwitchCandidate]),
    );
    for (const row of oldRows) {
      const grams = Number(row.piece_weight_grams);
      const key = bucketKey({
        batchId: row.batch_id,
        grade: row.grade,
        pieceWeightGrams: grams,
      });
      const candidate = wanted.get(key);
      if (candidate) {
        await tx.run(
          `UPDATE stock_buckets SET switch_run_id=?,pieces=?,updated_at=UTC_TIMESTAMP(3)
           WHERE warehouse_code=? AND owner_code=? AND product_id=? AND batch_key=IFNULL(?,'')
             AND grade_key=IFNULL(?,'') AND piece_weight_grams=? AND is_shadow=1`,
          [newId, candidate.pieces, cell.warehouseCode, cell.ownerCode, cell.productId, row.batch_id, row.grade, grams],
        );
        wanted.delete(key);
      } else {
        await tx.run(
          `UPDATE stock_buckets SET pieces=0,updated_at=UTC_TIMESTAMP(3)
           WHERE warehouse_code=? AND owner_code=? AND product_id=? AND batch_key=IFNULL(?,'')
             AND grade_key=IFNULL(?,'') AND piece_weight_grams=? AND is_shadow=1 AND switch_run_id=?`,
          [cell.warehouseCode, cell.ownerCode, cell.productId, row.batch_id, row.grade, grams, id],
        );
      }
    }
    for (const candidate of wanted.values()) {
      const existing = await tx.get(
        `SELECT b.pieces,b.switch_run_id,r.status
         FROM stock_buckets b LEFT JOIN stock_bucket_switch_runs r ON r.id=b.switch_run_id
         WHERE b.warehouse_code=? AND b.owner_code=? AND b.product_id=? AND b.batch_key=IFNULL(?,'')
           AND b.grade_key=IFNULL(?,'') AND b.piece_weight_grams=? AND b.is_shadow=1 FOR UPDATE`,
        [
          cell.warehouseCode,
          cell.ownerCode,
          cell.productId,
          candidate.batchId,
          candidate.grade,
          candidate.pieceWeightGrams,
        ],
      );
      if (existing) {
        const reusable =
          Number(existing.pieces) === 0 &&
          ['promoted', 'aborted', 'superseded'].includes(String(existing.status));
        if (!reusable)
    throw new AppError('BUCKET_SWITCH_IN_PROGRESS', '所选货物仍被其他库存切换的临时记录占用，请刷新后重试。', 409);
        await tx.run(
          `UPDATE stock_buckets SET switch_run_id=?,pieces=?,updated_at=UTC_TIMESTAMP(3)
           WHERE warehouse_code=? AND owner_code=? AND product_id=? AND batch_key=IFNULL(?,'')
             AND grade_key=IFNULL(?,'') AND piece_weight_grams=? AND is_shadow=1`,
          [
            newId,
            candidate.pieces,
            cell.warehouseCode,
            cell.ownerCode,
            cell.productId,
            candidate.batchId,
            candidate.grade,
            candidate.pieceWeightGrams,
          ],
        );
      } else {
        await tx.run(
          `INSERT INTO stock_buckets
            (warehouse_code,owner_code,product_id,batch_id,grade,piece_weight_grams,pieces,is_shadow,
             switch_run_id,created_at,updated_at)
           VALUES(?,?,?,?,?,?,?,1,?,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`,
          [
            cell.warehouseCode,
            cell.ownerCode,
            cell.productId,
            candidate.batchId,
            candidate.grade,
            candidate.pieceWeightGrams,
            candidate.pieces,
            newId,
          ],
        );
      }
    }
    await tx.run(
      `UPDATE stock_bucket_switch_runs SET status='superseded',superseded_by_run_id=?,superseded_at=UTC_TIMESTAMP(3),
        superseded_by=? WHERE id=? AND status=?`,
      [newId, actor.username, id, oldStatus],
    );
    const detail = await readRunDetail(tx, newId);
    const newEvidence = evidenceFromDetail(detail);
    await audit(tx, actor, {
      action: 'stock.bucket_switch.create',
      targetId: newId,
      before: emptyEvidence(cell),
      after: {
        ...newEvidence,
        packages: cell.packages,
        weightGrams: cell.weightGrams,
        reason: payload.reason,
        reopenedFromRunId: id,
      },
    });
    await audit(tx, actor, {
      action: 'stock.bucket_switch.supersede',
      targetId: id,
      before: oldEvidence,
      after: {
        ...newEvidence,
        status: 'superseded',
        packages: cell.packages,
        weightGrams: cell.weightGrams,
        reason: payload.reason,
        supersededByRunId: newId,
      },
    });
    await saveCommand(tx, 'stock.bucket-switch.retry', key, { id, ...payload }, actor, detail);
    return detail;
  });
}
