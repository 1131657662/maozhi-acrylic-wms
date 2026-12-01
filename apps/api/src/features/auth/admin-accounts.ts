import { managedAccountListSchema, type ManagedAccount } from '@wms/contracts';
import type { Database, Row } from '../../db/mysql.ts';
import { isoDate } from '../../db/dates.ts';

const columns = `o.username,o.display_name,o.role,o.disabled_at,
  (SELECT MAX(l.created_at) FROM operation_log l WHERE l.actor=o.username AND l.action='auth.login') AS last_login_at`;

// 列表与详情共用同一投影：只含用户名/显示名/角色/停用时间/最近登录，绝不返回密码或令牌。
export function projectAccount(row: Row): ManagedAccount {
  return {
    username: String(row.username),
    displayName: row.display_name == null ? null : String(row.display_name),
    role: row.role === 'operator' ? 'operator' : 'admin',
    disabledAt: row.disabled_at == null ? null : isoDate(row.disabled_at),
    lastLoginAt: row.last_login_at == null ? null : isoDate(row.last_login_at),
  };
}

export async function readAccounts(db: Database): Promise<ManagedAccount[]> {
  const rows = await db.all(`SELECT ${columns} FROM owner o ORDER BY o.username`);
  return managedAccountListSchema.parse(rows.map(projectAccount));
}

export async function readAccount(db: Database, username: string): Promise<ManagedAccount> {
  const row = await db.get(`SELECT ${columns} FROM owner o WHERE o.username=?`, [username]);
  if (!row) throw new Error('账号写入后读取失败');
  return projectAccount(row);
}
