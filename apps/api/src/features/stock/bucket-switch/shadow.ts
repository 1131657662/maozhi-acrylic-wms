import { randomUUID } from 'node:crypto';
import { bucketSwitchCreateSchema, bucketSwitchRunDetailSchema, type BucketSwitchCreate } from '@wms/contracts';
import type { Database } from '../../../db/mysql.ts';
import { gramsToDecimal } from '../../../db/weight.ts';
import { audit, type Actor } from '../../../shared/audit.ts';
import { AppError } from '../../../shared/errors.ts';
import { replayCommand, saveCommand } from '../../../shared/idempotency.ts';
import { lockInventoryWriter } from '../../inventory/operation.ts';
import { activeMaster } from '../../master-data/catalogs.ts';
import { assertWarehouseOpen } from '../../stocktake/window.ts';
import { assertReconciled, resolveCandidates } from './candidates.ts';
import { loadCellForWrite, requireSwitchReady } from './cells.ts';
import { emptyEvidence, evidenceFromDetail, readRunDetail, watermarkOf } from './shared.ts';

function inProgress(): AppError {
  return new AppError(
    'BUCKET_SWITCH_IN_PROGRESS',
    '该库存已有进行中的切换，请先完成、中止或继续处理这次切换。',
    409,
  );
}

/**
 * 建影子 run：写 run + 影子桶（is_shadow=1），不写流水、不改聚合。
 * 同业务键复用 0 件影子行，不插入重复；历史非 promoted 影子行必须先走接管。
 */
export async function createShadowRun(
  db: Database,
  input: BucketSwitchCreate,
  key: string,
  actor: Actor,
) {
  const payload = bucketSwitchCreateSchema.parse(input);
  return db.transaction(async (tx) => {
    await lockInventoryWriter(tx);
    const replay = await replayCommand(
      tx,
      'stock.bucket-switch.create',
      key,
      payload,
      actor,
      bucketSwitchRunDetailSchema,
    );
    if (replay) return replay;
    await requireSwitchReady(tx);
    await activeMaster(tx, 'warehouses', payload.warehouseCode);
    await activeMaster(tx, 'owners', payload.ownerCode);
    await assertWarehouseOpen(tx, payload.warehouseCode);
    const cell = await loadCellForWrite(tx, payload);
    if (cell.packages === 0 && cell.weightGrams === 0)
      throw new AppError('BUCKET_SWITCH_NOT_LIVE', '该库存余额为 0，没有可按包数和吨数登记的库存可切换。', 422);
    if (cell.packages !== payload.expectedPackages || cell.weightGrams !== payload.expectedWeightGrams)
      throw new AppError('BUCKET_SWITCH_STALE', '库存已变化，输入已保留；请刷新预检后重试', 409);
    const active = await tx.get(
      `SELECT r.id FROM stock_bucket_switch_runs r JOIN master_products p ON p.id=r.product_id
       WHERE r.status='shadow' AND r.warehouse_code=? AND r.owner_code=? AND p.code=? LIMIT 1`,
      [payload.warehouseCode, payload.ownerCode, payload.productCode],
    );
    if (active) throw inProgress();
    // 非 shadow 的 0 件影子行可以原地复用；只有未完成 run 里仍有件数的影子行才要求先接管。
    const orphan = await tx.get(
      `SELECT 1 AS hit FROM stock_buckets b JOIN stock_bucket_switch_runs r ON r.id=b.switch_run_id
       WHERE b.is_shadow=1 AND b.warehouse_code=? AND b.owner_code=? AND b.product_id=?
         AND b.pieces>0 AND r.status IN ('aborted','superseded') LIMIT 1`,
      [payload.warehouseCode, payload.ownerCode, cell.productId],
    );
    if (orphan)
      throw new AppError(
        'BUCKET_SWITCH_IN_PROGRESS',
        '该库存存在未完成的切换临时记录，请从历史切换记录中继续处理。',
        409,
      );
    const resolved = await resolveCandidates(tx, cell, payload.sourceType, payload.candidates);
    assertReconciled(resolved.blockers);
    const watermark = await watermarkOf(tx, cell);
    const id = randomUUID();
    await tx.run(
      `INSERT INTO stock_bucket_switch_runs
        (id,warehouse_code,owner_code,product_id,source_del_flag,expected_packages,expected_tonnes,
         journal_watermark,status,created_by,created_at)
       VALUES(?,?,?,?,0,?,?,?,'shadow',?,UTC_TIMESTAMP(3))`,
      [
        id,
        cell.warehouseCode,
        cell.ownerCode,
        cell.productId,
        cell.packages,
        gramsToDecimal(cell.weightGrams),
        watermark,
        actor.username,
      ],
    );
    for (const row of resolved.rows) {
      await tx.run(
        `INSERT INTO stock_buckets
          (warehouse_code,owner_code,product_id,batch_id,grade,piece_weight_grams,pieces,is_shadow,
           switch_run_id,created_at,updated_at)
         VALUES(?,?,?,?,?,?,?,1,?,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))
         ON DUPLICATE KEY UPDATE switch_run_id=VALUES(switch_run_id),pieces=VALUES(pieces),
           updated_at=VALUES(updated_at)`,
        [
          cell.warehouseCode,
          cell.ownerCode,
          cell.productId,
          row.batchId,
          row.grade,
          row.pieceWeightGrams,
          row.pieces,
          id,
        ],
      );
    }
    const detail = await readRunDetail(tx, id);
    const evidence = evidenceFromDetail(detail);
    await audit(tx, actor, {
      action: 'stock.bucket_switch.create',
      targetId: id,
      before: emptyEvidence(cell),
      after: {
        ...evidence,
        packages: cell.packages,
        weightGrams: cell.weightGrams,
        reason: payload.reason,
        sourceType: payload.sourceType,
        candidates: resolved.rows.length,
      },
    });
    await saveCommand(tx, 'stock.bucket-switch.create', key, payload, actor, detail);
    return detail;
  });
}
