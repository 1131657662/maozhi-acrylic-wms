import { test } from 'node:test';
import { rewindP53Migrations } from './p53-fixture.ts';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createTestDatabase } from '../../../scripts/mysql/test-database.ts';
import { migrateDown, migrateUp } from '../src/db/migrate.ts';
import { seedDemo } from '../src/db/seed-test.ts';
import { stockReadTable } from '../src/db/schema-support.ts';

type Db = Awaited<ReturnType<typeof createTestDatabase>>['db'];

async function columns(db: Db, table: string): Promise<string[]> {
  return (
    await db.all(
      `SELECT column_name AS name FROM information_schema.columns
       WHERE table_schema=DATABASE() AND table_name=? ORDER BY ordinal_position`,
      [table],
    )
  ).map((row) => String(row.name));
}
async function triggers(db: Db, table: string): Promise<string[]> {
  return (
    await db.all(
      `SELECT trigger_name AS name FROM information_schema.triggers
       WHERE trigger_schema=DATABASE() AND event_object_table=? ORDER BY trigger_name`,
      [table],
    )
  ).map((row) => String(row.name));
}
async function fingerprint(db: Db) {
  const table = await stockReadTable(db);
  return db.get(`SELECT
    (SELECT COUNT(*) FROM ${table}) AS stockRows,
    (SELECT COALESCE(SUM(packages),0) FROM ${table}) AS packages,
    (SELECT COALESCE(SUM(weight_tonnes),0) FROM ${table}) AS tonnes,
    (SELECT COUNT(*) FROM stock_journal) AS journalRows,
    (SELECT COUNT(*) FROM stock_buckets) AS bucketRows`);
}

test('P3-0e 049 up/down/再 up：异常包/粗位置/循环盘点结构、约束与回退守卫', async () => {
  const c = await createTestDatabase('048_master_import_jobs');
  try {
    await seedDemo(c.db, 'test-only-password');
    const { productId, owner } = (await c.db.get("SELECT id AS productId,owner_code AS owner FROM master_products WHERE code='ACR-032'")) as {
      productId: string;
      owner: string;
    };
    const before = await fingerprint(c.db);

    await migrateUp(c.db);
    assert.equal(
      (await c.db.get("SELECT state FROM schema_migrations WHERE id='049_p3_0e_exception_cycle_count'"))?.state,
      'applied',
    );
    for (const table of [
      'exception_packages',
      'cycle_counts',
      'cycle_count_snapshots',
      'cycle_count_readings',
      'cycle_count_bucket_snapshots',
      'cycle_count_bucket_readings',
      'cycle_count_cells',
    ])
      assert.ok(await c.db.get(`SHOW TABLES LIKE '${table}'`), `${table} 应存在`);
    for (const table of ['stock_aggregate', 'stock_buckets'])
      assert.deepEqual(
        (await columns(c.db, table)).filter((name) => ['rough_area', 'packaging_trait', 'rough_location_updated_at'].includes(name)),
        ['rough_area', 'packaging_trait', 'rough_location_updated_at'],
      );
    assert.deepEqual(await triggers(c.db, 'cycle_count_snapshots'), [
      'cycle_count_snapshot_no_delete',
      'cycle_count_snapshot_no_update',
    ]);
    assert.deepEqual(await triggers(c.db, 'cycle_count_bucket_snapshots'), [
      'cycle_count_bucket_snapshot_no_delete',
      'cycle_count_bucket_snapshot_no_update',
    ]);

    // 异常包：负包数、未知原因、等级无批次、other 无备注、作废三列不一致均拒绝。
    const exceptionInsert = `INSERT INTO exception_packages(id,number,owner_code,warehouse_code,product_id,product_code,
      product_name_snapshot,batch_id,batch_no_snapshot,grade,packages,reason_code,business_date,remark,created_by,created_at,updated_at)
      VALUES(?,?,'${owner}','DEMO-WH',?,'ACR-032','腈纶原料 · 合成样本',?,?,?,?,?,?,?,'owner',UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`;
    const exceptionId = randomUUID();
    await c.db.run(exceptionInsert, [
      exceptionId,
      'YC-049-1',
      productId,
      null,
      null,
      null,
      2,
      'damaged',
      '2026-11-01',
      null,
    ]);
    await assert.rejects(
      c.db.run(exceptionInsert, [randomUUID(), 'YC-049-2', productId, null, null, null, 0, 'damaged', '2026-11-01', null]),
      /check constraint/i,
    );
    await assert.rejects(
      c.db.run(exceptionInsert, [randomUUID(), 'YC-049-3', productId, null, null, null, 1, 'lost', '2026-11-01', null]),
      /check constraint/i,
    );
    await assert.rejects(
      c.db.run(exceptionInsert, [randomUUID(), 'YC-049-4', productId, null, null, 'A', 1, 'damaged', '2026-11-01', null]),
      /check constraint/i,
    );
    await assert.rejects(
      c.db.run(exceptionInsert, [randomUUID(), 'YC-049-5', productId, null, null, null, 1, 'other', '2026-11-01', null]),
      /check constraint/i,
    );

    // 循环盘点：层值、快照不可变、桶键约束、cell 层一致性。
    const cycleId = randomUUID();
    await c.db.run(
      `INSERT INTO cycle_counts(id,number,warehouse_code,inventory_layer,cycle_type,scope_kind,business_date,status,
        snapshot_at,journal_watermark,snapshot_hash,line_count,created_by,created_at)
       VALUES(?,?,'DEMO-WH','aggregate','monthly','products','2026-11-01','counting',UTC_TIMESTAMP(3),0,'',0,'owner',UTC_TIMESTAMP(3))`,
      [cycleId, 'XPD-049-1'],
    );
    await assert.rejects(
      c.db.run(
        `INSERT INTO cycle_counts(id,number,warehouse_code,inventory_layer,cycle_type,scope_kind,business_date,status,
          snapshot_at,journal_watermark,snapshot_hash,line_count,created_by,created_at)
         VALUES(?,?,'DEMO-WH','batch','monthly','area','2026-11-01','counting',UTC_TIMESTAMP(3),0,'',0,'owner',UTC_TIMESTAMP(3))`,
        [randomUUID(), 'XPD-049-2'],
      ),
      /check constraint/i,
    );
    await c.db.run(
      `INSERT INTO cycle_count_snapshots(cycle_count_id,owner_code,product_id,product_code,product_name,packages,weight_tonnes)
       VALUES(?,?,?,'ACR-032','腈纶原料 · 合成样本',1,0.3000)`,
      [cycleId, owner, productId],
    );
    await assert.rejects(
      c.db.run('UPDATE cycle_count_snapshots SET packages=9 WHERE cycle_count_id=?', [cycleId]),
      /immutable/i,
    );
    await assert.rejects(
      c.db.run('DELETE FROM cycle_count_snapshots WHERE cycle_count_id=?', [cycleId]),
      /immutable/i,
    );
    await c.db.run(
      `INSERT INTO cycle_count_bucket_snapshots(cycle_count_id,owner_code,product_id,product_code,product_name,
        batch_id,grade,piece_weight_grams,pieces)
       VALUES(?,?,?,'ACR-032','腈纶原料 · 合成样本',NULL,NULL,305500,2)`,
      [cycleId, owner, productId],
    );
    await assert.rejects(
      c.db.run(
        `INSERT INTO cycle_count_bucket_snapshots(cycle_count_id,owner_code,product_id,product_code,product_name,
          batch_id,grade,piece_weight_grams,pieces)
         VALUES(?,?,?,'ACR-032','腈纶原料 · 合成样本',NULL,NULL,305550,1)`,
        [cycleId, owner, productId],
      ),
      /check constraint/i,
    );
    await assert.rejects(
      c.db.run(
        `INSERT INTO cycle_count_cells(cycle_count_id,inventory_layer,warehouse_code,owner_code,product_id,product_code,
          batch_id,grade,piece_weight_grams) VALUES(?,'aggregate','DEMO-WH',?,?,'ACR-032',NULL,NULL,305500)`,
        [cycleId, owner, productId],
      ),
      /check constraint/i,
    );

    // 回退守卫：先回退 050（聚合表改名，结构回退），再验证 049 的新表/粗位置守卫。
    await rewindP53Migrations(c.db);

    await migrateDown(c.db); // 054 P5-2 月单/趟级更正链（空表）
    await migrateDown(c.db); // 053 P5-1 趟次/计划变更（空证据，结构回退）
    await migrateDown(c.db); // 052 P5-0 发货行四态/盘盈货主（空证据，结构回退）
    await migrateDown(c.db); // 051 删除 stock 兼容视图（结构回退，保留物理表）
    await migrateDown(c.db); // 050 聚合表改名（结构回退，保留库存）
    await assert.rejects(migrateDown(c.db), /exception_packages|粗位置|禁止删除/);
    await c.db.run('DELETE FROM exception_packages WHERE id=?', [exceptionId]);
    await c.db.run("DROP TRIGGER cycle_count_snapshot_no_update");
    await c.db.run("DROP TRIGGER cycle_count_snapshot_no_delete");
    await c.db.run("DROP TRIGGER cycle_count_bucket_snapshot_no_update");
    await c.db.run("DROP TRIGGER cycle_count_bucket_snapshot_no_delete");
    await c.db.run('DELETE FROM cycle_count_bucket_snapshots WHERE cycle_count_id=?', [cycleId]);
    await c.db.run('DELETE FROM cycle_count_snapshots WHERE cycle_count_id=?', [cycleId]);
    await c.db.run('DELETE FROM cycle_counts WHERE id=?', [cycleId]);
    await c.db.run("UPDATE stock SET rough_area='A区' WHERE product_code='ACR-032' AND source_del_flag=0");
    await assert.rejects(migrateDown(c.db), /粗位置/);
    await c.db.run('UPDATE stock SET rough_area=NULL,packaging_trait=NULL,rough_location_updated_at=NULL');
    await migrateDown(c.db);
    assert.equal(await c.db.get("SHOW TABLES LIKE 'cycle_counts'"), undefined);
    assert.equal(await c.db.get("SHOW COLUMNS FROM stock LIKE 'rough_area'"), undefined);
    await migrateUp(c.db);
    assert.ok(await c.db.get("SHOW TABLES LIKE 'cycle_count_bucket_snapshots'"));
    assert.deepEqual(await fingerprint(c.db), before, '049 up/down 不得改变库存/流水');
    console.log('P3_0E_049 up=7tables+columns+triggers down=guards replay=pass fingerprint=unchanged');
  } finally {
    await c.dispose();
  }
});
