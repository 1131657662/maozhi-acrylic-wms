import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fixture } from './fixture.ts';
import { createTestDatabase } from '../../../scripts/mysql/test-database.ts';
import { migrateDown, migrateUp } from '../src/db/migrate.ts';

const upSql = readFileSync(new URL('../migrations/054_p52_owner_statements.up.sql', import.meta.url), 'utf8');

test('P5-2 054 在完整迁移链中：校验和稳定、重复 up 幂等、不触库存/流水/单据结构与数据', async () => {
  const c = await createTestDatabase();
  try {
    const row = await c.db.get("SELECT checksum,state FROM schema_migrations WHERE id='054_p52_owner_statements'");
    assert.equal(row?.state, 'applied');
    const checksum = createHash('sha256').update(upSql.replace(/\r\n/g, '\n')).digest('hex');
    assert.equal(row?.checksum, checksum);
    await migrateUp(c.db);
    assert.equal(
      Number((await c.db.get("SELECT COUNT(*) AS n FROM schema_migrations WHERE id='054_p52_owner_statements'"))?.n),
      1,
    );
    assert.doesNotMatch(
      upSql,
      /ALTER\s+TABLE\s+(stock|stock_aggregate|stock_buckets|stock_journal|outbound_orders|outbound_lines|inbound_receipts|inbound_lines)\b/i,
    );
    assert.doesNotMatch(upSql, /\bDELETE\s+FROM\b/i);
    console.log('P52_CHAIN checksum=stable up_idempotent=ok inventory_untouched=ok');
  } finally {
    await c.dispose();
  }
});

test('P5-2 054 down/再 up 只影响 054：前置迁移、既有库存/流水/单据数据保持原样', async () => {
  const c = await fixture('053_p51_trips_plan_changes');
  const fingerprint = async () => ({
    stock: await c.db.all(
      'SELECT warehouse_code,owner_code,product_code,packages,weight_tonnes FROM stock_aggregate ORDER BY warehouse_code,owner_code,product_code',
    ),
    journal: await c.db.get(
      `SELECT COUNT(*) AS rows_,COALESCE(SUM(packages_delta),0) AS packages,
        COALESCE(SUM(tonnes_delta),0) AS tonnes FROM stock_journal`,
    ),
    outbound: await c.db.get('SELECT COUNT(*) AS rows_ FROM outbound_orders'),
    inbound: await c.db.get('SELECT COUNT(*) AS rows_ FROM inbound_receipts'),
  });
  try {
    const before = await fingerprint();
    await migrateUp(c.db);
    assert.ok(await c.db.get("SHOW TABLES LIKE 'monthly_statement_documents'"));
    assert.ok(await c.db.get("SELECT id FROM schema_migrations WHERE id='064_billing' AND state='applied'"));
    assert.ok(await c.db.get("SELECT id FROM schema_migrations WHERE id='066_stocktake_owner' AND state='applied'"));
    assert.ok(await c.db.get("SELECT id FROM schema_migrations WHERE id='067_outbound_line_closure_revisions' AND state='applied'"));
    assert.ok(await c.db.get("SELECT id FROM schema_migrations WHERE id='068_correction_net_zero' AND state='applied'"));
    await migrateDown(c.db); // 068 R1-F07 更正行非零约束放宽（fixture('053') 无零差额更正行，结构回退）
    await migrateDown(c.db); // 067 R1-F05 结束行修订（无关闭行/修订证据，结构回退）
    await migrateDown(c.db); // 066 R1-F01 盘点快照货主（fixture('053') 无新冻结 owner 证据，结构回退）
    await migrateDown(c.db); // 064 计费（空表、空柜型，结构回退）
    await migrateDown(c.db); // 063 B9 print (empty)
    await migrateDown(c.db); // 062 P24 目录（空表、旧库无 P24 字段）
    await migrateDown(c.db); // 061 P21 出库趟次柜号（空证据，结构回退）
    await migrateDown(c.db); // 060 P19 通用显示方案（空表、无重量来源）
    await migrateDown(c.db); // 059 P12-1 小程序绑定（空表）
    await migrateDown(c.db); // 058 P11 业务字典/导入扩展（空字典、旧 kind 任务）
    await migrateDown(c.db); // 057 P6-2 异常包规格快照（只删列）
    await migrateDown(c.db); // 056 P5-3 目录 owner 化（053 种无 owner 数据，结构回退）
    await migrateDown(c.db); // 055 P5-3 货主作业设置（空表）
    await migrateDown(c.db); // 054 P5-2 月单/趟级更正链（空表）
    assert.equal(await c.db.get("SHOW TABLES LIKE 'monthly_statement_documents'"), undefined);
    assert.equal(await c.db.get("SHOW TABLES LIKE 'catalog_import_rules'"), undefined);
    assert.ok(await c.db.get("SHOW TABLES LIKE 'outbound_trips'"));
    assert.ok(await c.db.get("SHOW TABLES LIKE 'accounting_periods'"));
    assert.deepEqual(await fingerprint(), before);
    await migrateUp(c.db);
    assert.ok(await c.db.get("SHOW TABLES LIKE 'outbound_trip_date_corrections'"));
    assert.ok(await c.db.get("SELECT id FROM schema_migrations WHERE id='064_billing' AND state='applied'"));
    assert.ok(await c.db.get("SELECT id FROM schema_migrations WHERE id='066_stocktake_owner' AND state='applied'"));
    assert.ok(await c.db.get("SELECT id FROM schema_migrations WHERE id='067_outbound_line_closure_revisions' AND state='applied'"));
    assert.ok(await c.db.get("SELECT id FROM schema_migrations WHERE id='068_correction_net_zero' AND state='applied'"));
    assert.ok(await c.db.get("SHOW TABLES LIKE 'billing_invoices'"));
    assert.deepEqual(await fingerprint(), before);
    assert.ok(await c.db.get("SELECT id FROM schema_migrations WHERE id='053_p51_trips_plan_changes'"));
    console.log('P52_CHAIN down_up=ok previous_migrations=kept stock_journal_docs_unchanged=ok');
  } finally {
    await c.dispose();
  }
});
