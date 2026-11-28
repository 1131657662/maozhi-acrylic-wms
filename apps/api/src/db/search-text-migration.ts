import type { Database } from './mysql.ts';
import { SEARCH_TEXT_TARGETS } from '../features/master-data/search-text.ts';

export async function guardSearchTextDown(db: Database): Promise<void> {
  const hasOwners = Boolean(await db.get("SHOW TABLES LIKE 'master_owners'"));
  for (const { table, key } of Object.values(SEARCH_TEXT_TARGETS)) {
    // 032 renames master_suppliers before a later 022 down can run against it.
    const target = table === 'master_owners' && !hasOwners ? 'master_suppliers' : table;
    if (!(await db.get('SHOW TABLES LIKE ?', [target]))) continue;
    if (await db.get(`SELECT ${key} FROM ${target} WHERE search_text IS NOT NULL LIMIT 1`))
      throw new Error(`拒绝回退：${target}.search_text 已有数据，禁止删除`);
  }
}
