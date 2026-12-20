import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { fixture, actor } from './fixture.ts';
import { migrateDown, migrateUp } from '../src/db/migrate.ts';
import { createStocktake } from '../src/features/stocktake/create.ts';
import { stocktakePreview } from '../src/features/stocktake/preview.ts';
import type { Database } from '../src/db/mysql.ts';

// R1-F01 迁移 066_stocktake_owner：up/down/再 up、历史 NULL 快照不回填、不可变触发器保留、
// FK 拒绝无效货主、down 守卫在存在非空 owner 证据时拒绝回退。

async function legacyTakeWithNullSnapshot(db: Database, id: string, number: string) {
  await db.run(
    `INSERT INTO stocktakes(id,number,warehouse_code,scope_kind,inventory_layer,status,snapshot_at,journal_watermark,snapshot_hash,line_count,created_by,mode)
     VALUES(?,?, 'DEMO-WH','products','aggregate','counting',UTC_TIMESTAMP(3),0,'legacy-hash',1,'owner','open')`,
    [id, number],
  );
  await db.run('INSERT INTO stocktake_windows(stocktake_id,warehouse_code,started_at) VALUES(?,?,UTC_TIMESTAMP(3))', [
    id,
    'DEMO-WH',
  ]);
  await db.run(
    `INSERT INTO stocktake_snapshots(stocktake_id,product_code,product_name,packages,weight_tonnes)
     VALUES(?, 'ACR-032', '腈纶原料 · 合成样本', 2, 0.6050)`,
    [id],
  );
  await db.run(
    'INSERT INTO stocktake_readings(stocktake_id,product_code,packages,weight_tonnes,revision) VALUES(?,?,?,?,1)',
    [id, 'ACR-032', 2, 0.6050],
  );
}

async function ownerColumn(db: Database) {
  return db.get(
    `SELECT IS_NULLABLE AS nullable,COLUMN_TYPE AS type FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='stocktake_snapshots' AND COLUMN_NAME='owner_code'`,
  );
}

test('F01 迁移 066 up：旧库历史快照保持 NULL 不回填，加可空列/索引/FK，触发器仍不可变且 FK 拒无效货主', async () => {
  const c = await fixture('064_billing');
  try {
    assert.equal(await ownerColumn(c.db), undefined);
    const legacyId = randomUUID();
    await legacyTakeWithNullSnapshot(c.db, legacyId, 'PD-F01-MIG-UP');
    const before = await c.db.all('SELECT stocktake_id,product_code,product_name,packages,weight_tonnes FROM stocktake_snapshots ORDER BY stocktake_id,product_code');
    // 067/068 注册后仍只升到 066，确保本用例验证的是 066 自身的 up/down 守卫（其他 R1 迁移由各自专项测试覆盖）。
    await migrateUp(c.db, '066_stocktake_owner');
    const col = await ownerColumn(c.db);
    assert.ok(col);
    assert.equal(col?.nullable, 'YES');
    assert.equal((await c.db.get("SELECT state FROM schema_migrations WHERE id='066_stocktake_owner'"))?.state, 'applied');
    // 历史快照保持 NULL，无回填/猜测默认货主；旧字段与数据不变。
    const legacy = await c.db.get('SELECT owner_code,packages,weight_tonnes FROM stocktake_snapshots WHERE stocktake_id=?', [legacyId]);
    assert.equal(legacy?.owner_code, null);
    assert.deepEqual(
      await c.db.all('SELECT stocktake_id,product_code,product_name,packages,weight_tonnes FROM stocktake_snapshots ORDER BY stocktake_id,product_code'),
      before,
    );
    // 索引与 FK 存在。
    const idx = await c.db.get("SHOW INDEX FROM stocktake_snapshots WHERE Key_name='stocktake_snapshot_owner_idx'");
    assert.ok(idx);
    const fk = await c.db.get(
      `SELECT CONSTRAINT_NAME AS name FROM information_schema.TABLE_CONSTRAINTS
       WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='stocktake_snapshots' AND CONSTRAINT_NAME='stocktake_snapshot_owner_fk' AND CONSTRAINT_TYPE='FOREIGN KEY'`,
    );
    assert.ok(fk);
    // 不可变触发器仍在：UPDATE/DELETE 均被拒。
    const triggers = await c.db.all(
      `SELECT TRIGGER_NAME AS name FROM information_schema.TRIGGERS
       WHERE EVENT_OBJECT_SCHEMA=DATABASE() AND EVENT_OBJECT_TABLE='stocktake_snapshots' ORDER BY TRIGGER_NAME`,
    );
    assert.deepEqual(
      triggers.map((row) => String(row.name)),
      ['stocktake_snapshot_no_delete', 'stocktake_snapshot_no_update'],
    );
    await assert.rejects(c.db.run('UPDATE stocktake_snapshots SET packages=1 WHERE stocktake_id=?', [legacyId]), /immutable/i);
    await assert.rejects(c.db.run('DELETE FROM stocktake_snapshots WHERE stocktake_id=?', [legacyId]), /immutable/i);
    // 第二个盘点头（不建窗口，仅作外键/写入校验载体），避免与历史快照 (stocktake_id,product_code) 主键冲突。
    const otherId = randomUUID();
    await c.db.run(
      `INSERT INTO stocktakes(id,number,warehouse_code,scope_kind,inventory_layer,status,snapshot_at,journal_watermark,snapshot_hash,line_count,created_by,mode)
       VALUES(?,?, 'DEMO-WH','products','aggregate','counting',UTC_TIMESTAMP(3),0,'probe-hash',0,'owner','open')`,
      [otherId, 'PD-F01-MIG-PROBE'],
    );
    // FK 拒绝不存在的货主；自由 INSERT（非 UPDATE）可验证外键约束。
    await assert.rejects(
      c.db.run(
        `INSERT INTO stocktake_snapshots(stocktake_id,product_code,product_name,owner_code,packages,weight_tonnes)
         VALUES(?,'ACR-032','外键校验','NO-OWNER',0,0)`,
        [otherId],
      ),
      /foreign key constraint fails/i,
    );
    // 合法货主可写入（新快照由应用层强制 owner；迁移层保留可空以区分历史未知）。
    await c.db.run(
      `INSERT INTO stocktake_snapshots(stocktake_id,product_code,product_name,owner_code,packages,weight_tonnes)
       VALUES(?,'ACR-032','新证据','DEMO-SUPPLIER',0,0)`,
      [otherId],
    );
    // 已存在非空 owner 证据 → down 守卫拒绝，列仍保留。
    await assert.rejects(migrateDown(c.db), /拒绝回退：盘点快照已有货主归属证据/);
    assert.ok(await ownerColumn(c.db));
    assert.equal((await c.db.get('SELECT owner_code FROM stocktake_snapshots WHERE stocktake_id=? AND product_name=?', [otherId, '新证据']))?.owner_code, 'DEMO-SUPPLIER');
    assert.equal((await c.db.get("SELECT state FROM schema_migrations WHERE id='066_stocktake_owner'"))?.state, 'applied');
  } finally {
    await c.dispose();
  }
});

test('F01 迁移 066 down/再 up：仅历史 NULL 快照时允许结构回退；再 up 保持 NULL 不自动回填', async () => {
  const c = await fixture('064_billing');
  try {
    const legacyId = randomUUID();
    await legacyTakeWithNullSnapshot(c.db, legacyId, 'PD-F01-MIG-DOWN');
    await migrateUp(c.db, '066_stocktake_owner');
    assert.ok(await ownerColumn(c.db));
    // 仅 NULL 历史快照：down 成功，列/索引/FK 移除、快照数量与触发器保留。
    await migrateDown(c.db);
    assert.equal(await ownerColumn(c.db), undefined);
    assert.equal(await c.db.get("SELECT id FROM schema_migrations WHERE id='066_stocktake_owner'"), undefined);
    const kept = await c.db.get('SELECT packages,weight_tonnes FROM stocktake_snapshots WHERE stocktake_id=?', [legacyId]);
    assert.deepEqual([Number(kept?.packages), String(kept?.weight_tonnes)], [2, '0.6050']);
    const triggers = await c.db.all(
      `SELECT TRIGGER_NAME AS name FROM information_schema.TRIGGERS
       WHERE EVENT_OBJECT_SCHEMA=DATABASE() AND EVENT_OBJECT_TABLE='stocktake_snapshots' ORDER BY TRIGGER_NAME`,
    );
    assert.deepEqual(triggers.map((row) => String(row.name)), ['stocktake_snapshot_no_delete', 'stocktake_snapshot_no_update']);
    // 再 up：列恢复，历史行仍为 NULL（绝不自动回填默认货主）。
    await migrateUp(c.db, '066_stocktake_owner');
    assert.ok(await ownerColumn(c.db));
    assert.equal((await c.db.get('SELECT owner_code FROM stocktake_snapshots WHERE stocktake_id=?', [legacyId]))?.owner_code, null);
    // 历史 NULL 快照在新代码下仍被阻断入账（不猜货主）。
    await assert.rejects(stocktakePreview(c.db, legacyId), (error: Error & { code?: string }) => {
      assert.equal(error.code, 'STOCKTAKE_OWNER_UNKNOWN');
      return true;
    });
  } finally {
    await c.dispose();
  }
});

test('F01 迁移 066 down 守卫：新冻结货主快照（新盘点）存在时拒绝回退并保留证据', async () => {
  const c = await fixture('066_stocktake_owner');
  try {
    assert.ok(await ownerColumn(c.db));
    await c.db.run(
      `INSERT INTO master_owners(code,name,active,created_at,updated_at,source_del_flag,is_default)
       VALUES('S0002','第二货主',1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),0,0)`,
    );
    await c.db.run(
      `INSERT INTO master_products(code,name,active,created_at,updated_at,source_kind,source_del_flag,origin_kind,inventory_eligible,owner_code)
       VALUES('F01-MIG-NEW','F01 迁移守卫商品',1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),'erp-product',0,'legacy',1,'S0002')`,
    );
    const take = await createStocktake(c.db, { warehouseCode: 'DEMO-WH', productCodes: ['F01-MIG-NEW'] }, randomUUID(), actor);
    assert.equal((await c.db.get('SELECT owner_code FROM stocktake_snapshots WHERE stocktake_id=?', [take.id]))?.owner_code, 'S0002');
    await assert.rejects(migrateDown(c.db), /拒绝回退：盘点快照已有货主归属证据，禁止删除/);
    assert.ok(await ownerColumn(c.db));
    assert.equal((await c.db.get('SELECT owner_code FROM stocktake_snapshots WHERE stocktake_id=?', [take.id]))?.owner_code, 'S0002');
    assert.equal((await c.db.get("SELECT state FROM schema_migrations WHERE id='066_stocktake_owner'"))?.state, 'applied');
  } finally {
    await c.dispose();
  }
});
