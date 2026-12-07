import { test } from 'node:test';
import { rewindP53Migrations } from './p53-fixture.ts';
import assert from 'node:assert/strict';
import { createTestDatabase } from '../../../scripts/mysql/test-database.ts';
import { migrateDown, migrateUp } from '../src/db/migrate.ts';

const TABLES = ['outbound_work_sessions', 'outbound_work_items', 'outbound_work_events'];

async function hasTable(db: import('../src/db/mysql.ts').Database, table: string): Promise<boolean> {
  return Boolean(
    await db.get(
      'SELECT table_name AS name FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name=?',
      [table],
    ),
  );
}

test('P4-1 043 up/down：作业清单三表按依赖顺序建立与回退，可再次 up', async () => {
  const { db, dispose } = await createTestDatabase('042_line_batch_grade');
  try {
    for (const table of TABLES) assert.equal(await hasTable(db, table), false);
    await migrateUp(db);
    for (const table of TABLES) assert.equal(await hasTable(db, table), true);
    const columns = await db.all(
      `SELECT column_name AS name FROM information_schema.columns
      WHERE table_schema=DATABASE() AND table_name='outbound_work_items'
        AND column_name IN ('scan_fact_id','client_key','status','replaced_by_item_id','unit_weight_grams')
      ORDER BY column_name`,
    );
    assert.equal(columns.length, 5);
    await rewindP53Migrations(db);

    await migrateDown(db); // 054 P5-2 月单/趟级更正链（空表）
    await migrateDown(db); // 053 P5-1 趟次/计划变更（空证据，结构回退）
  await migrateDown(db); // 052 P5-0 发货行四态/盘盈货主（空证据，结构回退）
  await migrateDown(db); // 051 删除 stock 兼容视图（结构回退，保留物理表）
  await migrateDown(db); // 050 聚合表改名（结构回退，保留库存）
  await migrateDown(db); // 049 P3-0e（空表）
    await migrateDown(db); // 048 导入任务（空表）
    await migrateDown(db); // 047 桶层盘点
    await migrateDown(db); // 046 桶更正证据表
    await migrateDown(db); // 045 桶层/切换运行
    await migrateDown(db); // 044 行身份/桶基础表
    await migrateDown(db); // 043 作业清单
    for (const table of TABLES) assert.equal(await hasTable(db, table), false);
    assert.equal(await db.get("SELECT id FROM schema_migrations WHERE id='043_outbound_work_list'"), undefined);
    await migrateUp(db);
    for (const table of TABLES) assert.equal(await hasTable(db, table), true);
    console.log('P4_1_MIGRATION up=3tables down=0tables reup=3tables');
  } finally {
    await dispose();
  }
});
