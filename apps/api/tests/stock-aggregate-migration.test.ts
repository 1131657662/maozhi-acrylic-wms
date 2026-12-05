import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createTestDatabase } from '../../../scripts/mysql/test-database.ts';
import { migrateDown, migrateUp } from '../src/db/migrate.ts';
import { seedDemo } from '../src/db/seed-test.ts';

type Db = Awaited<ReturnType<typeof createTestDatabase>>['db'];

async function columns(db: Db, table: string): Promise<string[]> {
  return (
    await db.all(
      `SELECT COLUMN_NAME AS name FROM information_schema.COLUMNS
       WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? ORDER BY ORDINAL_POSITION`,
      [table],
    )
  ).map((row) => String(row.name));
}
async function indexes(db: Db, table: string): Promise<string[]> {
  return (
    await db.all(
      `SELECT INDEX_NAME AS name FROM information_schema.STATISTICS
       WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? GROUP BY INDEX_NAME ORDER BY INDEX_NAME`,
      [table],
    )
  ).map((row) => String(row.name));
}
async function tableType(db: Db, name: string): Promise<string | undefined> {
  const row = await db.get(
    'SELECT TABLE_TYPE AS type FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=?',
    [name],
  );
  return row ? String(row.type) : undefined;
}
async function foreignKeys(db: Db, table: string): Promise<string[]> {
  return (
    await db.all(
      `SELECT CONSTRAINT_NAME AS name FROM information_schema.TABLE_CONSTRAINTS
       WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? AND CONSTRAINT_TYPE='FOREIGN KEY'
       ORDER BY CONSTRAINT_NAME`,
      [table],
    )
  ).map((row) => String(row.name));
}
async function structure(db: Db, table: string) {
  return { columns: await columns(db, table), indexes: await indexes(db, table), foreignKeys: await foreignKeys(db, table) };
}
async function inventoryFingerprint(db: Db) {
  return db.get(`SELECT
    (SELECT COUNT(*) FROM stock) AS row_count,
    (SELECT COALESCE(SUM(packages),0) FROM stock) AS packages,
    (SELECT COALESCE(SUM(weight_tonnes),0) FROM stock) AS tonnes,
    (SELECT COUNT(*) FROM stock WHERE source_del_flag=1) AS deleted,
    (SELECT COUNT(*) FROM stock_journal) AS journal,
    (SELECT COUNT(*) FROM stock_buckets) AS buckets`);
}

test('P3-1 050 up：stock→stock_aggregate、product_id 回填/键/视图，库存与流水指纹不变', async () => {
  const c = await createTestDatabase('049_p3_0e_exception_cycle_count');
  try {
    await seedDemo(c.db, 'test-only-password');
    await c.db.run(
      `INSERT INTO stock(warehouse_code,owner_code,product_code,packages,weight_tonnes,source_del_flag)
       VALUES('DEMO-WH','DEMO-SUPPLIER','ACR-032',3,'0.9000',1)`,
    );
    const before = await inventoryFingerprint(c.db);

    await migrateUp(c.db);

    assert.equal(
      (await c.db.get("SELECT state FROM schema_migrations WHERE id='050_stock_aggregate_key'"))?.state,
      'applied',
    );
    assert.equal(await tableType(c.db, 'stock'), 'VIEW');
    assert.equal(await tableType(c.db, 'stock_aggregate'), 'BASE TABLE');
    assert.ok(await c.db.get("SHOW COLUMNS FROM stock_aggregate LIKE 'product_id'"));
    assert.equal(
      Number((await c.db.get("SELECT COUNT(*) AS n FROM stock_aggregate WHERE product_id IS NULL"))?.n),
      0,
    );
    const product = await c.db.get("SELECT id FROM master_products WHERE code='ACR-032'");
    assert.ok(product?.id);
    assert.equal(
      Number(
        (await c.db.get('SELECT COUNT(*) AS n FROM stock_aggregate WHERE product_id<>?', [String(product.id)]))?.n,
      ),
      0,
    );
    const uniqueKeys = await indexes(c.db, 'stock_aggregate');
    assert.ok(uniqueKeys.includes('PRIMARY'));
    assert.ok(uniqueKeys.includes('stock_aggregate_code_uq'));
    assert.ok(uniqueKeys.includes('stock_source_id'));
    assert.deepEqual(
      (
        await c.db.all(
          `SELECT COLUMN_NAME AS name FROM information_schema.STATISTICS
           WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='stock_aggregate' AND INDEX_NAME='PRIMARY'
           ORDER BY SEQ_IN_INDEX`,
        )
      ).map((row) => String(row.name)),
      ['warehouse_code', 'owner_code', 'product_id', 'source_del_flag'],
    );
    const viewColumns = await columns(c.db, 'stock');
    const baseColumns = await columns(c.db, 'stock_aggregate');
    assert.deepEqual(viewColumns, baseColumns);
    const after = await inventoryFingerprint(c.db);
    assert.deepEqual(after, before, '050 不得改变库存/流水/桶数量');
    assert.equal(
      Number((await c.db.get('SELECT COUNT(*) AS n FROM stock_aggregate WHERE source_del_flag=1'))?.n),
      1,
      '软删历史行必须保留',
    );
    const view = await c.db.get("SELECT packages,weight_tonnes FROM stock WHERE source_del_flag=0");
    assert.equal(Number(view?.packages), 6);
  } finally {
    await c.dispose();
  }
});

test('P3-1 050 up 拒绝：无法解析商品 / 货主不一致时零结构变化', async () => {
  const unresolved = await createTestDatabase('049_p3_0e_exception_cycle_count');
  try {
    await seedDemo(unresolved.db, 'test-only-password');
    await unresolved.db.run(
      `INSERT INTO stock(warehouse_code,owner_code,product_code,packages,weight_tonnes,source_del_flag)
       VALUES('DEMO-WH','DEMO-SUPPLIER','MISSING-PRODUCT',1,'0.1000',0)`,
    );
    await assert.rejects(migrateUp(unresolved.db), /无法解析商品/);
    assert.equal(await tableType(unresolved.db, 'stock'), 'BASE TABLE');
    assert.equal(await tableType(unresolved.db, 'stock_aggregate'), undefined);
    assert.equal(await unresolved.db.get("SHOW COLUMNS FROM stock LIKE 'product_id'"), undefined);
  } finally {
    await unresolved.dispose();
  }

  const mismatch = await createTestDatabase('049_p3_0e_exception_cycle_count');
  try {
    await seedDemo(mismatch.db, 'test-only-password');
    await mismatch.db.run(
      `INSERT INTO master_owners(code,name,active,created_at,updated_at,source_del_flag,is_default)
       VALUES('S0002','第二货主',1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),0,0)`,
    );
    await mismatch.db.run(
      `INSERT INTO stock(warehouse_code,owner_code,product_code,packages,weight_tonnes,source_del_flag)
       VALUES('DEMO-WH','S0002','ACR-032',1,'0.1000',0)`,
    );
    await assert.rejects(migrateUp(mismatch.db), /货主与商品货主不一致/);
    assert.equal(await tableType(mismatch.db, 'stock'), 'BASE TABLE');
  } finally {
    await mismatch.dispose();
  }
});

test('P3-1 050 down/再 up：结构还原、视图移除、数据与指纹不变、旧键守卫', async () => {
  const c = await createTestDatabase('049_p3_0e_exception_cycle_count');
  try {
    await seedDemo(c.db, 'test-only-password');
    const before = await inventoryFingerprint(c.db);
    const structureBefore = await structure(c.db, 'stock');

    await migrateUp(c.db); // 050
    const upStructure = await structure(c.db, 'stock_aggregate');

    await migrateDown(c.db); // 050
    assert.equal(await tableType(c.db, 'stock'), 'BASE TABLE');
    assert.equal(await tableType(c.db, 'stock_aggregate'), undefined);
    assert.equal(await tableType(c.db, 'stock'), 'BASE TABLE');
    assert.equal(
      Number(
        (await c.db.get(
          "SELECT COUNT(*) AS n FROM information_schema.VIEWS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='stock'",
        ))?.n,
      ),
      0,
    );
    assert.equal(await c.db.get("SHOW COLUMNS FROM stock LIKE 'product_id'"), undefined);
    assert.ok(!(await columns(c.db, 'stock')).includes('product_id'));
    assert.deepEqual(await inventoryFingerprint(c.db), before);
    assert.deepEqual(await structure(c.db, 'stock'), structureBefore, 'down 后结构应回到 050 前');

    await migrateUp(c.db); // 再 up
    assert.deepEqual(await structure(c.db, 'stock_aggregate'), upStructure, '再 up 结构应一致');
    assert.deepEqual(await inventoryFingerprint(c.db), before);
  } finally {
    await c.dispose();
  }
});

test('P3-1 050 down 拒绝：兼容视图被改写或商品别名与 product_id 不一致时保持原结构', async () => {
  const c = await createTestDatabase('049_p3_0e_exception_cycle_count');
  try {
    await seedDemo(c.db, 'test-only-password');
    await migrateUp(c.db);

    const secondProduct = 'ACR-SECOND';
    await c.db.run(
      `INSERT INTO master_products(code,id,owner_code,name,active,created_at,updated_at)
       VALUES(?,?,'DEMO-SUPPLIER','第二商品',1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`,
      [secondProduct, randomUUID()],
    );
    // product_id 仍指向 ACR-032，但别名被改写：旧键回退不再无歧义。
    await c.db.run("UPDATE stock_aggregate SET product_code=? WHERE product_code='ACR-032'", [secondProduct]);
    await assert.rejects(migrateDown(c.db), /商品身份无法解析/);
    assert.equal(await tableType(c.db, 'stock_aggregate'), 'BASE TABLE');
    assert.equal(await tableType(c.db, 'stock'), 'VIEW');

    // 还原别名，破坏视图定义后同样拒绝回退。
    await c.db.run("UPDATE stock_aggregate SET product_code='ACR-032' WHERE product_code=?", [secondProduct]);
    await c.db.run('DROP VIEW stock');
    await c.db.run(
      `CREATE ALGORITHM=MERGE SQL SECURITY INVOKER VIEW stock AS
       SELECT warehouse_code,owner_code,product_code,product_id,packages,weight_tonnes FROM stock_aggregate`,
    );
    await assert.rejects(migrateDown(c.db), /兼容视图.*列与基表不一致/);
    assert.equal(await tableType(c.db, 'stock_aggregate'), 'BASE TABLE');
  } finally {
    await c.dispose();
  }
});
