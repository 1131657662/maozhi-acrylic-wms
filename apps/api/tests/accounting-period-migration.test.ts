import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createTestDatabase } from '../../../scripts/mysql/test-database.ts';
import { migrateDown, migrateUp } from '../src/db/migrate.ts';

const TABLES = ['accounting_periods', 'accounting_period_snapshots', 'accounting_period_snapshot_lines'] as const;

test('P3-0d 040 up/down/up、期间/状态约束、快照版本唯一与有数据拒绝回退', async () => {
  const c = await createTestDatabase('039_stock_journal_effective_date');
  try {
    for (const table of TABLES) assert.equal(await c.db.get(`SHOW TABLES LIKE '${table}'`), undefined, table);
    await migrateUp(c.db, '040_accounting_periods');
    for (const table of TABLES) assert.ok(await c.db.get(`SHOW TABLES LIKE '${table}'`), table);

    // 期间格式与「关账必须有操作人/时间/版本」由 CHECK 拒绝。
    await assert.rejects(
      c.db.run(
        "INSERT INTO accounting_periods(period,status,version,created_at,updated_at) VALUES('2026-13','open',0,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))",
      ),
      /accounting_period_format_ck/,
    );
    await assert.rejects(
      c.db.run(
        "INSERT INTO accounting_periods(period,status,version,created_at,updated_at) VALUES('2026-10','closed',0,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))",
      ),
      /accounting_period_closed_ck/,
    );
    await c.db.run(
      "INSERT INTO accounting_periods(period,status,version,created_at,updated_at) VALUES('2026-10','open',0,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))",
    );
    await c.db.run(
      `INSERT INTO accounting_period_snapshots
      (id,period,snapshot_version,snapshot_at,closed_at,closed_by,line_count,total_packages,total_weight_tonnes)
      VALUES(?,?,?,?,?,?,?,?,?)`,
      [randomUUID(), '2026-10', 1, '2026-11-01 00:00:00.000', '2026-11-01 00:00:00.000', 'owner', 0, 0, '0.0000'],
    );
    // 同期间快照版本唯一；快照行必须挂在已存在的快照头上。
    await assert.rejects(
      c.db.run(
        `INSERT INTO accounting_period_snapshots
        (id,period,snapshot_version,snapshot_at,closed_at,closed_by,line_count,total_packages,total_weight_tonnes)
        VALUES(?,?,?,?,?,?,?,?,?)`,
        [randomUUID(), '2026-10', 1, '2026-11-02 00:00:00.000', '2026-11-02 00:00:00.000', 'owner', 0, 0, '0.0000'],
      ),
      /accounting_period_snapshot_version_uq/,
    );
    await assert.rejects(
      c.db.run(
        'INSERT INTO accounting_period_snapshot_lines(snapshot_id,warehouse_code,owner_code,product_code,packages,weight_tonnes) VALUES(?,?,?,?,?,?)',
        [randomUUID(), 'DEMO-WH', 'DEMO-SUPPLIER', 'ACR-032', 1, '0.3025'],
      ),
      /accounting_period_snapshot_line_fk/,
    );

    // 有数据必须拒绝回退，表与行原样保留。
    let message = '';
    try {
      await migrateDown(c.db);
    } catch (error) {
      message = String(error);
    }
    assert.match(message, /拒绝回退：accounting_periods/);
    assert.ok(await c.db.get("SHOW TABLES LIKE 'accounting_periods'"));
    assert.equal(Number((await c.db.get('SELECT COUNT(*) AS total FROM accounting_periods'))?.total), 1);

    // 清空后空库 down 删除三张表，再 up 结构一致。
    await c.db.run('DELETE FROM accounting_period_snapshot_lines');
    await c.db.run('DELETE FROM accounting_period_snapshots');
    await c.db.run('DELETE FROM accounting_periods');
    const structure = await c.db.get('SHOW CREATE TABLE accounting_periods');
    await migrateDown(c.db);
    for (const table of TABLES) assert.equal(await c.db.get(`SHOW TABLES LIKE '${table}'`), undefined, table);
    await migrateUp(c.db, '040_accounting_periods');
    assert.deepEqual(await c.db.get('SHOW CREATE TABLE accounting_periods'), structure);
    console.log(
      'P3D_MIGRATION 040 up/down/up ok; period/status/version checks; duplicate snapshot version and orphan line rejected; nonempty down refused',
    );
  } finally {
    await c.dispose();
  }
});
