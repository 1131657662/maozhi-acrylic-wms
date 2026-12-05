import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createTestDatabase } from './mysql/test-database.ts';
import { seedDemo } from '../apps/api/src/db/seed-test.ts';
import { migrateUp } from '../apps/api/src/db/migrate.ts';
import { hash } from '../apps/api/src/shared/hash.ts';
import type { Database } from '../apps/api/src/db/mysql.ts';
import { physicalStockTable } from './stock-fixture.ts';

async function fingerprint(db: Database) {
  const rows = [];
  const stockTable = await physicalStockTable(db);
  // 后续迁移会给单据/库存加列（owner/product_id/批次等）；只看迁移前后应保持不变的业务列。
  const columns: Record<string, string> = {
    scan_facts: '*',
    scan_submissions: '*',
    outbound_orders: 'id,order_no,status',
    outbound_lines: 'id,order_id,product_code,planned_packages,planned_weight_tonnes',
    [stockTable]: 'warehouse_code,product_code,packages,weight_tonnes',
    operation_log: '*',
    idempotent_commands: '*',
  };
  for (const [table, select] of Object.entries(columns))
    rows.push((await db.all(`SELECT ${select} FROM ${table}`)).map((r) => JSON.stringify(r)).sort());
  return hash(JSON.stringify(rows));
}
const { db, dispose } = await createTestDatabase('005_inventory_posting');
try {
  // 005 库早于 032/034：seedFromSamples 依赖 master_owners/商品 UUID，已不适用于此 schema。
  // seedDemo 在旧库走 legacy 分支并初始化 scan_catalog；用它覆盖 006 的目录迁移与指纹。
  await seedDemo(db, 'isolated-catalog-migration-only');
  const before = await db.get(
    'SELECT COUNT(*) AS entries,COUNT(DISTINCT source_spec) AS specifications,SUM(weight_tonnes) AS tonnes FROM scan_catalog',
  );
  const catalogBefore = hash(JSON.stringify(await db.all('SELECT * FROM scan_catalog ORDER BY barcode'))),
    old = await fingerprint(db);
  await migrateUp(db);
  assert.equal(await fingerprint(db), old);
  assert.equal(hash(JSON.stringify(await db.all('SELECT * FROM scan_catalog ORDER BY barcode'))), catalogBefore);
  console.log(`B1C1_FIXTURE_BEFORE ${JSON.stringify(before)}`);
  const sql = readFileSync(new URL('./sql/verify-catalog-versioning.sql', import.meta.url), 'utf8');
  for (const query of sql
    .split(';')
    .map((s) => s.trim())
    .filter(Boolean))
    console.log(`B1C1_FIXTURE_SQL ${JSON.stringify(await db.all(query))}`);
  console.log('B1C1_FIXTURE v1_all_rows_equal=true facts_orders_stock_audit_idempotency_unchanged=true');
} finally {
  await dispose();
}
