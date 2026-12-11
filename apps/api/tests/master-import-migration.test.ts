import { test } from 'node:test';
import { rewindP53Migrations } from './p53-fixture.ts';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createTestDatabase } from '../../../scripts/mysql/test-database.ts';
import { migrateDown, migrateUp } from '../src/db/migrate.ts';
import { seedDemo } from '../src/db/seed-test.ts';
import { stockReadTable } from '../src/db/schema-support.ts';

type Db = Awaited<ReturnType<typeof createTestDatabase>>['db'];

async function fingerprint(db: Db) {
  const table = await stockReadTable(db);
  return db.get(`SELECT
    (SELECT COUNT(*) FROM ${table}) AS stockRows,
    (SELECT COALESCE(SUM(packages),0) FROM ${table}) AS packages,
    (SELECT COALESCE(SUM(weight_tonnes),0) FROM ${table}) AS tonnes,
    (SELECT COUNT(*) FROM stock_journal) AS journalRows,
    (SELECT COALESCE(SUM(packages_delta),0) FROM stock_journal) AS journalPackages,
    (SELECT COALESCE(SUM(tonnes_delta),0) FROM stock_journal) AS journalTonnes`);
}

async function showCreate(db: Db, table: string): Promise<string> {
  const row = await db.get(`SHOW CREATE TABLE \`${table}\``);
  return String(row?.['Create Table']).replace(/ AUTO_INCREMENT=\d+/g, '');
}

async function columns(db: Db, table: string): Promise<string[]> {
  return (
    await db.all(
      `SELECT column_name AS name FROM information_schema.columns
      WHERE table_schema=DATABASE() AND table_name=? ORDER BY ordinal_position`,
      [table],
    )
  ).map((row) => String(row.name));
}

const jobInsert = `INSERT INTO master_import_jobs
  (id,kind,file_name,file_hash,status,total_rows,valid_rows,error_rows,actor,created_at,expires_at,confirmed_at,result_json)
  VALUES(?,?,?,?,?,?,?,?,?,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3) + INTERVAL 24 HOUR,?,?)`;
const rowInsert = `INSERT INTO master_import_rows
  (job_id,row_no,action,product_action,message,warning,payload_json,outcome,outcome_message)
  VALUES(?,?,?,?,?,?,?,?,?)`;

test('P2-6 048 up/down/再 up：导入任务与逐行暂存、约束、级联与 down 守卫', async () => {
  const c = await createTestDatabase('047_bucket_stocktake');
  try {
    await seedDemo(c.db, 'test-only-password');
    const before = await fingerprint(c.db);

    await migrateUp(c.db);
    assert.equal(
      (await c.db.get("SELECT state FROM schema_migrations WHERE id='048_master_import_jobs'"))?.state,
      'applied',
    );
    assert.deepEqual(await columns(c.db, 'master_import_jobs'), [
      'id',
      'kind',
      'file_name',
      'file_hash',
      'status',
      'total_rows',
      'valid_rows',
      'error_rows',
      // 058 P11 起新增：valid + error + skipped = total。
      'skipped_rows',
      'actor',
      'created_at',
      'expires_at',
      'confirmed_at',
      'result_json',
    ]);
    assert.deepEqual(await columns(c.db, 'master_import_rows'), [
      'job_id',
      'row_no',
      'action',
      'product_action',
      'message',
      'warning',
      'payload_json',
      'outcome',
      'outcome_message',
    ]);
    const fks = (
      await c.db.all(
        `SELECT constraint_name AS name FROM information_schema.table_constraints
        WHERE table_schema=DATABASE() AND table_name IN ('master_import_jobs','master_import_rows')
          AND constraint_type='FOREIGN KEY' ORDER BY constraint_name`,
      )
    ).map((row) => String(row.name));
    assert.deepEqual(fks, ['import_job_actor_fk', 'import_row_job_fk']);

    // 预览任务 + 行：有效行 create、错误行必须带原因；payload 必须是 JSON。
    const jobId = randomUUID();
    await c.db.run(jobInsert, [jobId, 'products', '商品导入.xlsx', 'a'.repeat(64), 'previewed', 2, 1, 1, 'owner', null, null]);
    await c.db.run(rowInsert, [jobId, 2, 'create', null, null, null, JSON.stringify({ name: '批次测试商品' }), null, null]);
    await c.db.run(rowInsert, [jobId, 3, 'error', null, '货主不存在', null, JSON.stringify({ name: '错误行' }), null, null]);

    // 负例：计数不守恒、类型/状态非法、未知 actor、错误行无原因、payload 非 JSON、product_action 非法。
    await assert.rejects(
      c.db.run(jobInsert, [randomUUID(), 'products', 'a.xlsx', 'b'.repeat(64), 'previewed', 2, 0, 1, 'owner', null, null]),
      /check constraint/i,
    );
    await assert.rejects(
      c.db.run(jobInsert, [randomUUID(), 'orders', 'a.xlsx', 'b'.repeat(64), 'previewed', 0, 0, 0, 'owner', null, null]),
      /check constraint/i,
    );
    await assert.rejects(
      c.db.run(jobInsert, [randomUUID(), 'batches', 'a.xlsx', 'b'.repeat(64), 'done', 0, 0, 0, 'owner', null, null]),
      /check constraint/i,
    );
    await assert.rejects(
      c.db.run(jobInsert, [randomUUID(), 'batches', 'a.xlsx', 'b'.repeat(64), 'previewed', 0, 0, 0, 'nobody', null, null]),
      /foreign key constraint/i,
    );
    await assert.rejects(
      c.db.run(rowInsert, [jobId, 4, 'error', null, null, null, '{}', null, null]),
      /check constraint/i,
    );
    await assert.rejects(
      c.db.run(rowInsert, [jobId, 5, 'create', 'skip', null, null, '{}', null, null]),
      /check constraint/i,
    );
    await assert.rejects(c.db.run(rowInsert, [jobId, 6, 'create', null, null, null, 'not-json', null, null]), /invalid JSON|Data truncated/i);

    // 确认态完整性：必须同时有 confirmed_at 与 result_json；预览态不得带确认结果。
    await assert.rejects(
      c.db.run(jobInsert, [randomUUID(), 'products', 'a.xlsx', 'c'.repeat(64), 'confirmed', 0, 0, 0, 'owner', null, null]),
      /check constraint/i,
    );
    await assert.rejects(
      c.db.run(jobInsert, [
        randomUUID(),
        'products',
        'a.xlsx',
        'c'.repeat(64),
        'previewed',
        0,
        0,
        0,
        'owner',
        null,
        JSON.stringify({ total: 0 }),
      ]),
      /check constraint/i,
    );
    const confirmedId = randomUUID();
    await c.db.run(jobInsert, [
      confirmedId,
      'batches',
      '批次导入.xlsx',
      'd'.repeat(64),
      'confirmed',
      1,
      1,
      0,
      'owner',
      new Date().toISOString().slice(0, 19).replace('T', ' '),
      JSON.stringify({ total: 1, created: 1, failed: 0 }),
    ]);
    await c.db.run(rowInsert, [confirmedId, 2, 'create', 'reuse', null, null, JSON.stringify({ batchNo: 'B-048' }), 'created', null]);
    await assert.rejects(
      c.db.run(rowInsert, [confirmedId, 3, 'create', 'create', null, null, '{}', 'error', null]),
      /check constraint/i,
    );

    // 行随任务级联删除。
    await c.db.run('DELETE FROM master_import_jobs WHERE id=?', [jobId]);
    assert.equal(
      Number((await c.db.get('SELECT COUNT(*) AS total FROM master_import_rows WHERE job_id=?', [jobId]))?.total),
      0,
    );

    // down 守卫：已确认导入是证据 → 拒绝；仅预览/过期预览可回退。
    const jobsStructure = await showCreate(c.db, 'master_import_jobs');
    const rowsStructure = await showCreate(c.db, 'master_import_rows');
  await rewindP53Migrations(c.db);

  await migrateDown(c.db); // 054 P5-2 月单/趟级更正链（空表）
  await migrateDown(c.db); // 053 P5-1 趟次/计划变更（空证据，结构回退）
  await migrateDown(c.db); // 052 P5-0 发货行四态/盘盈货主（空证据，结构回退）
  await migrateDown(c.db); // 051 删除 stock 兼容视图（结构回退，保留物理表）
  await migrateDown(c.db); // 050 聚合表改名（结构回退，保留库存）
  await migrateDown(c.db); // 049 P3-0e（空表）
    await assert.rejects(migrateDown(c.db), /导入任务/);

    const previewId = randomUUID();
    await c.db.run(jobInsert, [previewId, 'products', '仅预览.xlsx', 'e'.repeat(64), 'previewed', 0, 0, 0, 'owner', null, null]);
    await c.db.run(
      `UPDATE master_import_jobs SET created_at=UTC_TIMESTAMP(3) - INTERVAL 48 HOUR,
        expires_at=UTC_TIMESTAMP(3) - INTERVAL 24 HOUR WHERE id=?`,
      [previewId],
    );
    await c.db.run('DELETE FROM master_import_jobs WHERE id=?', [confirmedId]);
    await migrateDown(c.db);
    assert.equal(await c.db.get("SHOW TABLES LIKE 'master_import_jobs'"), undefined);
    assert.equal(await c.db.get("SHOW TABLES LIKE 'master_import_rows'"), undefined);

    await migrateUp(c.db);
    assert.equal(await showCreate(c.db, 'master_import_jobs'), jobsStructure);
    assert.equal(await showCreate(c.db, 'master_import_rows'), rowsStructure);
    assert.deepEqual(await fingerprint(c.db), before, '048 up/down 不得改变库存/流水');
    console.log('P2_6_048 up=2tables+constraints down=guard+drop replay=pass fingerprint=unchanged');
  } finally {
    await c.dispose();
  }
});
