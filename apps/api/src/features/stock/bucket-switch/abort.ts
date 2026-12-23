import { bucketSwitchReasonSchema, bucketSwitchRunDetailSchema } from '@wms/contracts';
import type { Database } from '../../../db/mysql.ts';
import { audit, type Actor } from '../../../shared/audit.ts';
import { AppError } from '../../../shared/errors.ts';
import { replayCommand, saveCommand } from '../../../shared/idempotency.ts';
import { lockInventoryWriter } from '../../inventory/operation.ts';
import { evidenceFromDetail, readRunDetail } from './shared.ts';
import { requireSwitchReady } from './cells.ts';

/** 中止：只改 run 状态并留审计；影子行原样保留（不删除、不清零、不写流水）。 */
export async function abortRun(
  db: Database,
  id: string,
  input: unknown,
  key: string,
  actor: Actor,
) {
  const payload = bucketSwitchReasonSchema.parse(input);
  return db.transaction(async (tx) => {
    await lockInventoryWriter(tx);
    const replay = await replayCommand(
      tx,
      'stock.bucket-switch.abort',
      key,
      { id, ...payload },
      actor,
      bucketSwitchRunDetailSchema,
    );
    if (replay) return replay;
    await requireSwitchReady(tx);
    const row = await tx.get('SELECT status FROM stock_bucket_switch_runs WHERE id=? FOR UPDATE', [id]);
    if (!row) throw new AppError('BUCKET_SWITCH_RUN_NOT_FOUND', '切换运行不存在', 404);
    if (String(row.status) !== 'shadow')
      throw new AppError('BUCKET_SWITCH_NOT_ABORTABLE', '只有处于临时记录核对中的切换运行可以中止', 409);
    // 先冻结当前证据（cell/expected/水位/影子键与件数），中止后影子行不再被单独查询。
    const before = evidenceFromDetail(await readRunDetail(tx, id));
    await tx.run("UPDATE stock_bucket_switch_runs SET status='aborted' WHERE id=? AND status='shadow'", [id]);
    const detail = await readRunDetail(tx, id);
    await audit(tx, actor, {
      action: 'stock.bucket_switch.abort',
      targetId: id,
      before,
      after: { ...before, status: 'aborted', reason: payload.reason },
    });
    await saveCommand(tx, 'stock.bucket-switch.abort', key, { id, ...payload }, actor, detail);
    return detail;
  });
}
