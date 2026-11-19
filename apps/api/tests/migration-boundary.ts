import assert from 'node:assert/strict';
import type { Database } from '../src/db/mysql.ts';
import { migrateDown } from '../src/db/migrate.ts';

export async function rewindTo(db: Database, target: string) {
  const name = (await db.get('SELECT DATABASE() AS name'))?.name;
  assert.match(String(name), /^maozhi_test_[a-f0-9]{24}$/);
  const versions = await db.all("SELECT id FROM schema_migrations WHERE state='applied' ORDER BY id DESC");
  assert.ok(
    versions.some((row) => row.id === target),
    '目标迁移必须已经应用',
  );
  for (const row of versions) {
    if (row.id === target) break;
    await migrateDown(db);
  }
  assert.equal((await db.get('SELECT MAX(id) AS latest FROM schema_migrations'))?.latest, target);
}
