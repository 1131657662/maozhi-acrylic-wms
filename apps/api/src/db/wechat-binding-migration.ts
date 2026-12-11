import type { Database } from './mysql.ts';

/** 059 只新建绑定表；表已存在说明库结构与迁移记录不一致，先拒绝而不是覆盖。 */
export async function preflightWechatBindingUp(db: Database): Promise<void> {
  if (await db.get("SHOW TABLES LIKE 'account_wechat_binding'"))
    throw new Error('拒绝应用：account_wechat_binding 已存在');
}

/** 绑定行（含 revoked）是解绑/重置证据，不允许随迁移删除。 */
export async function guardWechatBindingDown(db: Database): Promise<void> {
  if (!(await db.get("SHOW TABLES LIKE 'account_wechat_binding'"))) return;
  if (Number((await db.get('SELECT COUNT(*) AS total FROM account_wechat_binding'))?.total) > 0)
    throw new Error('拒绝回退：account_wechat_binding 含有数据，禁止删除绑定证据');
}
