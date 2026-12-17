import type { Database } from './mysql.ts';

// 061 (P21)：出库趟次柜号列。纯追加可空列，零回填；up 前防半应用，down 有柜号业务值拒绝回退。

export async function preflightP21Up(db: Database): Promise<void> {
  if (!(await db.get("SHOW TABLES LIKE 'outbound_trips'")))
    throw new Error('拒绝迁移 061：outbound_trips 不存在，请先完成 053');
  if (await db.get("SHOW COLUMNS FROM outbound_trips LIKE 'container_no'"))
    throw new Error('拒绝迁移 061：outbound_trips.container_no 已存在，请检查迁移状态');
}

export async function guardP21Down(db: Database): Promise<void> {
  if (!(await db.get("SHOW TABLES LIKE 'outbound_trips'"))) return;
  if (!(await db.get("SHOW COLUMNS FROM outbound_trips LIKE 'container_no'"))) return;
  if (await db.get('SELECT id FROM outbound_trips WHERE container_no IS NOT NULL LIMIT 1'))
    throw new Error('拒绝回退：出库趟次已有柜号数据，禁止删除');
}
