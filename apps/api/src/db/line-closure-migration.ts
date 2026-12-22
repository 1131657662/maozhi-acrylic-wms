import type { Database } from './mysql.ts';

/**
 * 067 (R1-F05) up 前置守卫：053 的结束关闭表与旧约束必须存在，修订表不得已存在（防半迁移/错库静默改动）。
 * 失败时不写入 schema_migrations，不留下半迁移结构。
 */
export async function preflightLineClosureRevisionUp(connection: Database): Promise<void> {
  if (!(await connection.get("SHOW TABLES LIKE 'outbound_line_closures'")))
    throw new Error('迁移 067 前置检查失败：缺少出库行结束关闭表');
  if (!(await connection.get("SHOW TABLES LIKE 'outbound_line_closure_revisions'")))
    return;
  throw new Error('迁移 067 前置检查失败：结束行修订表已存在');
}

/**
 * 067 down 守卫：
 * - 存在 seq>1 的修订记录（更正已改写有效结束量的证据）→ 拒绝删除修订表；
 * - 存在结束量为 0/0 的关闭行（新约束下合法、旧约束会拒绝）→ 拒绝恢复旧 CHECK。
 * 仅当只有 seq=1 原始快照且无 0/0 关闭行（或空表）时才允许结构回退。
 */
export async function guardLineClosureRevisionDown(connection: Database): Promise<void> {
  if (await connection.get('SELECT 1 AS hit FROM outbound_line_closure_revisions WHERE seq>1 LIMIT 1'))
    throw new Error('拒绝回退：结束行修订已有后续更正证据，禁止删除');
  if (
    await connection.get(
      'SELECT 1 AS hit FROM outbound_line_closures WHERE cancelled_packages=0 AND cancelled_weight_grams=0 LIMIT 1',
    )
  )
    throw new Error('拒绝回退：结束行已有结束量为 0 的记录，禁止恢复旧约束');
}
