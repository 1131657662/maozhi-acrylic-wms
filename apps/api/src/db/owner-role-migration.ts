import type { Database } from './mysql.ts';

// 041 基础多用户：owner.role / owner.disabled_at。
// up 前拒绝半迁移状态（列已存在），避免重复执行把角色数据写乱。
export async function guardOwnerRolesUp(db: Database): Promise<void> {
  if (await db.get("SHOW COLUMNS FROM owner LIKE 'role'"))
    throw new Error('拒绝迁移 041：owner 角色列已存在，请检查迁移状态');
  if (await db.get("SHOW COLUMNS FROM owner LIKE 'disabled_at'"))
    throw new Error('拒绝迁移 041：owner 停用列已存在，请检查迁移状态');
}

// down 只在「全部账号仍是启用管理员」时允许：operator 角色或停用记录都属于迁移后数据，删列会丢证据。
export async function guardOwnerRolesDown(db: Database): Promise<void> {
  if (await db.get("SELECT username FROM owner WHERE role<>'admin' LIMIT 1"))
    throw new Error('拒绝回退：已存在仓管员账号角色，回退会丢失角色');
  if (await db.get('SELECT username FROM owner WHERE disabled_at IS NOT NULL LIMIT 1'))
    throw new Error('拒绝回退：已存在停用账号，回退会丢失停用证据');
}
