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

async function identity(db: Db) {
  const product = (await db.get("SELECT id,owner_code FROM master_products WHERE code='ACR-032'"))!;
  return { productId: String(product.id), owner: String(product.owner_code) };
}

async function insertAggregateStocktake(db: Db): Promise<string> {
  const id = randomUUID();
  await db.run(
    `INSERT INTO stocktakes(id,number,warehouse_code,scope_kind,status,snapshot_at,journal_watermark,
      snapshot_hash,line_count,created_by,mode)
    VALUES(?,?,'DEMO-WH','warehouse','counting',UTC_TIMESTAMP(3),0,'',0,'owner','open')`,
    [id, `PD-047-aggregate-${id.slice(0, 8)}`],
  );
  return id;
}

async function insertBucketStocktake(db: Db): Promise<string> {
  const id = randomUUID();
  await db.run(
    `INSERT INTO stocktakes(id,number,warehouse_code,scope_kind,inventory_layer,status,snapshot_at,
      journal_watermark,snapshot_hash,line_count,created_by,mode)
    VALUES(?,?,'DEMO-WH','warehouse','bucket','counting',UTC_TIMESTAMP(3),0,'',0,'owner','open')`,
    [id, `PD-047-bucket-${id.slice(0, 8)}`],
  );
  return id;
}

const snapshotInsert = `INSERT INTO stocktake_bucket_snapshots
  (stocktake_id,owner_code,product_id,product_code,product_name,batch_id,grade,piece_weight_grams,pieces)
  VALUES(?,?,?,'ACR-032','腈纶原料 · 合成样本',?,?,?,?)`;

const readingInsert = `INSERT INTO stocktake_bucket_readings
  (stocktake_id,owner_code,product_id,batch_id,grade,piece_weight_grams,pieces)
  VALUES(?,?,?,?,?,?,?)`;

test('P3-3b2b1 047 up/down/再 up：盘点头分层、桶键快照/读数、约束与 down 守卫', async () => {
  const c = await createTestDatabase('046_bucket_correction');
  try {
    await seedDemo(c.db, 'test-only-password');
    const { productId, owner } = await identity(c.db);
    const aggregateId = await insertAggregateStocktake(c.db);
    const before = await fingerprint(c.db);

    await migrateUp(c.db);
    assert.equal(
      (await c.db.get("SELECT state FROM schema_migrations WHERE id='047_bucket_stocktake'"))?.state,
      'applied',
    );
    // 历史盘点头由 DEFAULT 回填 aggregate，不被重标。
    assert.equal(
      (await c.db.get('SELECT inventory_layer FROM stocktakes WHERE id=?', [aggregateId]))?.inventory_layer,
      'aggregate',
    );
    assert.deepEqual(await columns(c.db, 'stocktake_bucket_snapshots'), [
      'stocktake_id',
      'owner_code',
      'product_id',
      'product_code',
      'product_name',
      'batch_id',
      'grade',
      'batch_key',
      'grade_key',
      'piece_weight_grams',
      'pieces',
    ]);
    assert.deepEqual(await columns(c.db, 'stocktake_bucket_readings'), [
      'stocktake_id',
      'owner_code',
      'product_id',
      'batch_id',
      'grade',
      'batch_key',
      'grade_key',
      'piece_weight_grams',
      'pieces',
      'revision',
      'updated_by',
      'updated_at',
    ]);
    const triggers = (
      await c.db.all(
        `SELECT trigger_name AS name FROM information_schema.triggers
        WHERE trigger_schema=DATABASE() AND event_object_table='stocktake_bucket_snapshots' ORDER BY trigger_name`,
      )
    ).map((row) => String(row.name));
    assert.deepEqual(triggers, ['stocktake_bucket_snapshot_no_delete', 'stocktake_bucket_snapshot_no_update']);

    const bucketId = await insertBucketStocktake(c.db);
    await c.db.run(snapshotInsert, [bucketId, owner, productId, null, null, 305500, 3]);
    await c.db.run(readingInsert, [bucketId, owner, productId, null, null, 305500, null]);

    // 负例：重复桶键、负件数、100g 精度、无批次带等级、空串等级、批次跨商品、商品跨货主。
    await assert.rejects(c.db.run(snapshotInsert, [bucketId, owner, productId, null, null, 305500, 1]), /Duplicate entry/i);
    await assert.rejects(c.db.run(snapshotInsert, [bucketId, owner, productId, null, null, 306000, -1]), /check constraint/i);
    await assert.rejects(c.db.run(snapshotInsert, [bucketId, owner, productId, null, null, 305550, 1]), /check constraint/i);
    await assert.rejects(c.db.run(snapshotInsert, [bucketId, owner, productId, null, 'A', 306000, 1]), /check constraint/i);
    const batchId = randomUUID();
    await c.db.run(
      `INSERT INTO product_batches(id,owner_code,product_id,batch_no,created_at,updated_at)
      VALUES(?,?,?,'B-047-1',UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`,
      [batchId, owner, productId],
    );
    await assert.rejects(c.db.run(snapshotInsert, [bucketId, owner, productId, batchId, '', 306000, 1]), /check constraint/i);
    const otherProduct = randomUUID();
    await c.db.run(
      `INSERT INTO master_products(code,id,owner_code,name,active,created_at,updated_at,source_kind,source_del_flag,inventory_eligible)
      VALUES('ACR-047-OTHER',?,?,'047 其他商品',1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),'erp-product',0,1)`,
      [otherProduct, owner],
    );
    const otherBatch = randomUUID();
    await c.db.run(
      `INSERT INTO product_batches(id,owner_code,product_id,batch_no,created_at,updated_at)
      VALUES(?,?,?,'B-047-OTHER',UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`,
      [otherBatch, owner, otherProduct],
    );
    await assert.rejects(c.db.run(snapshotInsert, [bucketId, owner, productId, otherBatch, 'A', 307000, 1]), /foreign key constraint/i);
    // 读数：负件数、非快照桶键（复合外键）。
    await assert.rejects(c.db.run(readingInsert, [bucketId, owner, productId, null, null, 306000, -1]), /check constraint/i);
    await assert.rejects(c.db.run(readingInsert, [bucketId, owner, productId, null, null, 306000, 1]), /foreign key constraint/i);

    // 快照不可变。
    await assert.rejects(
      c.db.run('UPDATE stocktake_bucket_snapshots SET pieces=9 WHERE stocktake_id=?', [bucketId]),
      /immutable/i,
    );
    await assert.rejects(
      c.db.run('DELETE FROM stocktake_bucket_snapshots WHERE stocktake_id=?', [bucketId]),
      /immutable/i,
    );

    // down 守卫：桶层盘点头即拒绝；即使表头清掉，表内数据仍由 guardedTables 拒绝。
    const snapshotStructure = await showCreate(c.db, 'stocktake_bucket_snapshots');
    const readingStructure = await showCreate(c.db, 'stocktake_bucket_readings');
    await rewindP53Migrations(c.db);

    await migrateDown(c.db); // 054 P5-2 月单/趟级更正链（空表）
    await migrateDown(c.db); // 053 P5-1 趟次/计划变更（空证据，结构回退）
    await migrateDown(c.db); // 052 P5-0 发货行四态/盘盈货主（空证据，结构回退）
    await migrateDown(c.db); // 051 删除 stock 兼容视图（结构回退，保留物理表）
    await migrateDown(c.db); // 050 聚合表改名（结构回退，保留库存）
    await migrateDown(c.db); // 049 P3-0e（空表）
    await migrateDown(c.db); // 048 导入任务（空表）
    await assert.rejects(migrateDown(c.db), /桶层盘点单/);
    await c.db.run("DROP TRIGGER stocktake_bucket_snapshot_no_update");
    await c.db.run("DROP TRIGGER stocktake_bucket_snapshot_no_delete");
    await c.db.run('DELETE FROM stocktake_bucket_readings WHERE stocktake_id=?', [bucketId]);
    await c.db.run('DELETE FROM stocktake_bucket_snapshots WHERE stocktake_id=?', [bucketId]);
    await c.db.run('DELETE FROM stocktakes WHERE id=?', [bucketId]);
    // 桶层表头/快照已清理，重放 down→再 up；聚合层盘点单保留且不丢业务数据。
    await migrateDown(c.db);
    assert.equal(await c.db.get("SHOW TABLES LIKE 'stocktake_bucket_snapshots'"), undefined);
    assert.equal(await c.db.get("SHOW TABLES LIKE 'stocktake_bucket_readings'"), undefined);
    assert.equal(await c.db.get("SHOW COLUMNS FROM stocktakes LIKE 'inventory_layer'"), undefined);
    assert.equal(
      (await c.db.get('SELECT id FROM stocktakes WHERE id=?', [aggregateId]))?.id,
      aggregateId,
    );
    await migrateUp(c.db);
    assert.equal(await showCreate(c.db, 'stocktake_bucket_snapshots'), snapshotStructure);
    assert.equal(await showCreate(c.db, 'stocktake_bucket_readings'), readingStructure);
    assert.equal(
      (await c.db.get('SELECT inventory_layer FROM stocktakes WHERE id=?', [aggregateId]))?.inventory_layer,
      'aggregate',
    );
    assert.deepEqual(await fingerprint(c.db), before, '047 up/down 不得改变库存/流水');
    console.log('P3_3B2B1_047 up=column+2tables down=guard+drop replay=pass fingerprint=unchanged');
  } finally {
    await c.dispose();
  }
});
