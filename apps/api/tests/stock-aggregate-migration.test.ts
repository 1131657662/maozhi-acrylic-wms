import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createTestDatabase } from '../../../scripts/mysql/test-database.ts';
import { migrateDown, migrateUp } from '../src/db/migrate.ts';
import { seedDemo } from '../src/db/seed-test.ts';

type Db = Awaited<ReturnType<typeof createTestDatabase>>['db'];

const STOCK_COLUMNS =
  'warehouse_code,owner_code,product_code,packages,weight_tonnes,source_id,source_del_flag,' +
  'source_row_json,rough_area,packaging_trait,rough_location_updated_at';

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
  return {
    columns: await columns(db, table),
    indexes: await indexes(db, table),
    foreignKeys: await foreignKeys(db, table),
  };
}
/** 逐行指纹：050 前后都按 stock 的 12 个旧列比较，防止只比聚合汇总漏掉单行差异。 */
async function stockRowFingerprint(db: Db): Promise<string[]> {
  return (
    await db.all(
      `SELECT ${STOCK_COLUMNS} FROM stock ORDER BY warehouse_code,owner_code,product_code,source_del_flag`,
    )
  )
    .map((row) => JSON.stringify(row))
    .sort();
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

async function seedHistoricalException(db: Db): Promise<void> {
  // 真实历史形状（preview/dev_sample）：软删 0/0、商品已不存在、带来源行 JSON。
  await db.run(
    `INSERT IGNORE INTO master_owners(code,name,active,created_at,updated_at,source_del_flag,is_default)
     VALUES('S0001','历史货主',1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),0,0)`,
  );
  await db.run(
    `INSERT INTO stock(warehouse_code,owner_code,product_code,packages,weight_tonnes,source_id,
       source_del_flag,source_row_json)
     VALUES('WH001','S0001','P001',0,'0.0000','erp-stock-1',1,?)`,
    [JSON.stringify({ id: '1', product_code: 'P001', stock_qty: '0', stock_weight: '0.0000', del_flag: '1' })],
  );
}

test('P3-1 050 up：历史 P001 移入 stock_legacy；aggregate 只含可解析行，stock 视图 UNION 保留旧读与行数', async () => {
  const c = await createTestDatabase('049_p3_0e_exception_cycle_count');
  try {
    await seedDemo(c.db, 'test-only-password');
    await c.db.run(
      `INSERT INTO stock(warehouse_code,owner_code,product_code,packages,weight_tonnes,source_del_flag)
       VALUES('DEMO-WH','DEMO-SUPPLIER','ACR-032',3,'0.9000',1)`,
    );
    await seedHistoricalException(c.db);
    const before = await inventoryFingerprint(c.db);
    const rowsBefore = await stockRowFingerprint(c.db);

    await migrateUp(c.db, '050_stock_aggregate_key');

    assert.equal(
      (await c.db.get("SELECT state FROM schema_migrations WHERE id='050_stock_aggregate_key'"))?.state,
      'applied',
    );
    assert.equal(await tableType(c.db, 'stock'), 'VIEW');
    assert.equal(await tableType(c.db, 'stock_aggregate'), 'BASE TABLE');
    assert.equal(await tableType(c.db, 'stock_legacy'), 'BASE TABLE');

    // 历史行原列原值 + 原因/时间；不建占位商品。
    const legacy = await c.db.get(
      "SELECT * FROM stock_legacy WHERE warehouse_code='WH001' AND owner_code='S0001' AND product_code='P001'",
    );
    assert.ok(legacy);
    assert.equal(Number(legacy!.packages), 0);
    assert.equal(legacy!.weight_tonnes, '0.0000');
    assert.equal(legacy!.source_id, 'erp-stock-1');
    assert.equal(Number(legacy!.source_del_flag), 1);
    assert.match(String(legacy!.source_row_json), /P001/);
    assert.match(String(legacy!.legacy_reason), /^050:/);
    assert.ok(legacy!.migrated_at);
    assert.equal(
      Number((await c.db.get("SELECT COUNT(*) AS n FROM master_products WHERE code='P001'"))?.n),
      0,
      '不得创建占位商品',
    );

    // aggregate 只含可解析行；视图仍能看到历史行（product_id 为 NULL）。
    assert.equal(
      Number((await c.db.get('SELECT COUNT(*) AS n FROM stock_aggregate WHERE product_code=?', ['P001']))?.n),
      0,
    );
    assert.equal(
      Number((await c.db.get("SELECT COUNT(*) AS n FROM stock_aggregate WHERE product_id IS NULL"))?.n),
      0,
    );
    const legacyView = await c.db.get("SELECT packages,weight_tonnes,product_id FROM stock WHERE product_code='P001'");
    assert.deepEqual(legacyView, { packages: 0, weight_tonnes: '0.0000', product_id: null });

    assert.ok(await c.db.get("SHOW COLUMNS FROM stock_aggregate LIKE 'product_id'"));
    const product = await c.db.get("SELECT id FROM master_products WHERE code='ACR-032'");
    assert.equal(
      Number(
        (await c.db.get('SELECT COUNT(*) AS n FROM stock_aggregate WHERE product_id<>?', [String(product?.id)]))?.n,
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
    assert.deepEqual(await columns(c.db, 'stock'), await columns(c.db, 'stock_aggregate'));

    // 视图保留总行数/包吨/软删数；逐行指纹（12 个旧列）完全不变。
    const after = await inventoryFingerprint(c.db);
    assert.deepEqual(after, before, '050 不得改变库存/流水/桶计数');
    assert.deepEqual(await stockRowFingerprint(c.db), rowsBefore, '050 前后逐行指纹必须一致');
    assert.equal(
      Number((await c.db.get('SELECT COUNT(*) AS n FROM stock_aggregate WHERE source_del_flag=1'))?.n),
      1,
      '可解析软删行仍留在 aggregate',
    );
    assert.equal(Number((await c.db.get("SELECT packages FROM stock WHERE source_del_flag=0 AND product_code='ACR-032'"))?.packages), 6);
  } finally {
    await c.dispose();
  }
});

test('P3-1 050 up 拒绝：活行/非零无法解析仍 fail closed；非基础表与重复 product_id 也拒绝', async () => {
  const live = await createTestDatabase('049_p3_0e_exception_cycle_count');
  try {
    await seedDemo(live.db, 'test-only-password');
    await live.db.run(
      `INSERT INTO stock(warehouse_code,owner_code,product_code,packages,weight_tonnes,source_del_flag)
       VALUES('DEMO-WH','DEMO-SUPPLIER','MISSING-LIVE',0,'0.0000',0)`,
    );
    await assert.rejects(migrateUp(live.db), /无法解析商品/);
    assert.equal(await tableType(live.db, 'stock'), 'BASE TABLE');
    assert.equal(await tableType(live.db, 'stock_legacy'), undefined);
    assert.equal(await live.db.get("SHOW COLUMNS FROM stock LIKE 'product_id'"), undefined);
  } finally {
    await live.dispose();
  }

  const nonZero = await createTestDatabase('049_p3_0e_exception_cycle_count');
  try {
    await seedDemo(nonZero.db, 'test-only-password');
    await nonZero.db.run(
      `INSERT INTO stock(warehouse_code,owner_code,product_code,packages,weight_tonnes,source_del_flag)
       VALUES('DEMO-WH','DEMO-SUPPLIER','MISSING-NONZERO',1,'0.3000',1)`,
    );
    await assert.rejects(migrateUp(nonZero.db), /无法解析商品/);
    assert.equal(await tableType(nonZero.db, 'stock'), 'BASE TABLE');
  } finally {
    await nonZero.dispose();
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

  const view = await createTestDatabase('049_p3_0e_exception_cycle_count');
  try {
    await view.db.run('RENAME TABLE stock TO stock_hold');
    await view.db.run('CREATE ALGORITHM=MERGE VIEW stock AS SELECT * FROM stock_hold');
    await assert.rejects(migrateUp(view.db), /不是可迁移的基础表/);
    assert.equal(await tableType(view.db, 'stock'), 'VIEW');
  } finally {
    await view.dispose();
  }

  const hasColumn = await createTestDatabase('049_p3_0e_exception_cycle_count');
  try {
    await seedDemo(hasColumn.db, 'test-only-password');
    await hasColumn.db.run('ALTER TABLE stock ADD COLUMN product_id CHAR(36) NULL AFTER product_code');
    await assert.rejects(migrateUp(hasColumn.db), /product_id 已存在/);
    assert.equal(await tableType(hasColumn.db, 'stock'), 'BASE TABLE');
  } finally {
    await hasColumn.dispose();
  }
});

test('P3-1 050 down/再 up：legacy 行原样恢复、逐行指纹精确还原、结构一致', async () => {
  const c = await createTestDatabase('049_p3_0e_exception_cycle_count');
  try {
    await seedDemo(c.db, 'test-only-password');
    await seedHistoricalException(c.db);
    const before = await inventoryFingerprint(c.db);
    const rowsBefore = await stockRowFingerprint(c.db);
    const structureBefore = await structure(c.db, 'stock');

    await migrateUp(c.db, '050_stock_aggregate_key'); // 050
    const upStructure = await structure(c.db, 'stock_aggregate');

    await migrateDown(c.db); // 050
    assert.equal(await tableType(c.db, 'stock'), 'BASE TABLE');
    assert.equal(await tableType(c.db, 'stock_aggregate'), undefined);
    assert.equal(await tableType(c.db, 'stock_legacy'), undefined);
    assert.equal(
      Number(
        (await c.db.get(
          "SELECT COUNT(*) AS n FROM information_schema.VIEWS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='stock'",
        ))?.n,
      ),
      0,
    );
    assert.equal(await c.db.get("SHOW COLUMNS FROM stock LIKE 'product_id'"), undefined);
    assert.deepEqual(await stockRowFingerprint(c.db), rowsBefore, 'down 后逐行指纹必须精确还原');
    assert.deepEqual(await inventoryFingerprint(c.db), before);
    assert.deepEqual(await structure(c.db, 'stock'), structureBefore, 'down 后结构应回到 050 前');
    const restored = await c.db.get(
      "SELECT source_id,source_del_flag,packages,weight_tonnes,source_row_json FROM stock WHERE product_code='P001'",
    );
    assert.equal(restored?.source_id, 'erp-stock-1');
    assert.equal(Number(restored?.source_del_flag), 1);
    assert.equal(restored?.weight_tonnes, '0.0000');
    assert.match(String(restored?.source_row_json), /P001/);

    await migrateUp(c.db, '050_stock_aggregate_key'); // 再 up
    assert.deepEqual(await structure(c.db, 'stock_aggregate'), upStructure, '再 up 结构应一致');
    assert.deepEqual(await inventoryFingerprint(c.db), before);
    assert.deepEqual(await stockRowFingerprint(c.db), rowsBefore);
  } finally {
    await c.dispose();
  }
});

test('P3-1 050 down 拒绝：旧键重复/legacy 非 0/0/商品身份不一致/视图被改写均保持原结构', async () => {
  const c = await createTestDatabase('049_p3_0e_exception_cycle_count');
  try {
    await seedDemo(c.db, 'test-only-password');
    await seedHistoricalException(c.db);
    await migrateUp(c.db, '050_stock_aggregate_key');

    // legacy 行与 aggregate 的旧键重复（同为软删 ACR-032 行）。
    await c.db.run(
      "UPDATE stock_legacy SET warehouse_code='DEMO-WH',owner_code='DEMO-SUPPLIER',product_code='ACR-032' WHERE product_code='P001'",
    );
    await c.db.run(
      `INSERT INTO stock_aggregate(warehouse_code,owner_code,product_code,product_id,packages,weight_tonnes,source_del_flag)
       VALUES('DEMO-WH','DEMO-SUPPLIER','ACR-032',(SELECT id FROM master_products WHERE code='ACR-032'),0,'0.0000',1)`,
    );
    await assert.rejects(migrateDown(c.db), /旧键会出现重复行/);
    assert.equal(await tableType(c.db, 'stock_aggregate'), 'BASE TABLE');
    assert.equal(await tableType(c.db, 'stock'), 'VIEW');

    await c.db.run(
      "DELETE FROM stock_aggregate WHERE product_code='ACR-032' AND source_del_flag=1 AND packages=0",
    );
    await c.db.run(
      "UPDATE stock_legacy SET warehouse_code='WH001',owner_code='S0001',product_code='P001' WHERE product_code='ACR-032'",
    );

    // legacy 行改成非 0/0 时拒绝。
    await c.db.run("UPDATE stock_legacy SET packages=1 WHERE product_code='P001'");
    await assert.rejects(migrateDown(c.db), /非「软删且 0\/0」行/);
    await c.db.run("UPDATE stock_legacy SET packages=0 WHERE product_code='P001'");

    // 商品别名与 product_id 不一致。
    await c.db.run(
      `INSERT INTO master_products(code,id,owner_code,name,active,created_at,updated_at)
       VALUES('ACR-SECOND',?,'DEMO-SUPPLIER','第二商品',1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`,
      [randomUUID()],
    );
    await c.db.run("UPDATE stock_aggregate SET product_code='ACR-SECOND' WHERE product_code='ACR-032'");
    await assert.rejects(migrateDown(c.db), /商品身份无法解析/);
    await c.db.run("UPDATE stock_aggregate SET product_code='ACR-032' WHERE product_code='ACR-SECOND'");

    // 视图被改写（未同时引用 stock_legacy）。
    await c.db.run('DROP VIEW stock');
    await c.db.run(
      `CREATE ALGORITHM=MERGE SQL SECURITY INVOKER VIEW stock AS
       SELECT warehouse_code,owner_code,product_code,product_id,packages,weight_tonnes FROM stock_aggregate`,
    );
    await assert.rejects(migrateDown(c.db), /未同时引用/);
    assert.equal(await tableType(c.db, 'stock_aggregate'), 'BASE TABLE');
  } finally {
    await c.dispose();
  }
});
