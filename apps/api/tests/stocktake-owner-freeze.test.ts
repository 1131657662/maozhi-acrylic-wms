import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { fixture, actor } from './fixture.ts';
import { createStocktake } from '../src/features/stocktake/create.ts';
import { saveReading } from '../src/features/stocktake/save-reading.ts';
import { stocktakePreview } from '../src/features/stocktake/preview.ts';
import { postStocktake } from '../src/features/stocktake/post.ts';
import { createTestDatabase } from '../../../scripts/mysql/test-database.ts';
import { seedDemo } from '../src/db/seed-test.ts';
import { insertStockCell } from '../../../scripts/stock-fixture.ts';
import type { Database } from '../src/db/mysql.ts';

// R1-F01（P0）：聚合盘点快照按商品主档货主冻结实际货主；创建/预览/回写全链只读快照 owner，
// 不允许再由 resolvedOwnerSql 回退默认货主；冲突/未知 422 零写入；历史 NULL 快照阻断；旧库 409 fail closed。

type Db = Database;
async function addOwner(db: Db, code: string, name: string) {
  await db.run(
    `INSERT INTO master_owners(code,name,active,created_at,updated_at,source_del_flag,is_default)
     VALUES(?,?,1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),0,0)`,
    [code, name],
  );
}
async function addProduct(db: Db, code: string, name: string, ownerCode: string) {
  await db.run(
    `INSERT INTO master_products(code,name,active,created_at,updated_at,source_kind,source_del_flag,origin_kind,inventory_eligible,owner_code)
     VALUES(?,?,1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),'erp-product',0,'legacy',1,?)`,
    [code, name, ownerCode],
  );
}
async function count(db: Db, table: string, where = '1=1', values: (string | number | null)[] = []) {
  return Number((await db.get(`SELECT COUNT(*) AS n FROM ${table} WHERE ${where}`, values))?.n ?? 0);
}
async function postBody(db: Db, id: string, reason: string) {
  const preview = await stocktakePreview(db, id);
  return {
    id,
    input: { expectedToken: preview.token, reason, acknowledgeSnapshotBasis: false },
    key: randomUUID(),
    actor,
  };
}
async function legacyCountingTake(db: Db, id: string, number: string, productCode: string, packages: number, tonnes: string, actualPackages: number, actualTonnes: string) {
  // 模拟 066 之前创建的历史 counting 盘点：快照 owner_code 保持 NULL（不猜、不回填）。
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
     VALUES(?,?, '腈纶原料 · 合成样本',?,?)`,
    [id, productCode, packages, tonnes],
  );
  await db.run(
    'INSERT INTO stocktake_readings(stocktake_id,product_code,packages,weight_tonnes,revision) VALUES(?,?,?,?,1)',
    [id, productCode, actualPackages, actualTonnes],
  );
}

test('F01-A 指定商品零库存（第二货主）：快照冻结商品主档货主，盘盈归第二货主，不写默认货主', async () => {
  const c = await fixture();
  try {
    await addOwner(c.db, 'S0002', '第二货主');
    await addProduct(c.db, 'F01-ZERO', 'F01 零库存商品', 'S0002');
    const take = await createStocktake(c.db, { warehouseCode: 'DEMO-WH', productCodes: ['F01-ZERO'] }, randomUUID(), actor);
    const snapshot = await c.db.all(
      'SELECT product_code,owner_code,packages,weight_tonnes FROM stocktake_snapshots WHERE stocktake_id=?',
      [take.id],
    );
    assert.deepEqual(
      snapshot.map((r) => [r.product_code, r.owner_code, Number(r.packages), String(r.weight_tonnes)]),
      [['F01-ZERO', 'S0002', 0, '0.0000']],
    );
    await saveReading(c.db, {
      id: take.id,
      productCode: 'F01-ZERO',
      input: { expectedRevision: 0, actual: { packages: 1, weightGrams: 300000 } },
      key: randomUUID(),
      actor,
    });
    const preview = await stocktakePreview(c.db, take.id);
    assert.deepEqual(preview.blockers, []);
    const after = await postStocktake(c.db, {
      id: take.id,
      input: { expectedToken: preview.token, reason: 'F01-A 零库存盘盈归第二货主', acknowledgeSnapshotBasis: false },
      key: randomUUID(),
      actor,
    });
    assert.equal(after.status, 'completed');
    assert.equal(String(after.operationId).length, 36);
    // 聚合库存与流水均归 S0002；默认货主 DEMO-SUPPLIER 无该商品任何库存/流水。
    assert.equal(await count(c.db, 'stock_aggregate', "warehouse_code='DEMO-WH' AND product_code='F01-ZERO' AND owner_code='S0002' AND packages=1 AND weight_tonnes=0.3000"), 1);
    assert.equal(await count(c.db, 'stock_aggregate', "warehouse_code='DEMO-WH' AND product_code='F01-ZERO' AND owner_code='DEMO-SUPPLIER'"), 0);
    const journals = await c.db.all(
      "SELECT owner_code,packages_delta,tonnes_delta FROM stock_journal WHERE operation_id=? AND product_code='F01-ZERO'",
      [after.operationId],
    );
    assert.deepEqual(
      journals.map((r) => [r.owner_code, Number(r.packages_delta), String(r.tonnes_delta)]),
      [['S0002', 1, '0.3000']],
    );
    assert.equal(await count(c.db, 'stock_journal', "product_code='F01-ZERO' AND owner_code='DEMO-SUPPLIER'"), 0);
    // 审计/证据三者一致：快照 owner、流水 owner、聚合库存 owner = 商品主档货主 S0002。
    const frozen = await c.db.get('SELECT owner_code FROM stocktake_snapshots WHERE stocktake_id=?', [take.id]);
    assert.equal(frozen?.owner_code, 'S0002');
    assert.equal(await count(c.db, 'operation_log', "action='stocktake.post' AND target_id=?", [take.id]), 1);
  } finally {
    await c.dispose();
  }
});

test('F01-B 仅实桶商品（聚合无行）：快照冻结商品主档货主，盘盈只写该货主聚合行/流水，桶层不动', async () => {
  const c = await fixture();
  try {
    await addOwner(c.db, 'S0002', '第二货主');
    await addProduct(c.db, 'F01-BUCKET', 'F01 仅实桶商品', 'S0002');
    const product = (await c.db.get("SELECT id FROM master_products WHERE code='F01-BUCKET'"))!;
    await c.db.run(
      `INSERT INTO stock_buckets(warehouse_code,owner_code,product_id,batch_id,grade,piece_weight_grams,pieces,created_at,updated_at)
       VALUES('DEMO-WH','S0002',?,NULL,NULL,300000,1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`,
      [String(product.id)],
    );
    const take = await createStocktake(c.db, { warehouseCode: 'DEMO-WH', productCodes: ['F01-BUCKET'] }, randomUUID(), actor);
    const snapshot = await c.db.get('SELECT owner_code,packages,weight_tonnes FROM stocktake_snapshots WHERE stocktake_id=?', [take.id]);
    assert.equal(snapshot?.owner_code, 'S0002');
    assert.equal(Number(snapshot?.packages), 0);
    await saveReading(c.db, {
      id: take.id,
      productCode: 'F01-BUCKET',
      input: { expectedRevision: 0, actual: { packages: 1, weightGrams: 300000 } },
      key: randomUUID(),
      actor,
    });
    const preview = await stocktakePreview(c.db, take.id);
    assert.deepEqual(preview.blockers, []);
    const after = await postStocktake(c.db, {
      id: take.id,
      input: { expectedToken: preview.token, reason: 'F01-B 仅实桶商品聚合盘盈', acknowledgeSnapshotBasis: false },
      key: randomUUID(),
      actor,
    });
    assert.equal(after.status, 'completed');
    assert.equal(await count(c.db, 'stock_aggregate', "product_code='F01-BUCKET' AND owner_code='S0002' AND packages=1 AND weight_tonnes=0.3000"), 1);
    assert.equal(await count(c.db, 'stock_aggregate', "product_code='F01-BUCKET' AND owner_code='DEMO-SUPPLIER'"), 0);
    assert.equal(await count(c.db, 'stock_journal', 'operation_id=? AND owner_code=?', [after.operationId, 'S0002']), 1);
    assert.equal(await count(c.db, 'stock_journal', 'operation_id=? AND owner_code=?', [after.operationId, 'DEMO-SUPPLIER']), 0);
    // 桶层行与桶层流水保持原样（未被聚合盘盈修改）。
    const bucket = await c.db.get("SELECT owner_code,pieces FROM stock_buckets WHERE product_id=? AND piece_weight_grams=300000", [String(product.id)]);
    assert.deepEqual([bucket?.owner_code, Number(bucket?.pieces)], ['S0002', 1]);
    assert.equal(await count(c.db, 'stock_journal', "inventory_layer='bucket' AND operation_id=?", [after.operationId]), 0);
  } finally {
    await c.dispose();
  }
});

test('F01-C 单货主已有库存：快照仍冻结该货主并按快照数量差异回写（回归）', async () => {
  const c = await fixture();
  try {
    const before = await c.db.get("SELECT owner_code,packages,weight_tonnes FROM stock_aggregate WHERE warehouse_code='DEMO-WH' AND product_code='ACR-032' AND source_del_flag=0");
    assert.equal(before?.owner_code, 'DEMO-SUPPLIER');
    const take = await createStocktake(c.db, { warehouseCode: 'DEMO-WH', productCodes: ['ACR-032'] }, randomUUID(), actor);
    const snap = await c.db.get('SELECT owner_code,packages,weight_tonnes FROM stocktake_snapshots WHERE stocktake_id=?', [take.id]);
    assert.equal(snap?.owner_code, 'DEMO-SUPPLIER');
    assert.equal(Number(snap?.packages), Number(before?.packages));
    const actualPackages = Number(before?.packages) - 1;
    await saveReading(c.db, {
      id: take.id,
      productCode: 'ACR-032',
      input: { expectedRevision: 0, actual: { packages: actualPackages, weightGrams: 1523100 } },
      key: randomUUID(),
      actor,
    });
    const after = await postStocktake(c.db, await postBody(c.db, take.id, 'F01-C 单货主盘亏回归'));
    assert.equal(after.status, 'completed');
    assert.equal(await count(c.db, 'operation_log', "action='stocktake.post' AND target_id=?", [take.id]), 1);
    const aggregate = await c.db.get("SELECT packages FROM stock_aggregate WHERE warehouse_code='DEMO-WH' AND product_code='ACR-032' AND owner_code='DEMO-SUPPLIER'");
    assert.equal(Number(aggregate?.packages), actualPackages);
  } finally {
    await c.dispose();
  }
});

test('F01-D 多货主有库存：沿用 STOCKTAKE_OWNER_AMBIGUOUS 422，零写入', async () => {
  const c = await fixture();
  try {
    await addOwner(c.db, 'S0002', '第二货主');
    await addProduct(c.db, 'F01-AMB', 'F01 多主商品', 'S0002');
    await insertStockCell(c.db, { warehouseCode: 'DEMO-WH', ownerCode: 'DEMO-SUPPLIER', productCode: 'F01-AMB', packages: 1, tonnes: '0.3000' });
    await insertStockCell(c.db, { warehouseCode: 'DEMO-WH', ownerCode: 'S0002', productCode: 'F01-AMB', packages: 2, tonnes: '0.6000' });
    await assert.rejects(
      createStocktake(c.db, { warehouseCode: 'DEMO-WH', productCodes: ['F01-AMB'] }, randomUUID(), actor),
      (error: Error & { code?: string; status?: number }) => {
        assert.equal(error.code, 'STOCKTAKE_OWNER_AMBIGUOUS');
        assert.equal(error.status, 422);
        assert.match(error.message, /多个货主/);
        return true;
      },
    );
    assert.equal(await count(c.db, 'stocktakes'), 0);
    assert.equal(await count(c.db, 'stocktake_snapshots'), 0);
    assert.equal(await count(c.db, 'stocktake_readings'), 0);
    assert.equal(await count(c.db, 'stock_aggregate', "product_code='F01-AMB'"), 2);
  } finally {
    await c.dispose();
  }
});

test('F01-E 商品主档货主与唯一非零库存货主不一致：STOCKTAKE_OWNER_CONFLICT 422，零写入', async () => {
  const c = await fixture();
  try {
    await addOwner(c.db, 'S0002', '第二货主');
    await addProduct(c.db, 'F01-CONFLICT', 'F01 归属冲突商品', 'S0002');
    await insertStockCell(c.db, { warehouseCode: 'DEMO-WH', ownerCode: 'DEMO-SUPPLIER', productCode: 'F01-CONFLICT', packages: 1, tonnes: '0.3000' });
    await assert.rejects(
      createStocktake(c.db, { warehouseCode: 'DEMO-WH', productCodes: ['F01-CONFLICT'] }, randomUUID(), actor),
      (error: Error & { code?: string; status?: number; data?: { products?: { productName?: string }[] } }) => {
        assert.equal(error.code, 'STOCKTAKE_OWNER_CONFLICT');
        assert.equal(error.status, 422);
        assert.match(error.message, /F01 归属冲突商品/);
        assert.match(error.message, /不能盘点入账/);
        // 不展示货主内部编码
        assert.doesNotMatch(error.message, /S0002|DEMO-SUPPLIER/);
        assert.equal(error.data?.products?.[0]?.productName, 'F01 归属冲突商品');
        return true;
      },
    );
    assert.equal(await count(c.db, 'stocktakes'), 0);
    assert.equal(await count(c.db, 'stocktake_snapshots'), 0);
    assert.equal(await count(c.db, 'stocktake_windows'), 0);
    assert.equal(await count(c.db, 'stock_aggregate', "product_code='F01-CONFLICT' AND owner_code='DEMO-SUPPLIER'"), 1);
    // 不修改任何库存/商品主档（不自动挪账、不改主档货主）
    assert.equal((await c.db.get("SELECT owner_code FROM master_products WHERE code='F01-CONFLICT'"))?.owner_code, 'S0002');
  } finally {
    await c.dispose();
  }
});

test('F01-F 历史快照 owner_code 为 NULL：预览/回写 422 STOCKTAKE_OWNER_UNKNOWN，零写入、不猜默认货主', async () => {
  const c = await fixture();
  try {
    const id = randomUUID();
    await legacyCountingTake(c.db, id, 'PD-F01-LEGACY', 'ACR-032', 6, '1.8150', 5, '1.5125');
    const before = {
      journal: await count(c.db, 'stock_journal'),
      operations: await count(c.db, 'inventory_operations'),
      aggregate: JSON.stringify(await c.db.all("SELECT owner_code,product_code,packages,weight_tonnes FROM stock_aggregate ORDER BY owner_code,product_code")),
      audit: await count(c.db, 'operation_log', "action IN ('stocktake.post','stocktake.snapshot-basis.acknowledge')"),
    };
    await assert.rejects(stocktakePreview(c.db, id), (error: Error & { code?: string; status?: number }) => {
      assert.equal(error.code, 'STOCKTAKE_OWNER_UNKNOWN');
      assert.equal(error.status, 422);
  assert.match(error.message, /这张盘点单是旧版记录，未保存商品货主归属/);
      assert.match(error.message, /作废后重新发起盘点/);
      assert.doesNotMatch(error.message, /S0002|DEMO-SUPPLIER|067|066/);
      return true;
    });
    await assert.rejects(
      postStocktake(c.db, {
        id,
        input: { expectedToken: '0'.repeat(64), reason: 'F01-F 历史快照阻断', acknowledgeSnapshotBasis: true },
        key: randomUUID(),
        actor,
      }),
      (error: Error & { code?: string }) => {
        assert.equal(error.code, 'STOCKTAKE_OWNER_UNKNOWN');
        return true;
      },
    );
    assert.equal(await count(c.db, 'stock_journal'), before.journal);
    assert.equal(await count(c.db, 'inventory_operations'), before.operations);
    assert.equal(
      JSON.stringify(await c.db.all("SELECT owner_code,product_code,packages,weight_tonnes FROM stock_aggregate ORDER BY owner_code,product_code")),
      before.aggregate,
    );
    assert.equal(await count(c.db, 'operation_log', "action IN ('stocktake.post','stocktake.snapshot-basis.acknowledge')"), before.audit);
    assert.equal((await c.db.get('SELECT status FROM stocktakes WHERE id=?', [id]))?.status, 'counting');
    // 快照行未被回填（仍 NULL）
    assert.equal(Number((await c.db.get('SELECT COUNT(*) AS n FROM stocktake_snapshots WHERE stocktake_id=? AND owner_code IS NULL', [id]))?.n), 1);
  } finally {
    await c.dispose();
  }
});

test('F01-G 快照后其他货主出现非零库存 → 预览/回写 422 STOCKTAKE_OWNER_CONFLICT，零写入', async () => {
  const c = await fixture();
  try {
    await addOwner(c.db, 'S0002', '第二货主');
    await addProduct(c.db, 'F01-LATE', 'F01 快照后冲突商品', 'S0002');
    const take = await createStocktake(c.db, { warehouseCode: 'DEMO-WH', productCodes: ['F01-LATE'] }, randomUUID(), actor);
    await saveReading(c.db, {
      id: take.id,
      productCode: 'F01-LATE',
      input: { expectedRevision: 0, actual: { packages: 1, weightGrams: 300000 } },
      key: randomUUID(),
      actor,
    });
    // 快照冻结后，其他货主（默认货主）被写入该商品的非零聚合库存 → 冲突。
    await insertStockCell(c.db, { warehouseCode: 'DEMO-WH', ownerCode: 'DEMO-SUPPLIER', productCode: 'F01-LATE', packages: 2, tonnes: '0.6000' });
    const before = {
      journal: await count(c.db, 'stock_journal'),
      operations: await count(c.db, 'inventory_operations'),
      audit: await count(c.db, 'operation_log', "action='stocktake.post'"),
    };
    await assert.rejects(stocktakePreview(c.db, take.id), (error: Error & { code?: string; status?: number }) => {
      assert.equal(error.code, 'STOCKTAKE_OWNER_CONFLICT');
      assert.equal(error.status, 422);
      assert.match(error.message, /不能盘点入账/);
      return true;
    });
    await assert.rejects(
      postStocktake(c.db, {
        id: take.id,
        input: { expectedToken: '0'.repeat(64), reason: 'F01-G 冲突阻断', acknowledgeSnapshotBasis: true },
        key: randomUUID(),
        actor,
      }),
      (error: Error & { code?: string }) => {
        assert.equal(error.code, 'STOCKTAKE_OWNER_CONFLICT');
        return true;
      },
    );
    assert.equal(await count(c.db, 'stock_journal'), before.journal);
    assert.equal(await count(c.db, 'inventory_operations'), before.operations);
    assert.equal(await count(c.db, 'operation_log', "action='stocktake.post'"), before.audit);
    assert.equal((await c.db.get('SELECT status FROM stocktakes WHERE id=?', [take.id]))?.status, 'counting');
    assert.equal(await count(c.db, 'stock_aggregate', "product_code='F01-LATE' AND owner_code='S0002'"), 0);
  } finally {
    await c.dispose();
  }
});

test('F01-G2 快照后商品主档货主变化：预览/回写 422 STOCKTAKE_OWNER_CONFLICT，不跟随新主档改归属', async () => {
  const c = await fixture();
  try {
    await addOwner(c.db, 'S0002', '第二货主');
    await addProduct(c.db, 'F01-MASTER', 'F01 主档变更商品', 'S0002');
    const take = await createStocktake(c.db, { warehouseCode: 'DEMO-WH', productCodes: ['F01-MASTER'] }, randomUUID(), actor);
    await saveReading(c.db, {
      id: take.id,
      productCode: 'F01-MASTER',
      input: { expectedRevision: 0, actual: { packages: 1, weightGrams: 300000 } },
      key: randomUUID(),
      actor,
    });
    await c.db.run("UPDATE master_products SET owner_code='DEMO-SUPPLIER' WHERE code='F01-MASTER'");
    await assert.rejects(stocktakePreview(c.db, take.id), (error: Error & { code?: string; status?: number }) => {
      assert.equal(error.code, 'STOCKTAKE_OWNER_CONFLICT');
      assert.equal(error.status, 422);
      assert.match(error.message, /商品主档货主不一致/);
      return true;
    });
    await assert.rejects(
      postStocktake(c.db, {
        id: take.id,
        input: { expectedToken: '0'.repeat(64), reason: 'F01-G2 主档变更阻断', acknowledgeSnapshotBasis: true },
        key: randomUUID(),
        actor,
      }),
      (error: Error & { code?: string }) => {
        assert.equal(error.code, 'STOCKTAKE_OWNER_CONFLICT');
        return true;
      },
    );
    assert.equal(await count(c.db, 'stock_journal'), 0);
    assert.equal(await count(c.db, 'stock_aggregate', "product_code='F01-MASTER'"), 0);
    assert.equal((await c.db.get('SELECT owner_code FROM stocktake_snapshots WHERE stocktake_id=?', [take.id]))?.owner_code, 'S0002');
    assert.equal((await c.db.get('SELECT status FROM stocktakes WHERE id=?', [take.id]))?.status, 'counting');
  } finally {
    await c.dispose();
  }
});

test('F01-H 幂等/重复：同 key 重放返回原结果仅一次入账；不同 key 再次回写被拒且无新增流水', async () => {
  const c = await fixture();
  try {
    await addOwner(c.db, 'S0002', '第二货主');
    await addProduct(c.db, 'F01-IDEM', 'F01 幂等商品', 'S0002');
    const take = await createStocktake(c.db, { warehouseCode: 'DEMO-WH', productCodes: ['F01-IDEM'] }, randomUUID(), actor);
    await saveReading(c.db, {
      id: take.id,
      productCode: 'F01-IDEM',
      input: { expectedRevision: 0, actual: { packages: 1, weightGrams: 300000 } },
      key: randomUUID(),
      actor,
    });
    const preview = await stocktakePreview(c.db, take.id);
    const key = randomUUID();
    const command = {
      id: take.id,
      input: { expectedToken: preview.token, reason: 'F01-H 幂等回写', acknowledgeSnapshotBasis: false },
      key,
      actor,
    };
    const first = await postStocktake(c.db, command);
    assert.equal(first.status, 'completed');
    const replay = await postStocktake(c.db, command);
    assert.equal(replay.id, first.id);
    assert.equal(replay.operationId, first.operationId);
    assert.equal(await count(c.db, 'inventory_operations', "operation_type='stocktake.post' AND target_id=?", [take.id]), 1);
    assert.equal(await count(c.db, 'stock_journal', "operation_id=? AND product_code='F01-IDEM'", [first.operationId]), 1);
    assert.equal(await count(c.db, 'stock_aggregate', "product_code='F01-IDEM' AND owner_code='S0002'"), 1);
    await assert.rejects(
      postStocktake(c.db, { ...command, key: randomUUID() }),
      (error: Error & { code?: string; status?: number }) => {
        assert.equal(error.code, 'STOCKTAKE_CLOSED');
        assert.equal(error.status, 409);
        return true;
      },
    );
    assert.equal(await count(c.db, 'inventory_operations', "operation_type='stocktake.post' AND target_id=?", [take.id]), 1);
    assert.equal(await count(c.db, 'stock_journal', "operation_id=? AND product_code='F01-IDEM'", [first.operationId]), 1);
    assert.equal(await count(c.db, 'stock_aggregate', "product_code='F01-IDEM'"), 1);
  } finally {
    await c.dispose();
  }
});

test('F01-I 未应用 066 的旧库（064_billing）：聚合盘点创建/预览/回写 409 SCHEMA_NOT_MIGRATED，不走默认货主', async () => {
  const { db, dispose } = await createTestDatabase('064_billing');
  try {
    await seedDemo(db, 'test-only-password');
    assert.equal(await db.get("SHOW COLUMNS FROM stocktake_snapshots LIKE 'owner_code'"), undefined);
    await assert.rejects(
      createStocktake(db, { warehouseCode: 'DEMO-WH', productCodes: ['ACR-032'] }, randomUUID(), actor),
      (error: Error & { code?: string; status?: number }) => {
        assert.equal(error.code, 'SCHEMA_NOT_MIGRATED');
        assert.equal(error.status, 409);
        assert.match(error.message, /升级/);
        assert.doesNotMatch(error.message, /066|SQL|owner_code/);
        return true;
      },
    );
    assert.equal(await count(db, 'stocktakes'), 0);
    const id = randomUUID();
    await legacyCountingTake(db, id, 'PD-F01-OLDDB', 'ACR-032', 6, '1.8150', 5, '1.5125');
    await assert.rejects(stocktakePreview(db, id), (error: Error & { code?: string; status?: number }) => {
      assert.equal(error.code, 'SCHEMA_NOT_MIGRATED');
      assert.equal(error.status, 409);
      return true;
    });
    await assert.rejects(
      postStocktake(db, {
        id,
        input: { expectedToken: '0'.repeat(64), reason: 'F01-I 旧库阻断', acknowledgeSnapshotBasis: true },
        key: randomUUID(),
        actor,
      }),
      (error: Error & { code?: string }) => {
        assert.equal(error.code, 'SCHEMA_NOT_MIGRATED');
        return true;
      },
    );
    assert.equal(await count(db, 'inventory_operations', "operation_type='stocktake.post'"), 0);
    assert.equal(await count(db, 'stock_journal'), 0);
    assert.equal((await db.get('SELECT status FROM stocktakes WHERE id=?', [id]))?.status, 'counting');
  } finally {
    await dispose();
  }
});
