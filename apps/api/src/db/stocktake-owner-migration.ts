import type { Database } from './mysql.ts';

/**
 * 066 (R1-F01) up 前置守卫：快照表必须已存在且尚未有 owner_code 列（防半迁移/错库静默改动）。
 * 失败时不写入 schema_migrations，不留下半迁移结构。
 */
export async function preflightStocktakeOwnerUp(connection: Database): Promise<void> {
  if (!(await connection.get("SHOW TABLES LIKE 'stocktake_snapshots'")))
    throw new Error('迁移 066 前置检查失败：缺少盘点快照表');
  if (await connection.get("SHOW COLUMNS FROM stocktake_snapshots LIKE 'owner_code'"))
    throw new Error('迁移 066 前置检查失败：盘点快照已存在货主归属列');
}

/**
 * 066 down 守卫：任何一行已冻结货主（owner_code 非空）即属货主归属证据，拒绝删列；
 * 仅当全部快照 owner_code 为 NULL（空表或纯历史快照、无新冻结归属）时才允许结构回退。
 */
export async function guardStocktakeSnapshotOwnerDown(connection: Database): Promise<void> {
  if (await connection.get('SELECT 1 AS hit FROM stocktake_snapshots WHERE owner_code IS NOT NULL LIMIT 1'))
    throw new Error('拒绝回退：盘点快照已有货主归属证据，禁止删除');
}
