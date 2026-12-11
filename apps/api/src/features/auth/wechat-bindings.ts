import { randomUUID } from 'node:crypto';
import type { Database, Row } from '../../db/mysql.ts';
import { sqlDate } from '../../db/dates.ts';

function locking(lock: boolean): string {
  return lock ? ' FOR UPDATE' : '';
}

export async function findActiveBindingByOpenid(
  db: Database,
  appid: string,
  openidHash: string,
  lock = false,
): Promise<Row | undefined> {
  return db.get(
    `SELECT * FROM account_wechat_binding
    WHERE appid=? AND openid_hash=? AND status='active'${locking(lock)}`,
    [appid, openidHash],
  );
}

export async function findBindingForOwner(
  db: Database,
  ownerId: string,
  appid: string,
  lock = false,
): Promise<Row | undefined> {
  return db.get(
    `SELECT * FROM account_wechat_binding WHERE owner_id=? AND appid=?${locking(lock)}`,
    [ownerId, appid],
  );
}

/** 解绑/重置只撤销 active 行；保留原行、bound_at 与 unbound_at 证据。 */
export async function revokeActiveBindings(db: Database, ownerId: string): Promise<number> {
  return (
    await db.run(
      `UPDATE account_wechat_binding
      SET status='revoked',openid_hash=NULL,unbound_at=UTC_TIMESTAMP(3),updated_at=UTC_TIMESTAMP(3)
      WHERE owner_id=? AND status='active'`,
      [ownerId],
    )
  ).changes;
}

/**
 * 同账号同 appid 复用原行：revoked 行重新绑定，active 行只刷新最近登录；
 * 不新增第二行，因此 UNIQUE(owner_id,appid) 始终成立。
 */
export async function activateBinding(
  db: Database,
  input: { ownerId: string; appid: string; openidHash: string; existing?: Row; now?: number },
): Promise<void> {
  const now = input.now ?? Date.now();
  const stamp = sqlDate(new Date(now).toISOString());
  if (input.existing) {
    if (input.existing.status === 'active')
      await db.run('UPDATE account_wechat_binding SET last_login_at=?,updated_at=? WHERE id=?', [
        stamp,
        stamp,
        String(input.existing.id),
      ]);
    else
      await db.run(
        `UPDATE account_wechat_binding
        SET status='active',openid_hash=?,bound_at=?,last_login_at=?,unbound_at=NULL,updated_at=?
        WHERE id=?`,
        [input.openidHash, stamp, stamp, stamp, String(input.existing.id)],
      );
    return;
  }
  await db.run(
    `INSERT INTO account_wechat_binding(id,owner_id,appid,openid_hash,status,bound_at,last_login_at,
      unbound_at,created_at,updated_at)
    VALUES(?,?,?,?,'active',?,?,NULL,?,?)`,
    [randomUUID(), input.ownerId, input.appid, input.openidHash, stamp, stamp, stamp, stamp],
  );
}

export async function touchBindingLogin(db: Database, id: string, now = Date.now()): Promise<void> {
  const stamp = sqlDate(new Date(now).toISOString());
  await db.run('UPDATE account_wechat_binding SET last_login_at=?,updated_at=? WHERE id=?', [
    stamp,
    stamp,
    id,
  ]);
}
