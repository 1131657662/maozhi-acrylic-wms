import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createTestDatabase } from '../../../scripts/mysql/test-database.ts';
import { migrateDown, migrateUp } from '../src/db/migrate.ts';
import { stockReadTable } from '../src/db/schema-support.ts';

type Db = Awaited<ReturnType<typeof createTestDatabase>>['db'];

async function fingerprint(db: Db) {
  const table = await stockReadTable(db);
  return db.get(`SELECT
    (SELECT COUNT(*) FROM ${table}) AS stockRows,
    (SELECT COALESCE(SUM(packages),0) FROM ${table}) AS packages,
    (SELECT COALESCE(SUM(weight_tonnes),0) FROM ${table}) AS tonnes,
    (SELECT COUNT(*) FROM stock_journal) AS journalRows,
    (SELECT COUNT(*) FROM inbound_receipts) AS inbound,
    (SELECT COUNT(*) FROM outbound_orders) AS outbound`);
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

const optionInsert = `INSERT INTO master_options(id,type,name,display_order,active,memo,created_at,updated_at)
  VALUES(?,?,?,?,?,?,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`;
const jobInsert = `INSERT INTO master_import_jobs
  (id,kind,file_name,file_hash,status,total_rows,valid_rows,error_rows,skipped_rows,actor,created_at,expires_at)
  VALUES(?,?,?,?,?,?,?,?,?,?,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3) + INTERVAL 24 HOUR)`;
const rowInsert = `INSERT INTO master_import_rows
  (job_id,row_no,action,product_action,message,warning,payload_json,outcome,outcome_message)
  VALUES(?,?,?,?,?,?,?,?,?)`;

test('P11 058 up/down/再 up：字典表与导入枚举扩展、约束、down 守卫、库存指纹不变', async () => {
  const c = await createTestDatabase('057_p62_exception_model_snapshot');
  try {
    await c.db.run("INSERT INTO owner(username,password_hash) VALUES('owner','x')");
    const before = await fingerprint(c.db);
    await migrateUp(c.db);
    assert.equal((await c.db.get("SELECT state FROM schema_migrations WHERE id='058_master_config'"))?.state, 'applied');

    assert.deepEqual(await columns(c.db, 'master_options'), [
      'id',
      'type',
      'name',
      'display_order',
      'active',
      'memo',
      'created_at',
      'updated_at',
    ]);
    assert.deepEqual(await columns(c.db, 'master_import_jobs'), [
      'id',
      'kind',
      'file_name',
      'file_hash',
      'status',
      'total_rows',
      'valid_rows',
      'error_rows',
      'skipped_rows',
      'actor',
      'created_at',
      'expires_at',
      'confirmed_at',
      'result_json',
    ]);
    const optionStructure = await showCreate(c.db, 'master_options');
    const jobStructure = await showCreate(c.db, 'master_import_jobs');
    const rowStructure = await showCreate(c.db, 'master_import_rows');
    assert.match(optionStructure, /UNIQUE KEY `master_option_name_uq` \(`type`,`name`\)/);
    assert.match(optionStructure, /master_option_type_chk/);
    assert.match(jobStructure, /import_job_kind_chk/);

    // 字典：同类型名称唯一、类型 CHECK、名称非空。
    await c.db.run(optionInsert, [randomUUID(), 'unit', 'KG', 10, 1, null]);
    await c.db.run(optionInsert, [randomUUID(), 'package_color', '白色', 10, 1, '示例']);
    await assert.rejects(
      c.db.run(optionInsert, [randomUUID(), 'unit', 'KG', 20, 1, null]),
      /duplicate/i,
    );
    await assert.rejects(
      c.db.run(optionInsert, [randomUUID(), 'color', '红色', 10, 1, null]),
      /check constraint/i,
    );
    await assert.rejects(c.db.run(optionInsert, [randomUUID(), 'unit', '   ', 10, 1, null]), /check constraint/i);

    // 导入任务：7 类 kind 通过、未知 kind 拒绝；valid+error+skipped=total。
    const newKindJob = randomUUID();
    await c.db.run(jobInsert, [newKindJob, 'categories', '分类.xlsx', 'a'.repeat(64), 'previewed', 2, 1, 0, 1, 'owner']);
    await assert.rejects(
      c.db.run(jobInsert, [randomUUID(), 'orders', 'a.xlsx', 'b'.repeat(64), 'previewed', 0, 0, 0, 0, 'owner']),
      /check constraint/i,
    );
    await assert.rejects(
      c.db.run(jobInsert, [randomUUID(), 'owners', 'a.xlsx', 'c'.repeat(64), 'previewed', 3, 1, 0, 1, 'owner']),
      /check constraint/i,
    );
    // 行：skip 必须带原因；error 必须带原因；create 不要求。
    const productJob = randomUUID();
    await c.db.run(jobInsert, [productJob, 'products', 'p.xlsx', 'd'.repeat(64), 'previewed', 2, 1, 1, 0, 'owner']);
    await c.db.run(rowInsert, [productJob, 2, 'create', null, null, null, JSON.stringify({ name: '甲' }), null, null]);
    await c.db.run(rowInsert, [productJob, 3, 'error', null, '货主不存在', null, JSON.stringify({ name: '乙' }), null, null]);
    // 跳过行挂在 products 任务下：退出新 kind 任务后 down 守卫仍能单独验证 skip 证据。
    await c.db.run(rowInsert, [productJob, 4, 'skip', null, '重复跳过', null, JSON.stringify({ name: '丙' }), null, null]);
    const skipJob = randomUUID();
    await c.db.run(jobInsert, [skipJob, 'vehicles', 'v.xlsx', 'e'.repeat(64), 'previewed', 1, 0, 0, 1, 'owner']);
    await c.db.run(rowInsert, [skipJob, 2, 'skip', null, '车牌已存在，跳过', null, JSON.stringify({ plate: '浙A1' }), null, null]);
    await assert.rejects(
      c.db.run(rowInsert, [skipJob, 3, 'skip', null, null, null, '{}', null, null]),
      /check constraint/i,
    );

    // down 守卫：字典行/新 kind 任务/skip 行任一存在都拒绝；先逐步清理验证每条原因。
  await migrateDown(c.db); // 068 R1-F07 更正行非零约束放宽（空/无零差额行，结构回退）
  await migrateDown(c.db); // 067 R1-F05 结束行修订（空/仅原始快照且无 0/0 结束量，结构回退）
  await migrateDown(c.db); // 066 R1-F01 盘点快照货主（无新冻结 owner 证据，结构回退）
    await migrateDown(c.db); // 065 出库计划行仅指定等级（无仅等级行，恢复 042 约束）
  await migrateDown(c.db); // 064 计费（空表、空柜型，结构回退）
  await migrateDown(c.db); // 063 B9 print (empty)
  await migrateDown(c.db); // 062 P24 目录（空结构回退）
    await migrateDown(c.db); // 062 P24 目录（空结构回退）
    await migrateDown(c.db); // 061 P21 出库趟次柜号（空证据，结构回退）
    await migrateDown(c.db); // 060 P19 通用显示方案（空表、无重量来源）
    await migrateDown(c.db); // 059 P12-1 小程序绑定（空表）
    await assert.rejects(migrateDown(c.db), /业务字典已有字典项/);
    await c.db.run('DELETE FROM master_options');
    await assert.rejects(migrateDown(c.db), /基础资料导入任务/);
    await c.db.run('DELETE FROM master_import_jobs WHERE kind NOT IN (\'products\',\'batches\')');
    await assert.rejects(migrateDown(c.db), /重复跳过行/);
    await c.db.run('DELETE FROM master_import_rows WHERE action=\'skip\'');
    await c.db.run('DELETE FROM master_import_jobs');
    await migrateDown(c.db);
    assert.equal(await c.db.get("SHOW TABLES LIKE 'master_options'"), undefined);
    assert.equal(
      (await columns(c.db, 'master_import_jobs')).includes('skipped_rows'),
      false,
      'down 必须删除 skipped_rows',
    );
    await assert.rejects(
      c.db.run(
        `INSERT INTO master_import_jobs(id,kind,file_name,file_hash,status,total_rows,valid_rows,error_rows,actor,created_at,expires_at)
         VALUES(?,'categories','a.xlsx',?,'previewed',0,0,0,'owner',UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`,
        [randomUUID(), 'f'.repeat(64)],
      ),
      /check constraint/i,
    );

    // 再 up：结构与首次一致（幂等），库存/流水/单据指纹不变。
    await migrateUp(c.db);
    assert.equal(await showCreate(c.db, 'master_options'), optionStructure);
    assert.equal(await showCreate(c.db, 'master_import_jobs'), jobStructure);
    assert.equal(await showCreate(c.db, 'master_import_rows'), rowStructure);
    assert.deepEqual(await fingerprint(c.db), before);
    console.log('P11_058 up/down/replay=pass guard=3 fingerprint=unchanged');
  } finally {
    await c.dispose();
  }
});
