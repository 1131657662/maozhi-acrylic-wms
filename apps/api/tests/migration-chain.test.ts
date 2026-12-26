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
    assert.ok(await c.db.get("SELECT id FROM schema_migrations WHERE id='065_outbound_line_grade_only' AND state='applied'"));
    assert.ok(await c.db.get("SELECT id FROM schema_migrations WHERE id='066_stocktake_owner' AND state='applied'"));
    assert.ok(await c.db.get("SELECT id FROM schema_migrations WHERE id='067_outbound_line_closure_revisions' AND state='applied'"));
    assert.ok(await c.db.get("SELECT id FROM schema_migrations WHERE id='068_correction_net_zero' AND state='applied'"));
    await migrateDown(c.db); // 068 R1-F07 更正行非零约束放宽（fixture('053') 无零差额更正行，结构回退）
    await migrateDown(c.db); // 067 R1-F05 结束行修订（无关闭行/修订证据，结构回退）
    await migrateDown(c.db); // 066 R1-F01 盘点快照货主（fixture('053') 无新冻结 owner 证据，结构回退）
    await migrateDown(c.db); // 065 出库计划行仅指定等级（无仅等级行，恢复 042 约束）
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
    assert.equal(
      (await c.db.get("SELECT state FROM schema_migrations WHERE id='065_outbound_line_grade_only'"))?.state,
      'applied',
    );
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

const lineGradeUp = readFileSync(
  new URL('../migrations/065_outbound_line_grade_only.up.sql', import.meta.url),
  'utf8',
);

test('P13-WX 065 在完整迁移链中：校验和稳定、重复 up 幂等、只放宽 outbound_lines 约束', async () => {
  const c = await createTestDatabase();
  try {
    const row = await c.db.get(
      "SELECT checksum,state FROM schema_migrations WHERE id='065_outbound_line_grade_only'",
    );
    assert.equal(row?.state, 'applied');
    assert.equal(row?.checksum, createHash('sha256').update(lineGradeUp.replace(/\r\n/g, '\n')).digest('hex'));
    await migrateUp(c.db);
    assert.equal(
      Number(
        (await c.db.get("SELECT COUNT(*) AS n FROM schema_migrations WHERE id='065_outbound_line_grade_only'"))?.n,
      ),
      1,
    );
    // 只允许动 outbound_lines 的 042 约束：不 ALTER 入库/库存/事实表，不写数据。
    assert.match(lineGradeUp, /ALTER TABLE outbound_lines DROP CHECK outbound_line_grade_batch_chk;/);
    const statementsOnly = lineGradeUp.replace(/^--.*$/gm, '');
    assert.doesNotMatch(statementsOnly, /inbound_lines|stock_|outbound_work|outbound_shipment|product_batches/i);
    assert.doesNotMatch(statementsOnly, /\b(?:INSERT|UPDATE|DELETE|TRUNCATE)\b/i);
    // 整合后的完整链 063_print→068 均已应用（含 065）；065 只放宽出库约束，后续 066–068 不改动该约束：入库约束仍在、出库约束已移除。
    const checks = await c.db.all(
      `SELECT table_name AS tableName,constraint_name AS name FROM information_schema.table_constraints
       WHERE table_schema=DATABASE() AND constraint_type='CHECK'
         AND constraint_name IN ('inbound_line_grade_batch_chk','outbound_line_grade_batch_chk')
       ORDER BY name`,
    );
    assert.deepEqual(checks, [
      { tableName: 'inbound_lines', name: 'inbound_line_grade_batch_chk' },
    ]);
    console.log('P13_065_CHAIN checksum=stable up_idempotent=ok outbound_only=ok');
  } finally {
    await c.dispose();
  }
});
