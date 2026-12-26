import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fixture } from './fixture.ts';
import { loginWeb } from './account-fixture.ts';
import { migrateDown, migrateUp } from '../src/db/migrate.ts';
import { billingReady } from '../src/db/billing-migration.ts';
import type { Database } from '../src/db/mysql.ts';

const BILLING_TABLES = ['billing_owner_settings','billing_price_versions','billing_opening_baselines','billing_fee_events','billing_container_charges','billing_invoices','billing_invoice_source_links','billing_invoice_snapshots'];
async function fingerprint(db: Database) {
  const hasContainerType = Boolean(await db.get("SHOW COLUMNS FROM outbound_trips LIKE 'container_type'"));
  return {
    stock: await db.get('SELECT COUNT(*) AS n,COALESCE(SUM(packages),0) AS p,COALESCE(SUM(weight_tonnes),0) AS t FROM stock_aggregate'),
    journal: await db.get('SELECT COUNT(*) AS n,COALESCE(SUM(packages_delta),0) AS p,COALESCE(SUM(tonnes_delta),0) AS t FROM stock_journal'),
    inbound: await db.get('SELECT COUNT(*) AS n,COALESCE(SUM(correction_revision),0) AS r FROM inbound_receipts'),
    outbound: await db.get('SELECT COUNT(*) AS n,COALESCE(SUM(revision),0) AS r FROM outbound_orders'),
    trips: await db.get(`SELECT COUNT(*) AS n,COALESCE(SUM(${hasContainerType ? 'container_type IS NOT NULL' : '0'}),0) AS typed FROM outbound_trips`),
    audit: await db.get('SELECT COUNT(*) AS n FROM operation_log'),
  };
}
test('064 唯一计费迁移：063→064 up/down/再 up 保持既有数据，已有计费数据或柜型拒绝回退', async () => {
  const c = await fixture('063_print');
  try {
    assert.equal(await billingReady(c.db), false);
    const before = await fingerprint(c.db);
    await migrateUp(c.db);
    assert.equal(await billingReady(c.db), true);
    for (const table of BILLING_TABLES) assert.ok(await c.db.get(`SHOW TABLES LIKE '${table}'`), `${table} 必须存在`);
    assert.ok(await c.db.get("SHOW COLUMNS FROM outbound_trips LIKE 'container_type'"));
    const checkUp = await c.db.get("SELECT CHECK_CLAUSE AS clause FROM information_schema.CHECK_CONSTRAINTS WHERE CONSTRAINT_SCHEMA=DATABASE() AND CONSTRAINT_NAME='print_job_item_type_chk'");
    assert.match(String(checkUp?.clause ?? ''), /billing_statement/);
    assert.equal((await c.db.get("SELECT state FROM schema_migrations WHERE id='064_billing'"))?.state, 'applied');
    assert.equal(await c.db.get("SELECT COUNT(*) AS n FROM schema_migrations WHERE id LIKE '065_%'").then((r) => Number(r?.n)), 1);
    assert.equal((await c.db.get("SELECT state FROM schema_migrations WHERE id='065_outbound_line_grade_only'"))?.state, 'applied');
    assert.deepEqual(await fingerprint(c.db), before);
    const columnsAfterUp = await c.db.all("SELECT TABLE_NAME,COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() ORDER BY TABLE_NAME,ORDINAL_POSITION");
    await migrateDown(c.db); // 068 R1-F07 更正行非零约束放宽（空/无零差额行，结构回退）
    await migrateDown(c.db); // 067 R1-F05 结束行修订（空/仅原始快照且无 0/0 结束量，结构回退）
    await migrateDown(c.db); // 066 R1-F01 盘点快照货主（无新冻结 owner 证据，结构回退）
    await migrateDown(c.db); // 065 出库计划行仅指定等级（无仅等级行，恢复 042 约束）
    await migrateDown(c.db); // 064 计费（空表、空柜型，结构回退）
    assert.equal(await billingReady(c.db), false);
    assert.equal(await c.db.get("SHOW TABLES LIKE 'billing_invoices'"), undefined);
    assert.equal(await c.db.get("SHOW COLUMNS FROM outbound_trips LIKE 'container_type'"), undefined);
    const checkDown = await c.db.get("SELECT CHECK_CLAUSE AS clause FROM information_schema.CHECK_CONSTRAINTS WHERE CONSTRAINT_SCHEMA=DATABASE() AND CONSTRAINT_NAME='print_job_item_type_chk'");
    assert.ok(checkDown && !String(checkDown.clause).includes('billing_statement'));
    assert.deepEqual(await fingerprint(c.db), before);
    await migrateUp(c.db);
    assert.equal(await billingReady(c.db), true);
    const columnsAgain = await c.db.all("SELECT TABLE_NAME,COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() ORDER BY TABLE_NAME,ORDINAL_POSITION");
    assert.deepEqual(columnsAgain, columnsAfterUp);
    await migrateDown(c.db); // 068 R1-F07 更正行非零约束放宽（空/无零差额行，结构回退）
    await migrateDown(c.db); // 067 R1-F05 结束行修订（空/仅原始快照且无 0/0 结束量，结构回退）
    await migrateDown(c.db); // 066 R1-F01 盘点快照货主（无新冻结 owner 证据，结构回退）
    await migrateDown(c.db); // 065 出库计划行仅指定等级（无仅等级行，恢复 042 约束）；064 仍为最新，继续验证计费守卫
    await c.db.run("INSERT INTO billing_number_sequences(kind,last_no) VALUES('test',1)");
    await assert.rejects(() => migrateDown(c.db), /拒绝回退：计费设置、基线、事件、费用单、快照或占用已有数据/);
    assert.equal(await billingReady(c.db), true);
    await c.db.run("DELETE FROM billing_number_sequences WHERE kind='test'");
    await migrateDown(c.db);
    assert.equal(await billingReady(c.db), false);
  } finally { await c.dispose(); }
});
test('旧库 063 调用计费 API fail closed：409 中文原因且无半写', async () => {
  const c = await fixture('063_print');
  try {
    const web = await loginWeb(c.app, 'owner', 'test-only-password');
    const res = await web.get('/api/v1/billing/settings').query({ ownerCode: 'DEMO-SUPPLIER' });
    assert.equal(res.status, 409);
    assert.equal(res.body.code, 'SCHEMA_NOT_MIGRATED');
    // R1 F25/F26 安全错误合同：SCHEMA_NOT_MIGRATED 对外统一通用安全文案，不暴露迁移编号/内部细节。
    const safeMessage = '该功能暂未就绪，系统还需完成升级后才能使用，请联系管理员处理';
    assert.equal(res.body.message, safeMessage);
    assert.doesNotMatch(String(res.body.message), /迁移|064|计费/);
    const write = await web.post('/api/v1/billing/fee-events').set('Origin', 'http://127.0.0.1:5173').set('Idempotency-Key', '11111111-1111-4111-8111-111111111111').send({ ownerCode: 'DEMO-SUPPLIER' });
    assert.equal(write.status, 409);
    assert.equal(write.body.code, 'SCHEMA_NOT_MIGRATED');
    assert.equal(write.body.message, safeMessage);
    assert.doesNotMatch(String(write.body.message), /迁移|064|计费/);
    assert.equal(await c.db.get("SHOW TABLES LIKE 'billing_fee_events'"), undefined);
  } finally { await c.dispose(); }
});
