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
/** 计费写链统一固定锁序：幂等锁 → owner 级确认锁（按 ownerCode 字典序）→ 业务读写/行锁。 */
const heldOwnerLocks = new WeakMap<object, Set<string>>();
export async function acquireBillingOwnerLock(tx: Database, ownerCode: string, message = '该货主正在执行计费出账、更正或其他写操作，请稍后重试'): Promise<void> {
  let held = heldOwnerLocks.get(tx);
  if (!held) { held = new Set<string>(); heldOwnerLocks.set(tx, held); }
  if (held.has(ownerCode)) return;
  const locked = await tx.acquireNamedLock(`billing:owner:${ownerCode}`, 5);
  if (!locked) throw new AppError('BILLING_OWNER_BUSY', message, 409);
  held.add(ownerCode);
}
export async function acquireBillingOwnerLocks(tx: Database, ownerCodes: Array<string | null | undefined>): Promise<void> {
  for (const ownerCode of [...new Set(ownerCodes.filter((code): code is string => Boolean(code)))].sort()) {
    await acquireBillingOwnerLock(tx, ownerCode);
  }
}
/** 给按 revision 编辑或新建的配置/基线命令加幂等（同一 actor+scope+key 串行）。 */
export async function idempotentTx<T>(
  db: Database,
  scope: string,
  key: string,
  payload: unknown,
  actor: Actor,
  work: (tx: Database) => Promise<T>,
  ownerCodes: Array<string | null | undefined> = [],
): Promise<T> {
  return db.transaction(async (tx) => {
    const locked = await tx.acquireNamedLock(`billing:idem:${hash(`${scope}:${actor.username}:${key}`).slice(0, 40)}`, 5);
    if (!locked) throw new AppError('BILLING_IDEMPOTENCY_BUSY', '相同请求正在处理，请稍后重试', 409);
    await acquireBillingOwnerLocks(tx, ownerCodes);
    return idempotent(tx, scope, key, payload, actor, () => work(tx));
  });
}
