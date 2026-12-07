import assert from 'node:assert/strict';
import type { Database } from '../src/db/mysql.ts';
import { migrateDown } from '../src/db/migrate.ts';
import { clearP53OwnerData } from './p53-fixture.ts';

export async function rewindTo(db: Database, target: string) {
  const name = (await db.get('SELECT DATABASE() AS name'))?.name;
  assert.match(String(name), /^maozhi_test_[a-f0-9]{24}$/);
  const versions = await db.all("SELECT id FROM schema_migrations WHERE state='applied' ORDER BY id DESC");
  assert.ok(
    versions.some((row) => row.id === target),
    '目标迁移必须已经应用',
  );
  // 目标在 056 以前且当前库已应用 056：先清掉测试种子复制的 owner 目录/能力绑定，
  // 否则 056 down 守卫会以“已有货主目录版本”拒绝（T19）。
  if (target < '056_p53_catalog_owner_scope' && versions.some((row) => row.id === '056_p53_catalog_owner_scope'))
    await clearP53OwnerData(db);
  for (const row of versions) {
    if (row.id === target) break;
    await migrateDown(db);
  }
  assert.equal((await db.get('SELECT MAX(id) AS latest FROM schema_migrations'))?.latest, target);
}
