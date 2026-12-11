import { managedAccountListSchema, type ManagedAccount } from '@wms/contracts';
import type { Database, Row } from '../../db/mysql.ts';
import { isoDate } from '../../db/dates.ts';
import { wechatBindingReady } from '../../db/schema-support.ts';

const columns = `o.username,o.display_name,o.role,o.disabled_at,
  (SELECT MAX(l.created_at) FROM operation_log l WHERE l.actor=o.username AND l.action='auth.login') AS last_login_at`;

const bindingColumns = `,
  EXISTS(SELECT 1 FROM account_wechat_binding b
    WHERE b.owner_id=o.username AND b.status='active') AS miniapp_bound,
  (SELECT MAX(b.last_login_at) FROM account_wechat_binding b
    WHERE b.owner_id=o.username AND b.status='active') AS miniapp_last_login_at`;

// 列表与详情共用同一投影：只含用户名/显示名/角色/停用时间/最近登录/小程序绑定状态，
// 绝不返回密码、令牌、OpenID、hash 或 appid。
export function projectAccount(row: Row, miniappAvailable = false): ManagedAccount {
  return {
    username: String(row.username),
    displayName: row.display_name == null ? null : String(row.display_name),
    role: row.role === 'operator' ? 'operator' : 'admin',
    disabledAt: row.disabled_at == null ? null : isoDate(row.disabled_at),
    lastLoginAt: row.last_login_at == null ? null : isoDate(row.last_login_at),
    miniappAvailable,
    miniappBound: miniappAvailable && Number(row.miniapp_bound) === 1,
    miniappLastLoginAt:
      miniappAvailable && row.miniapp_last_login_at != null ? isoDate(row.miniapp_last_login_at) : null,
  };
}

export async function readAccounts(db: Database): Promise<ManagedAccount[]> {
  const available = await wechatBindingReady(db);
  const rows = await db.all(`SELECT ${columns}${available ? bindingColumns : ''} FROM owner o ORDER BY o.username`);
  return managedAccountListSchema.parse(rows.map((row) => projectAccount(row, available)));
}

export async function readAccount(db: Database, username: string): Promise<ManagedAccount> {
  const available = await wechatBindingReady(db);
  const row = await db.get(
    `SELECT ${columns}${available ? bindingColumns : ''} FROM owner o WHERE o.username=?`,
    [username],
  );
  if (!row) throw new Error('账号写入后读取失败');
  return projectAccount(row, available);
}
