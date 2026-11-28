import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { fixture } from './fixture.ts';
import { migrateUp, migrateDown } from '../src/db/migrate.ts';
import { assertStocktakeDiscoveryReady } from '../src/db/stocktake-discovery-migration.ts';
import { businessFingerprint } from './lifecycle-fixture.ts';
import { discoveryProduct, discoveryInput } from './stocktake-discovery-fixture.ts';

test('B6e-2 025 空表up/down保留原数据与024，未迁移拒绝启动', async () => {
  const c = await fixture('024_stocktake_blind');
  try {
    await assert.rejects(assertStocktakeDiscoveryReady(c.db), /025/);
    const before = await businessFingerprint(c.db);
    await migrateUp(c.db, '025_stocktake_discoveries');
    await assertStocktakeDiscoveryReady(c.db);
    assert.equal((await c.db.all("SHOW TRIGGERS LIKE 'stocktake_discovery_lines'")).length, 3);
    await migrateDown(c.db);
    assert.deepEqual(await businessFingerprint(c.db), before);
    await assert.rejects(assertStocktakeDiscoveryReady(c.db), /025/);
    await migrateUp(c.db);
  } finally {
    await c.dispose();
  }
});
test('B6e-2 025 非空在DDL前拒绝down，作废发现行仍不可删改', async () => {
  const c = await fixture('025_stocktake_discoveries');
  try {
    // 025 结构早于 032（无 stock.owner_code / master_owners），G1 守卫与盘点写链只在最新结构上运行；
    // 这里按「历史结构直接造数」的既有做法验证 025 的触发器与 down 守卫。
    await discoveryProduct(c.db);
    const takeId = randomUUID();
    const lineId = randomUUID();
    await c.db.run(
      `INSERT INTO stocktakes(id,number,warehouse_code,scope_kind,status,snapshot_at,journal_watermark,snapshot_hash,line_count,created_by,mode)
      VALUES(?,?,'DEMO-WH','warehouse','counting',UTC_TIMESTAMP(3),0,'',0,'owner','open')`,
      [takeId, `PD-${takeId.slice(0, 13)}`],
    );
    await c.db.run(
      `INSERT INTO stocktake_discovery_lines(id,stocktake_id,warehouse_code,product_code,packages,weight_grams,reason,actor,created_at,updated_at)
      VALUES(?,?,'DEMO-WH',?,?,?,?,'owner',UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`,
      [lineId, takeId, discoveryInput.productCode, discoveryInput.packages, discoveryInput.weightGrams, discoveryInput.reason],
    );
    await c.db.run("UPDATE stocktakes SET status='voided' WHERE id=?", [takeId]);
    const before = await businessFingerprint(c.db);
    await assert.rejects(migrateDown(c.db), /stocktake_discovery_lines.*含有数据/);
    assert.deepEqual(await businessFingerprint(c.db), before);
    await assert.rejects(c.db.run('DELETE FROM stocktake_discovery_lines WHERE id=?', [lineId]), /immutable/);
    await assert.rejects(
      c.db.run('UPDATE stocktake_discovery_lines SET reason=?,version=version+1 WHERE id=?', ['改写', lineId]),
      /immutable/,
    );
    assert.equal((await c.db.all("SHOW TRIGGERS LIKE 'stocktake_discovery_lines'")).length, 3);
  } finally {
    await c.dispose();
  }
});
