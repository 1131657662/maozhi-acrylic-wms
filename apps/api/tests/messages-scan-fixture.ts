import { randomUUID } from 'node:crypto';
import type { Database } from '../src/db/mysql.ts';
import { sqlDate } from '../src/db/dates.ts';
import { counted } from './stocktake-fixture.ts';
import { createInbound } from '../src/features/inbound/create.ts';
import { newReceipt } from './numbering-fixture.ts';
import { actor } from './fixture.ts';
import { insertBackup } from '../src/features/maintenance/jobs.ts';
import { p53CatalogReady } from '../src/db/schema-support.ts';

export const oldTime = (now: Date, days: number) => sqlDate(new Date(now.getTime() - days * 86400000).toISOString());
/** 056 后 dashboard/通知的“当前目录”含 legacy 指针与各货主 head；测试统一把两者设为同一时间。 */
export async function setCatalogPublishedAt(db: Database, at: string) {
  const legacyTable = (await p53CatalogReady(db)) ? 'catalog_legacy_head' : 'catalog_head';
  const previous = await db.all(
    `SELECT version_id,published_at FROM catalog_versions WHERE version_id IN (
      SELECT active_version_id FROM ${legacyTable}
      UNION SELECT active_version_id FROM ${(await p53CatalogReady(db)) ? 'catalog_owner_heads' : 'catalog_head'})`,
  );
  await db.run(
    `UPDATE catalog_versions SET published_at=? WHERE version_id=(SELECT active_version_id FROM ${legacyTable} WHERE id=1)`,
    [at],
  );
  if (await p53CatalogReady(db))
    await db.run(
      `UPDATE catalog_versions v JOIN catalog_owner_heads h ON h.active_version_id=v.version_id SET v.published_at=?`,
      [at],
    );
  return previous;
}
/** 恢复 setCatalogPublishedAt 改动前的发布指针时间（E2E 夹具在扫描后复位）。 */
export async function restoreCatalogPublishedAt(
  db: Database,
  previous: { version_id: unknown; published_at: unknown }[],
) {
  for (const row of previous)
    await db.run('UPDATE catalog_versions SET published_at=? WHERE version_id=?', [
      row.published_at == null ? null : String(row.published_at),
      Number(row.version_id),
    ]);
}
export async function sixMessageSources(db: Database) {
  const receipt = await createInbound(db, newReceipt(), randomUUID(), actor);
  const take = (await counted(db, { packages: 200, weightGrams: 60000000 })).stocktake;
  const job = await insertBackup(db, actor, randomUUID());
  const now = new Date(Date.now() + 1000);
  await db.run('UPDATE inbound_receipts SET created_at=? WHERE id=?', [oldTime(now, 1), receipt.id]);
  await db.run("UPDATE outbound_orders SET scan_closed_at=? WHERE id='DEMO-001'", [oldTime(now, 8)]);
  await db.run('UPDATE stocktake_windows SET started_at=? WHERE stocktake_id=?', [oldTime(now, 2), take.id]);
  await setCatalogPublishedAt(db, oldTime(now, 31));
  await db.run("UPDATE maintenance_jobs SET status='failed',finished_at=?,error='合成失败' WHERE id=?", [
    sqlDate(now.toISOString()),
    job,
  ]);
  return { receipt, take, job, now };
}
