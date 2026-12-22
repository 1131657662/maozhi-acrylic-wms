import { cycleCountRowSchema, voidCycleCountSchema } from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { p3_0eReady } from '../../db/schema-support.ts';
import { audit, type Actor } from '../../shared/audit.ts';
import { AppError, ensure } from '../../shared/errors.ts';
import { replayCommand, saveCommand } from '../../shared/idempotency.ts';
import { lockInventoryWriter } from '../inventory/operation.ts';
import { getCycleCount } from './read-model.ts';

interface VoidCommand {
  id: string;
  input: unknown;
  key: string;
  actor: Actor;
}

export async function voidCycleCount(db: Database, command: VoidCommand) {
  const payload = voidCycleCountSchema.parse(command.input);
  const { id, key, actor } = command;
  return db.transaction(async (tx) => {
    if (!(await p3_0eReady(tx)))
      throw new AppError('SCHEMA_NOT_MIGRATED', '当前系统还需完成升级后才能使用循环盘点功能，请联系管理员处理。', 409);
    await lockInventoryWriter(tx);
    await tx.get('SELECT id FROM cycle_counts WHERE id=? FOR UPDATE', [id]);
    const replay = await replayCommand(tx, 'cycle_count.void', key, { id, ...payload }, actor, cycleCountRowSchema);
    if (replay) return replay;
    const before = await getCycleCount(tx, id);
    ensure(before.status === 'counting', 'CYCLE_COUNT_CLOSED', '循环盘点已完成或作废，不能再次作废');
    ensure(before.revision === payload.expectedRevision, 'CYCLE_COUNT_STALE', '循环盘点已变化，请刷新核对；原因保留');
    await tx.run(
      `UPDATE cycle_counts SET status='voided',revision=revision+1,closed_at=UTC_TIMESTAMP(3),close_reason=?
       WHERE id=? AND status='counting'`,
      [payload.reason, id],
    );
    await tx.run('UPDATE cycle_count_cells SET released_at=UTC_TIMESTAMP(3) WHERE cycle_count_id=? AND released_at IS NULL', [
      id,
    ]);
    const after = await getCycleCount(tx, id);
    await audit(tx, actor, {
      action: 'cycle_count.void',
      targetId: id,
      before: { number: before.number, status: 'counting', inventoryLayer: before.inventoryLayer },
      after: { number: after.number, status: 'voided', reason: payload.reason },
    });
    await saveCommand(tx, 'cycle_count.void', key, { id, ...payload }, actor, after);
    return after;
  });
}
