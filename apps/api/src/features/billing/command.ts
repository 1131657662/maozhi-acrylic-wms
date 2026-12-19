import { z } from 'zod';
import type { Database } from '../../db/mysql.ts';
import type { Actor } from '../../shared/audit.ts';
import { replayCommand, saveCommand } from '../../shared/idempotency.ts';
import { hash } from '../../shared/hash.ts';
import { AppError } from '../../shared/errors.ts';

/** 幂等包装：调用方必须已处于事务内；失败不写幂等结果。 */
export async function idempotent<T>(
  tx: Database,
  scope: string,
  key: string,
  payload: unknown,
  actor: Actor,
  work: () => Promise<T>,
): Promise<T> {
  const resultSchema = z.custom<T>(() => true);
  const previous = await replayCommand(tx, scope, key, payload, actor, resultSchema);
  if (previous !== undefined) return previous;
  const result = await work();
  await saveCommand(tx, scope, key, payload, actor, result);
  return result;
}
export async function nextSequence(tx: Database, kind: string): Promise<number> {
  await tx.run('INSERT IGNORE INTO billing_number_sequences(kind,last_no) VALUES(?,0)', [kind]);
  const row = await tx.get('SELECT last_no FROM billing_number_sequences WHERE kind=? FOR UPDATE', [kind]);
  const next = Number(row?.last_no ?? 0) + 1;
  await tx.run('UPDATE billing_number_sequences SET last_no=? WHERE kind=?', [next, kind]);
  return next;
}
/** 给按 revision 编辑或新建的配置/基线命令加幂等（同一 actor+scope+key 串行）。 */
export async function idempotentTx<T>(
  db: Database,
  scope: string,
  key: string,
  payload: unknown,
  actor: Actor,
  work: (tx: Database) => Promise<T>,
): Promise<T> {
  return db.transaction(async (tx) => {
    const locked = await tx.acquireNamedLock(`billing:idem:${hash(`${scope}:${actor.username}:${key}`).slice(0, 40)}`, 5);
    if (!locked) throw new AppError('BILLING_IDEMPOTENCY_BUSY', '相同请求正在处理，请稍后重试', 409);
    return idempotent(tx, scope, key, payload, actor, () => work(tx));
  });
}
