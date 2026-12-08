import type { Database } from '../src/db/mysql.ts';
import { p53CatalogReady } from '../src/db/schema-support.ts';
import { migrateDown } from '../src/db/migrate.ts';

/**
 * 旧迁移链测试从完整库回退到 055 以前时，先回退本批新增的 056/055（并按需清理种子数据）。
 * 不含 056 的库上是 no-op；不改变任何产品迁移/守卫语义。
 */
export async function rewindP53Migrations(db: Database): Promise<void> {
  let applied = new Set((await db.all("SELECT id FROM schema_migrations WHERE state='applied'")).map((row) => String(row.id)));
  // P6-2 057 在 056 之后：先回退比 056 新的迁移，保持本函数只负责 056/055 的既有语义。
  let latest = (await db.get("SELECT MAX(id) AS latest FROM schema_migrations WHERE state='applied'"))?.latest;
  while (latest != null && String(latest) > '056_p53_catalog_owner_scope') {
    await migrateDown(db);
    applied = new Set((await db.all("SELECT id FROM schema_migrations WHERE state='applied'")).map((row) => String(row.id)));
    latest = (await db.get("SELECT MAX(id) AS latest FROM schema_migrations WHERE state='applied'"))?.latest;
  }
  if (applied.has('056_p53_catalog_owner_scope')) {
    await clearP53OwnerData(db);
    await migrateDown(db);
  }
  if (applied.has('055_p53_owner_capability')) await migrateDown(db);
}

/**
 * T19 迁移测试预置：056 的 down 守卫会把“有货主目录/能力绑定”视为业务证据并拒绝回退。
 * 旧迁移链测试从完整库逐级 down 到 055 以前时，先清掉本批测试种子显式复制的 owner 目录
 * 与能力绑定，再验证各旧迁移自己的守卫；不触碰 legacy 全局目录与扫描事实。
 */
export async function clearP53OwnerData(db: Database): Promise<void> {
  if (!(await p53CatalogReady(db))) return;
  await db.run('DELETE FROM catalog_owner_heads');
  await db.run(
    `DELETE FROM catalog_candidate_abandons WHERE version_id IN
    (SELECT version_id FROM catalog_versions WHERE is_legacy=0)`,
  );
  // 扫码事实/上下文可能引用 owner 目录条目；能映射到 legacy 同码的改指 legacy，
  // 否则作为本批测试证据删除，避免删除 owner 条目时被 006 的复合外键拦截。
  const legacyId = Number(
    (
      await db.get('SELECT version_id FROM catalog_versions WHERE is_legacy=1 ORDER BY version_id LIMIT 1')
    )?.version_id ?? 0,
  );
  if (legacyId) {
    await db.run(
      `UPDATE scan_facts f JOIN catalog_versions v ON v.version_id=f.catalog_version
      JOIN catalog_entries e ON e.version_id=? AND e.barcode=f.barcode
      SET f.catalog_version=? WHERE v.is_legacy=0`,
      [legacyId, legacyId],
    );
    await db.run(
      `UPDATE scan_fact_context c JOIN catalog_versions v ON v.version_id=c.catalog_version_id
      JOIN catalog_entries e ON e.version_id=? AND e.barcode=c.barcode
      SET c.catalog_version_id=? WHERE v.is_legacy=0`,
      [legacyId, legacyId],
    );
  }
  await db.run(
    `DELETE c FROM scan_fact_context c JOIN catalog_versions v ON v.version_id=c.catalog_version_id
    WHERE v.is_legacy=0`,
  );
  await db.run(
    `DELETE f FROM scan_facts f JOIN catalog_versions v ON v.version_id=f.catalog_version
    WHERE v.is_legacy=0`,
  );
  await db.run('UPDATE catalog_versions SET base_version_id=NULL WHERE is_legacy=0');
  await db.run(
    `DELETE FROM catalog_entries WHERE version_id IN (SELECT version_id FROM catalog_versions WHERE is_legacy=0)`,
  );
  await db.run('DELETE FROM catalog_versions WHERE is_legacy=0');
  await db.run('UPDATE inbound_receipts SET capability_version_id=NULL');
  await db.run('UPDATE outbound_orders SET capability_version_id=NULL');
  await db.run('DELETE FROM owner_capability_heads');
  await db.run('DELETE FROM owner_capability_versions');
}
