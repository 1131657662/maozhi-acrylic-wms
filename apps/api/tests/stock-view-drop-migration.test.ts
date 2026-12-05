import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createTestDatabase } from '../../../scripts/mysql/test-database.ts';
import { migrateDown, migrateUp } from '../src/db/migrate.ts';
import { seedDemo } from '../src/db/seed-test.ts';

type Db = Awaited<ReturnType<typeof createTestDatabase>>['db'];

const STOCK_COLUMNS =
  'warehouse_code,owner_code,product_code,packages,weight_tonnes,source_id,source_del_flag,' +
  'source_row_json,rough_area,packaging_trait,rough_location_updated_at,product_id';

async function tableType(db: Db, name: string): Promise<string | undefined> {
  const row = await db.get(
    `SELECT TABLE_TYPE AS type FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=?`,
    [name],
  );
  return row ? String(row.type) : undefined;
}
async function columns(db: Db, table: string): Promise<string[]> {
  return (
    await db.all(
      `SELECT COLUMN_NAME AS name FROM information_schema.COLUMNS
       WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? ORDER BY ORDINAL_POSITION`,
      [table],
    )
  ).map((row) => String(row.name));
}
async function fingerprint(db: Db) {
  const aggregate = await db.get(
    `SELECT COUNT(*) AS rows_,COALESCE(SUM(packages),0) AS packages,
      COALESCE(SUM(weight_tonnes),0) AS tonnes FROM stock_aggregate`,
  );
  const legacy = await db.get(
    `SELECT COUNT(*) AS rows_,COALESCE(SUM(packages),0) AS packages,
      COALESCE(SUM(weight_tonnes),0) AS tonnes FROM stock_legacy`,
  );
  return { aggregate, legacy };
}
async function viewFingerprint(db: Db) {
  return db.get(
    `SELECT COUNT(*) AS rows_,COALESCE(SUM(packages),0) AS packages,
      COALESCE(SUM(weight_tonnes),0) AS tonnes FROM stock`,
  );
}
async function seed050(db: Db): Promise<void> {
  await seedDemo(db, 'test-only-password');
  await migrateUp(db, '050_stock_aggregate_key');
}

test('P3-2 051 up：删除 stock 兼容视图，aggregate/legacy 数据不变', async () => {
  const c = await createTestDatabase('049_p3_0e_exception_cycle_count');
  try {
    await seed050(c.db);
    assert.equal(await tableType(c.db, 'stock'), 'VIEW');
    assert.equal(await tableType(c.db, 'stock_aggregate'), 'BASE TABLE');
    assert.equal(await tableType(c.db, 'stock_legacy'), 'BASE TABLE');
    const before = await fingerprint(c.db);
    const viewBefore = await viewFingerprint(c.db);

    await migrateUp(c.db, '051_stock_view_drop');

    assert.equal(
      (await c.db.get("SELECT state FROM schema_migrations WHERE id='051_stock_view_drop'"))?.state,
      'applied',
    );
    assert.equal(await tableType(c.db, 'stock'), undefined);
    assert.equal(await tableType(c.db, 'stock_aggregate'), 'BASE TABLE');
    assert.equal(await tableType(c.db, 'stock_legacy'), 'BASE TABLE');
    const after = await fingerprint(c.db);
    assert.deepEqual(after.aggregate, before.aggregate);
    assert.deepEqual(after.legacy, before.legacy);
    assert.equal(Number(viewBefore?.rows_), Number(after.aggregate!.rows_) + Number(after.legacy!.rows_));
  } finally {
    await c.dispose();
  }
});

test('P3-2 051 down：精确重建 050 视图；050 down 继续还原', async () => {
  const c = await createTestDatabase('049_p3_0e_exception_cycle_count');
  try {
    await seed050(c.db);
    const viewColumns = await columns(c.db, 'stock');
    await migrateUp(c.db, '051_stock_view_drop');
    assert.equal(await tableType(c.db, 'stock'), undefined);

    await migrateDown(c.db);
    assert.equal(await tableType(c.db, 'stock'), 'VIEW');
    assert.deepEqual(await columns(c.db, 'stock'), viewColumns);
    assert.deepEqual(await columns(c.db, 'stock'), await columns(c.db, 'stock_aggregate'));
    const view = await c.db.get(
      `SELECT COUNT(*) AS rows_,COALESCE(SUM(packages),0) AS packages,
        COALESCE(SUM(weight_tonnes),0) AS tonnes FROM stock`,
    );
    const aggregate = await c.db.get(
      `SELECT COUNT(*) AS rows_,COALESCE(SUM(packages),0) AS packages,
        COALESCE(SUM(weight_tonnes),0) AS tonnes FROM stock_aggregate`,
    );
    assert.deepEqual(view, aggregate);

    await migrateDown(c.db);
    assert.equal(await tableType(c.db, 'stock'), 'BASE TABLE');
    assert.equal(await tableType(c.db, 'stock_aggregate'), undefined);
    assert.equal(await tableType(c.db, 'stock_legacy'), undefined);

    await migrateUp(c.db, '051_stock_view_drop');
    assert.equal(await tableType(c.db, 'stock'), undefined);
    assert.equal(await tableType(c.db, 'stock_aggregate'), 'BASE TABLE');
  } finally {
    await c.dispose();
  }
});

test('P3-2 051 前置拒绝：视图缺失/被改写、legacy 非归档行、down 前 stock 名称存在', async () => {
  const missing = await createTestDatabase('049_p3_0e_exception_cycle_count');
  try {
    await seed050(missing.db);
    await missing.db.run('DROP VIEW stock');
    await assert.rejects(migrateUp(missing.db), /stock 不是 P3-1 兼容视图/);
    assert.equal(await tableType(missing.db, 'stock_aggregate'), 'BASE TABLE');
  } finally {
    await missing.dispose();
  }

  const rewritten = await createTestDatabase('049_p3_0e_exception_cycle_count');
  try {
    await seed050(rewritten.db);
    await rewritten.db.run('DROP VIEW stock');
    await rewritten.db.run(
      'CREATE ALGORITHM=MERGE SQL SECURITY INVOKER VIEW stock AS SELECT * FROM stock_aggregate',
    );
    await assert.rejects(migrateUp(rewritten.db), /stock 视图已被改写/);
    assert.equal(await tableType(rewritten.db, 'stock'), 'VIEW');
  } finally {
    await rewritten.dispose();
  }

  const legacy = await createTestDatabase('049_p3_0e_exception_cycle_count');
  try {
    await seed050(legacy.db);
    await legacy.db.run(
      `INSERT INTO stock_legacy(warehouse_code,owner_code,product_code,packages,weight_tonnes,source_del_flag,legacy_reason,migrated_at)
       VALUES('WH-X','DEMO-SUPPLIER','NO-PRODUCT',1,'0.0000',1,'test',UTC_TIMESTAMP(3))`,
    );
    await assert.rejects(migrateUp(legacy.db), /stock_legacy 含非归档行/);
    assert.equal(await tableType(legacy.db, 'stock'), 'VIEW');
  } finally {
    await legacy.dispose();
  }

  const down = await createTestDatabase('049_p3_0e_exception_cycle_count');
  try {
    await seed050(down.db);
    await migrateUp(down.db, '051_stock_view_drop');
    await down.db.run('CREATE TABLE stock(id INT PRIMARY KEY)');
    await assert.rejects(migrateDown(down.db), /stock 名称已存在/);
    assert.equal(await tableType(down.db, 'stock'), 'BASE TABLE');
  } finally {
    await down.dispose();
  }
});

test('P3-2 051 后 aggregate 逐行指纹与 050 前一致', async () => {
  const c = await createTestDatabase('049_p3_0e_exception_cycle_count');
  try {
    await seed050(c.db);
    const before = await c.db.all(
      `SELECT ${STOCK_COLUMNS} FROM stock_aggregate ORDER BY warehouse_code,owner_code,product_code,source_del_flag`,
    );
    await migrateUp(c.db, '051_stock_view_drop');
    const after = await c.db.all(
      `SELECT ${STOCK_COLUMNS} FROM stock_aggregate ORDER BY warehouse_code,owner_code,product_code,source_del_flag`,
    );
    assert.deepEqual(after, before);
  } finally {
    await c.dispose();
  }
});
