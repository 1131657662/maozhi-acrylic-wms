import type { Database } from './mysql.ts';

// 054 (P5-2)：月单文档/版本/行/差额与趟级业务日期更正链。
// up 前拒绝半应用状态；down 的「有数据拒绝」由 migrate.ts guardedTables 承担。

const P52_TABLES = [
  'monthly_statement_documents',
  'monthly_statements',
  'monthly_statement_lines',
  'monthly_statement_changes',
  'outbound_trip_date_corrections',
] as const;

export async function preflightP5_2Up(db: Database): Promise<void> {
  for (const table of P52_TABLES) {
    if (await db.get(`SHOW TABLES LIKE '${table}'`))
      throw new Error(`拒绝迁移 054：${table} 已存在，请检查迁移状态`);
  }
}
