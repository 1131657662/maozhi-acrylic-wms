import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createTestDatabase } from '../../../scripts/mysql/test-database.ts';
import { migrateDown, migrateUp } from '../src/db/migrate.ts';
import { printReady } from '../src/db/schema-support.ts';
import { fixture } from './fixture.ts';
import { loginWeb } from './account-fixture.ts';
import type { Database } from '../src/db/mysql.ts';

const PRINT_TABLES = [
  'print_settings',
  'print_templates',
  'print_template_versions',
  'print_aliases',
  'print_alias_import_previews',
  'print_jobs',
  'print_job_items',
  'print_job_attempts',
  'print_job_snapshots',
] as const;
const CORE_TABLES = [
  'stock_aggregate',
  'stock_journal',
  'inbound_receipts',
  'inbound_lines',
  'outbound_orders',
  'outbound_lines',
  'operation_log',
  'owner',
  'master_owners',
  'master_warehouses',
  'master_customers',
  'master_products',
] as const;
const upSql = readFileSync(new URL('../migrations/063_print.up.sql', import.meta.url), 'utf8');

async function coreFingerprint(db: Database) {
  const columns: Record<string, string[]> = {};
  for (const table of CORE_TABLES) {
    columns[table] = (
      await db.all(
        `SELECT COLUMN_NAME AS name FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? ORDER BY ORDINAL_POSITION`,
        [table],
      )
    ).map((row) => String(row.name));
  }
  return {
    columns,
    stock: await db.all(
      'SELECT warehouse_code,owner_code,product_code,packages,weight_tonnes FROM stock_aggregate ORDER BY warehouse_code,owner_code,product_code',
    ),
    journal: await db.get(
      'SELECT COUNT(*) AS rows_,COALESCE(SUM(packages_delta),0) AS packages,COALESCE(SUM(tonnes_delta),0) AS tonnes FROM stock_journal',
    ),
    inbound: await db.get('SELECT COUNT(*) AS rows_,COALESCE(SUM(correction_revision),0) AS revision FROM inbound_receipts'),
    outbound: await db.get('SELECT COUNT(*) AS rows_,COALESCE(SUM(revision),0) AS revision FROM outbound_orders'),
    audit: await db.get('SELECT COUNT(*) AS rows_ FROM operation_log'),
    owners: await db.all('SELECT code,name,active FROM master_owners ORDER BY code'),
    users: await db.all('SELECT username,role,disabled_at FROM owner ORDER BY username'),
  };
}

test('B9 063 up：仅 9 张打印表/索引，不修改业务表结构或数据，校验和稳定且重复 up 幂等', async () => {
  const c = await fixture('062_p24_barcode_catalog');
  try {
    assert.equal(await printReady(c.db), false);
    assert.equal(
      (await c.db.get("SELECT MAX(id) AS latest FROM schema_migrations WHERE state='applied'"))?.latest,
      '062_p24_barcode_catalog',
    );
    const before = await coreFingerprint(c.db);
    await migrateUp(c.db);
    assert.equal(await printReady(c.db), true);
    for (const table of PRINT_TABLES) assert.ok(await c.db.get(`SHOW TABLES LIKE '${table}'`), `${table} 必须存在`);
    assert.deepEqual(await coreFingerprint(c.db), before);
    const migration = await c.db.get("SELECT checksum,state FROM schema_migrations WHERE id='063_print'");
    assert.equal(migration?.state, 'applied');
    const checksum = createHash('sha256').update(upSql.replace(/\r\n/g, '\n')).digest('hex');
    assert.equal(migration?.checksum, checksum);
    await migrateUp(c.db);
    assert.equal(Number((await c.db.get("SELECT COUNT(*) AS n FROM schema_migrations WHERE id='063_print'"))?.n), 1);

    // 只新增打印表：up SQL 不 ALTER 既有表、不删数据、不写凭据列。
    assert.doesNotMatch(upSql, /ALTER\s+TABLE\s+(?!print_templates\b)\w+/i);
    assert.doesNotMatch(upSql, /\bDELETE\s+FROM\b/i);
    assert.doesNotMatch(upSql, /DROP\s+TABLE\s+(?!print_)/i);
    const columns = await c.db.all(
      `SELECT TABLE_NAME AS tableName,COLUMN_NAME AS columnName FROM information_schema.COLUMNS
       WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME LIKE 'print\\_%' ORDER BY TABLE_NAME,ORDINAL_POSITION`,
    );
    assert.ok(columns.length > 40);
    const forbidden = ['api_url', 'jimu_token', 'export_base_url', 'reader_dsn', 'designer_url', 'password', 'secret'];
    for (const column of columns) {
      assert.equal(forbidden.includes(String(column.columnName).toLowerCase()), false, `禁止落库字段：${String(column.columnName)}`);
      if (String(column.columnName).toLowerCase() === 'token')
        assert.equal(String(column.tableName), 'print_alias_import_previews', 'token 仅允许为别名导入预览的一次性令牌');
    }

    // 关键约束与唯一键。
    const aliasesPk = await c.db.all(
      `SELECT COLUMN_NAME AS name FROM information_schema.STATISTICS
       WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='print_aliases' AND INDEX_NAME='PRIMARY' ORDER BY SEQ_IN_INDEX`,
    );
    assert.deepEqual(
      aliasesPk.map((row) => String(row.name)),
      ['owner_code', 'object_type', 'object_code'],
    );
    const jobIdem = await c.db.all(
      `SELECT COLUMN_NAME AS name FROM information_schema.STATISTICS
       WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='print_jobs' AND INDEX_NAME='print_job_idem_uq' ORDER BY SEQ_IN_INDEX`,
    );
    assert.deepEqual(
      jobIdem.map((row) => String(row.name)),
      ['operator', 'idempotency_key'],
    );
    const statusCheck = await c.db.get(
      `SELECT CONSTRAINT_NAME FROM information_schema.TABLE_CONSTRAINTS
       WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='print_jobs' AND CONSTRAINT_NAME='print_job_status_chk'`,
    );
    assert.ok(statusCheck);
    console.log('PRINT_MIGRATION up=ok print_tables=9 core_unchanged=ok checksum=stable idempotent=ok');
  } finally {
    await c.dispose();
  }
});

test('B9 063 down/再 up 只影响打印表；down 守卫拒绝删除打印数据', async () => {
  const { db, dispose } = await createTestDatabase();
  try {
    const tablesBefore = await db.all(
      "SELECT TABLE_NAME AS name FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() ORDER BY TABLE_NAME",
    );
    await migrateDown(db); // 068 R1-F07 更正行非零约束放宽（空/无零差额行，结构回退）
    await migrateDown(db); // 067 R1-F05 结束行修订（空/仅原始快照且无 0/0 结束量，结构回退）
    await migrateDown(db); // 066 R1-F01 盘点快照货主（空证据，结构回退）
    await migrateDown(db); // 065 出库计划行仅指定等级（无仅等级行，恢复 042 约束）
    await migrateDown(db); // 064 计费（空表、空柜型，结构回退）
    await migrateDown(db); // 063 B9 打印（结构回退）
    assert.equal(await printReady(db), false);
    for (const table of PRINT_TABLES) assert.equal(await db.get(`SHOW TABLES LIKE '${table}'`), undefined);
    assert.equal(
      (await db.get("SELECT MAX(id) AS latest FROM schema_migrations WHERE state='applied'"))?.latest,
      '062_p24_barcode_catalog',
    );
    await migrateUp(db);
    assert.equal(await printReady(db), true);
    for (const table of PRINT_TABLES) assert.ok(await db.get(`SHOW TABLES LIKE '${table}'`));
    const tablesAfter = await db.all(
      "SELECT TABLE_NAME AS name FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() ORDER BY TABLE_NAME",
    );
    assert.deepEqual(
      tablesAfter.map((row) => String(row.name)),
      tablesBefore.map((row) => String(row.name)),
    );

    // 任一打印表有数据（设置/任务历史/模板/别名）都拒绝回退。
    await db.run("INSERT INTO print_settings(id,updated_at) VALUES(1,UTC_TIMESTAMP(3))");
    await migrateDown(db); // 068 R1-F07 更正行非零约束放宽（空/无零差额行，结构回退）
    await migrateDown(db); // 067 R1-F05 结束行修订（空/仅原始快照且无 0/0 结束量，结构回退）
    await migrateDown(db); // 066 R1-F01 盘点快照货主（空证据，结构回退）
    await migrateDown(db); // 065 出库计划行仅指定等级（无仅等级行，恢复 042 约束）
    await migrateDown(db); // 064 计费为空时先回退；063 打印守卫仍在下一步拒绝
    await assert.rejects(() => migrateDown(db), /拒绝回退：打印配置、模板、别名或打印任务已有数据/);
    assert.equal(await printReady(db), true);
    await db.run('DELETE FROM print_settings');
    await migrateDown(db);
    assert.equal(await printReady(db), false);
    console.log('PRINT_MIGRATION down_up=ok guard=ok only_print_tables=ok');
  } finally {
    await dispose();
  }
});

test('B9 旧库（未应用 063）打印接口 fail closed：409 + 中文原因', async () => {
  const old = await fixture('062_p24_barcode_catalog');
  try {
    assert.equal(await printReady(old.db), false);
    const web = await loginWeb(old.app, 'owner', 'test-only-password');
    for (const path of [
      '/api/v1/print/buttons',
      '/api/v1/print/catalog',
      '/api/v1/print/settings',
      '/api/v1/print/templates',
      '/api/v1/print/jobs',
      '/api/v1/print/aliases',
      '/api/v1/print/aliases/template',
    ]) {
      const response = await web.get(path);
      assert.equal(response.status, 409, `${path} 必须 409：${JSON.stringify(response.body)}`);
      assert.equal(response.body.code, 'SCHEMA_NOT_MIGRATED');
      // R1 F25/F26 安全错误合同：统一通用安全文案，不暴露迁移编号/内部细节。
      assert.equal(response.body.message, '该功能暂未就绪，系统还需完成升级后才能使用，请联系管理员处理', path);
      assert.doesNotMatch(String(response.body.message), /迁移|063|打印/, path);
    }
    const create = await web
      .post('/api/v1/print/jobs')
      .set('Origin', 'http://127.0.0.1:5173')
      .send({});
    assert.equal(create.status, 409);
    assert.equal(create.body.code, 'SCHEMA_NOT_MIGRATED');
    assert.equal(create.body.message, '该功能暂未就绪，系统还需完成升级后才能使用，请联系管理员处理');
    assert.doesNotMatch(String(create.body.message), /迁移|063|打印/);
    console.log('PRINT_MIGRATION old_db_409=ok chinese_reason=ok');
  } finally {
    await old.dispose();
  }
});
