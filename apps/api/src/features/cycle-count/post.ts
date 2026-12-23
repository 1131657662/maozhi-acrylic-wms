import { cycleCountRowSchema, postCycleCountSchema } from '@wms/contracts';
import type { Database, Row } from '../../db/mysql.ts';
import { decimalToGrams, gramsToDecimal } from '../../db/weight.ts';
import { p3_0eReady } from '../../db/schema-support.ts';
import { audit, type Actor } from '../../shared/audit.ts';
import { AppError, ensureStatus } from '../../shared/errors.ts';
import { replayCommand, saveCommand } from '../../shared/idempotency.ts';
import { createOperation, lockInventoryWriter, type InventoryOperation } from '../inventory/operation.ts';
import { effectiveDateFor, type EffectiveDate } from '../inventory/effective-date.ts';
import { insertBucketJournal, type BucketJournalChange } from '../inventory/bucket-journal.ts';
import { assertPeriodsOpen } from '../accounting-periods/guard.ts';
import { assertNoShadowSwitch } from '../stock/bucket-switch/guard.ts';
import { cycleCountPreview } from './preview.ts';
import { getCycleCount } from './read-model.ts';

interface PostCommand {
  id: string;
  input: unknown;
  key: string;
  actor: Actor;
}

const INT_MAX = 2_147_483_647;
const notMigrated = () =>
  new AppError('SCHEMA_NOT_MIGRATED', '当前系统还需完成升级后才能使用循环盘点功能，请联系管理员处理。', 409);

async function aggregateChanges(db: Database, id: string): Promise<Row[]> {
  return db.all(
    `SELECT s.owner_code,s.product_code,p.id AS product_id,s.packages,s.weight_tonnes,
      r.packages AS actual_packages,r.weight_tonnes AS actual_tonnes
     FROM cycle_count_snapshots s JOIN cycle_count_readings r USING(cycle_count_id,owner_code,product_code)
     JOIN master_products p ON p.code=s.product_code
     WHERE s.cycle_count_id=? AND r.packages IS NOT NULL AND (r.packages<>s.packages OR r.weight_tonnes<>s.weight_tonnes)
     ORDER BY s.owner_code,s.product_code`,
    [id],
  );
}

/** 聚合层差异回写：只写差异行；零差异不写流水；零账面盘盈可插入库存行。 */
async function postAggregate(
  db: Database,
  operation: InventoryOperation,
  warehouse: string,
  id: string,
  effective: EffectiveDate,
): Promise<number> {
  const rows = await aggregateChanges(db, id);
  // F2：回写前再做一次影子切换 backstop（正常已被写入守卫拦截；防绕过/竞态）。
  await assertNoShadowSwitch(
    db,
    warehouse,
    rows.map((row) => ({ ownerCode: String(row.owner_code), productCode: String(row.product_code) })),
  );
  let changed = 0;
  for (const row of rows) {
    const beforePackages = Number(row.packages);
    const beforeTonnes = String(row.weight_tonnes);
    const afterPackages = Number(row.actual_packages);
    const afterTonnes = String(row.actual_tonnes);
    ensureStatus(afterPackages >= 0 && afterPackages <= INT_MAX, 'STOCK_OVERFLOW', '库存包数超过系统允许的上限，本次操作未执行');
    const update = await db.run(
      `UPDATE stock_aggregate SET packages=?,weight_tonnes=?
       WHERE warehouse_code=? AND owner_code=? AND product_code=? AND source_del_flag=0
         AND packages=? AND weight_tonnes=?`,
      [
        afterPackages,
        afterTonnes,
        warehouse,
        String(row.owner_code),
        String(row.product_code),
        beforePackages,
        beforeTonnes,
      ],
    );
    if (update.changes !== 1) {
      ensureStatus(beforePackages === 0 && Number(beforeTonnes) === 0, 'CYCLE_COUNT_STALE', '库存已被修改，禁止覆盖；请作废重建');
      await db.run(
        `INSERT INTO stock_aggregate(warehouse_code,owner_code,product_code,product_id,packages,weight_tonnes,source_del_flag)
         VALUES(?,?,?,?,?,?,0)`,
        [
          warehouse,
          String(row.owner_code),
          String(row.product_code),
          String(row.product_id),
          afterPackages,
          afterTonnes,
        ],
      );
    }
    await db.run(
      `INSERT INTO stock_journal(operation_id,warehouse_code,owner_code,product_code,packages_delta,tonnes_delta,
        packages_before,packages_after,tonnes_before,tonnes_after,inventory_layer,effective_date,effective_date_source,created_at)
       VALUES(?,?,?,?,?,?,?,?,?,?,'aggregate',?,?,UTC_TIMESTAMP(3))`,
      [
        operation.id,
        warehouse,
        String(row.owner_code),
        String(row.product_code),
        afterPackages - beforePackages,
        gramsToDecimal(decimalToGrams(afterTonnes) - decimalToGrams(beforeTonnes)),
        beforePackages,
        afterPackages,
        beforeTonnes,
        afterTonnes,
        effective.date,
        effective.source,
      ],
    );
    changed += 1;
  }
  return changed;
}

async function bucketChanges(db: Database, id: string): Promise<Row[]> {
  return db.all(
    `SELECT s.owner_code,s.product_id,s.product_code,s.batch_id,s.grade,s.piece_weight_grams,s.pieces,
      r.pieces AS actual_pieces
     FROM cycle_count_bucket_snapshots s
     JOIN cycle_count_bucket_readings r
       USING(cycle_count_id,owner_code,product_code,batch_key,grade_key,piece_weight_grams)
     WHERE s.cycle_count_id=? AND r.pieces IS NOT NULL AND r.pieces<>s.pieces
     ORDER BY s.owner_code,s.product_code,s.batch_key,s.grade_key,s.piece_weight_grams`,
    [id],
  );
}

/** 件重桶层差异回写：只改 stock_buckets.pieces 并写桶层流水，聚合层零变化。 */
async function postBuckets(
  db: Database,
  operation: InventoryOperation,
  warehouse: string,
  id: string,
  effective: EffectiveDate,
): Promise<number> {
  const rows = await bucketChanges(db, id);
  const journal: BucketJournalChange[] = [];
  for (const row of rows) {
    const before = Number(row.pieces);
    const after = Number(row.actual_pieces);
    ensureStatus(after >= 0 && after <= INT_MAX, 'BUCKET_OVERFLOW', '调整后件数超过系统允许的上限，本次操作未执行');
    const update = await db.run(
      `UPDATE stock_buckets SET pieces=?,updated_at=UTC_TIMESTAMP(3)
       WHERE warehouse_code=? AND owner_code=? AND product_id=? AND batch_key=IFNULL(?,'') AND grade_key=IFNULL(?,'')
         AND piece_weight_grams=? AND is_shadow=0 AND pieces=?`,
      [
        after,
        warehouse,
        String(row.owner_code),
        String(row.product_id),
        row.batch_id == null ? null : String(row.batch_id),
        row.grade == null ? null : String(row.grade),
        Number(row.piece_weight_grams),
        before,
      ],
    );
    ensureStatus(update.changes === 1, 'CYCLE_COUNT_STALE', '件数或批号、等级、单件重量已变化，暂不能覆盖；请作废重建');
    journal.push({
      ownerCode: String(row.owner_code),
      productCode: String(row.product_code),
      productId: String(row.product_id),
      batchId: row.batch_id == null ? null : String(row.batch_id),
      grade: row.grade == null ? null : String(row.grade),
      pieceWeightGrams: Number(row.piece_weight_grams),
      piecesDelta: after - before,
      piecesBefore: before,
      piecesAfter: after,
    });
  }
  await insertBucketJournal(db, operation, warehouse, journal, effective);
  return rows.length;
}

export async function postCycleCount(db: Database, command: PostCommand) {
  const payload = postCycleCountSchema.parse(command.input);
  const { id, key, actor } = command;
  return db.transaction(async (tx) => {
    if (!(await p3_0eReady(tx))) throw notMigrated();
    await lockInventoryWriter(tx);
    const headRow = await tx.get('SELECT * FROM cycle_counts WHERE id=? FOR UPDATE', [id]);
    if (!headRow) throw new AppError('CYCLE_COUNT_NOT_FOUND', '循环盘点不存在', 404);
    const replay = await replayCommand(tx, 'cycle_count.post', key, { id, ...payload }, actor, cycleCountRowSchema);
    if (replay) return replay;
    const head = await getCycleCount(tx, id);
    ensureStatus(head.status === 'counting', 'CYCLE_COUNT_CLOSED', '循环盘点已完成或已作废，不能将盘点结果记入库存');
    ensureStatus(head.revision === payload.expectedRevision, 'CYCLE_COUNT_STALE', '循环盘点已变化，请刷新核对；原因保留');
    const cells = await tx.all(
      `SELECT cycle_count_id FROM cycle_count_cells WHERE cycle_count_id=? AND released_at IS NULL ORDER BY owner_code,product_code,
        batch_key,grade_key,piece_weight_grams FOR UPDATE`,
      [id],
    );
    ensureStatus(cells.length === head.lineCount, 'CYCLE_COUNT_STALE', '库存格暂停归属异常，暂不能将盘点结果记入库存；请作废重建');
    const preview = await cycleCountPreview(tx, id);
    ensureStatus(
      preview.blockers.length === 0,
      preview.blockers[0]?.code ?? 'CYCLE_COUNT_STALE',
      preview.blockers[0]?.message ?? '循环盘点暂不能将盘点结果记入库存',
    );
    ensureStatus(preview.token === payload.expectedToken, 'CYCLE_COUNT_STALE', '预览已过期，请重新核对后再记入库存；输入保留');
    const reason = `循环盘点 ${head.number}：${payload.reason}`;
    ensureStatus(reason.length <= 500, 'CYCLE_COUNT_REASON_TOO_LONG', '记入库存原因过长，请精简后重试', 422);
    const operation = await createOperation(tx, 'stocktake.post', id, reason, actor);
    const effective = await effectiveDateFor(tx, operation);
    await assertPeriodsOpen(tx, [effective.date]);
    const changed =
      head.inventoryLayer === 'bucket'
        ? await postBuckets(tx, operation, head.warehouseCode, id, effective)
        : await postAggregate(tx, operation, head.warehouseCode, id, effective);
  ensureStatus(
    changed === preview.cycleCount.changedCount,
    'CYCLE_COUNT_CHANGE_MISMATCH',
    '差异行数已变化，本次操作未保存任何变更，请刷新后重试。',
  );
    await tx.run('UPDATE cycle_count_cells SET released_at=UTC_TIMESTAMP(3) WHERE cycle_count_id=? AND released_at IS NULL', [
      id,
    ]);
    await tx.run(
      `UPDATE cycle_counts SET status='completed',revision=revision+1,closed_at=UTC_TIMESTAMP(3),close_reason=?,
        operation_id=?,
        next_due_on=CASE cycle_type
          WHEN 'weekly' THEN DATE_ADD(DATE(UTC_TIMESTAMP(3)+INTERVAL 8 HOUR),INTERVAL 7 DAY)
          WHEN 'monthly' THEN DATE_ADD(DATE(UTC_TIMESTAMP(3)+INTERVAL 8 HOUR),INTERVAL 1 MONTH)
          ELSE DATE_ADD(DATE(UTC_TIMESTAMP(3)+INTERVAL 8 HOUR),INTERVAL 3 MONTH) END
       WHERE id=? AND status='counting'`,
      [payload.reason, operation.id, id],
    );
    const after = await getCycleCount(tx, id);
    await audit(tx, actor, {
      action: 'cycle_count.post',
      targetId: id,
      before: {
        number: head.number,
        status: 'counting',
        inventoryLayer: head.inventoryLayer,
        lineCount: head.lineCount,
        changedCount: preview.cycleCount.changedCount,
        packagesDelta: head.packagesDelta,
        weightDeltaGrams: head.weightDeltaGrams,
        token: preview.token,
      },
      after: {
        number: after.number,
        status: 'completed',
        inventoryLayer: after.inventoryLayer,
        operationId: operation.id,
        lineCount: after.lineCount,
        changedCount: after.changedCount,
        packagesDelta: after.packagesDelta,
        weightDeltaGrams: after.weightDeltaGrams,
        reason: payload.reason,
      },
    });
    await saveCommand(tx, 'cycle_count.post', key, { id, ...payload }, actor, after);
    return after;
  });
}
