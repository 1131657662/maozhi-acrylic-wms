import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { stockProductDetailSchema, stockWarehouseDetailSchema, tonnes } from '@wms/contracts';
import { Database } from '../src/db/mysql.ts';
import { insertStockCell } from '../../../scripts/stock-fixture.ts';
import { numberingFixture } from './numbering-fixture.ts';
import { readStock } from './stock-pending-fixture.ts';
import { agingCell, agingMovement } from './stock-aging-fixture.ts';

test('库存库龄五档边界按本页仓品隔离，所有行严格对平在库并排除软删流水', async () => {
  const c = await numberingFixture();
  try {
    const cell = await agingCell(c.db);
    let before = 0;
    for (const days of [181, 180, 91, 90, 61, 60, 31, 30, 0]) {
      await agingMovement(c.db, cell, { before, delta: 100_100, days });
      before += 100_100;
    }
    await agingMovement(c.db, cell, { before, delta: 100_000, deleted: 1 });
    await c.db.run(`INSERT INTO master_warehouses(code,name,created_at,updated_at)
      VALUES('AGE-W2','库龄第二仓',UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`);
    const second = await agingCell(c.db, cell.productCode, 'AGE-W2');
    await agingMovement(c.db, second, { before: 0, delta: 200_200, days: 61 });
    const page = await readStock(c.web, { product: cell.productCode });
    assert.equal(page.items.length, 2);
    assert.deepEqual(
      page.items.find((row) => row.warehouseCode === cell.warehouseCode)!.agingBuckets,
      [200_200, 200_200, 200_200, 200_200, 100_100],
    );
    assert.deepEqual(
      page.items.find((row) => row.warehouseCode === second.warehouseCode)!.agingBuckets,
      [0, 0, 200_200, 0, 0],
    );
    for (const row of page.items) {
      assert.equal(row.unagingGrams, 0);
      assert.equal(
        row.agingBuckets.reduce((sum, grams) => sum + grams, row.unagingGrams),
        row.onHand.weightGrams,
      );
    }
  } finally {
    await c.dispose();
  }
});

test('库龄与在库同一快照，并发调整只能在下一次列表同时出现', async (t) => {
  const c = await numberingFixture();
  try {
    const cell = await agingCell(c.db);
    await agingMovement(c.db, cell, { before: 0, delta: 1_000_000, days: 31 });
    const original = Database.prototype.all;
    let changed = false;
    t.mock.method(Database.prototype, 'all', async function (this: Database, ...args: Parameters<Database['all']>) {
      const rows = await original.apply(this, args);
      // P3-3b2b-2：全部层合并视图的计数改为派生表；仍取计数后、取行前的并发窗口。
      if (!changed && args[0].startsWith('SELECT COUNT(*) AS total FROM (')) {
        changed = true;
        await c.db.transaction((tx) =>
          agingMovement(tx, cell, { before: 1_000_000, delta: 100_000, type: 'stock.adjust' }),
        );
      }
      return rows;
    });
    const first = await readStock(c.web, { product: cell.productCode });
    assert.equal(changed, true);
    assert.deepEqual(first.items[0]!.agingBuckets, [0, 1_000_000, 0, 0, 0]);
    assert.equal(first.items[0]!.onHand.weightGrams, 1_000_000);
    assert.equal(first.items[0]!.unagingGrams, 0);
    const next = await readStock(c.web, { product: cell.productCode });
    assert.deepEqual(next.items[0]!.agingBuckets, [0, 0, 0, 0, 0]);
    assert.equal(next.items[0]!.unagingGrams, 1_100_000);
    assert.equal(next.items[0]!.onHand.weightGrams, 1_100_000);
    assert.notEqual(first.watermark, next.watermark);
    assert.equal(first.watermark, first.viewToken);
  } finally {
    t.mock.restoreAll();
    await c.dispose();
  }
});

/** 指定货主的库龄流水（与 agingMovement 同口径，但显式写入 owner_code）。 */
async function ownerAgingMovement(
  db: Database,
  cell: { warehouseCode: string; productCode: string },
  ownerCode: string,
  input: { before: number; delta: number; days: number },
) {
  const id = randomUUID();
  const after = input.before + input.delta;
  const clock = await db.get('SELECT UTC_TIMESTAMP(3) AS now');
  const when = new Date(String(clock!.now).replace(' ', 'T') + 'Z');
  when.setUTCDate(when.getUTCDate() - input.days);
  const stamp = when.toISOString().replace('T', ' ').slice(0, 23);
  const effective = new Date(when.getTime() + 8 * 3_600_000).toISOString().slice(0, 10);
  await db.run(
    `INSERT INTO inventory_operations(id,operation_type,target_id,reason,actor,created_at)
     VALUES(?,?,?,'多货主库龄验收','owner',?)`,
    [id, 'inbound.confirm', cell.productCode, stamp],
  );
  await db.run(
    `INSERT INTO stock_journal(operation_id,warehouse_code,owner_code,product_code,packages_delta,tonnes_delta,
      packages_before,packages_after,tonnes_before,tonnes_after,source_del_flag,effective_date,effective_date_source,created_at)
     VALUES(?,?,?,?,0,?,0,0,?,?,0,?,'operation',?)`,
    [
      id,
      cell.warehouseCode,
      ownerCode,
      cell.productCode,
      tonnes(input.delta),
      tonnes(input.before),
      tonnes(after),
      effective,
      stamp,
    ],
  );
  await db.run(
    'UPDATE stock_aggregate SET weight_tonnes=? WHERE warehouse_code=? AND owner_code=? AND product_code=?',
    [tonnes(after), cell.warehouseCode, ownerCode, cell.productCode],
  );
}

test('P20 N01 多货主同仓同商品库龄按 owner 隔离：列表/概览/商品详情/仓库详情口径一致', async () => {
  const c = await numberingFixture();
  try {
    const cell = await agingCell(c.db);
    await c.db.run(
      `INSERT INTO master_owners(code,name,active,created_at,updated_at,source_del_flag,is_default)
       VALUES('S0002','第二货主',1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),0,0)`,
    );
    await insertStockCell(c.db, {
      warehouseCode: cell.warehouseCode,
      ownerCode: 'S0002',
      productCode: cell.productCode,
      packages: 0,
      tonnes: '0.0000',
    });
    // 默认货主 1 吨（10 天，0-30 档）；第二货主 2 吨（40 天，31-60 档）。同仓同商品。
    await ownerAgingMovement(c.db, cell, 'DEMO-SUPPLIER', { before: 0, delta: 1_000_000, days: 10 });
    await ownerAgingMovement(c.db, cell, 'S0002', { before: 0, delta: 2_000_000, days: 40 });
    const page = await readStock(c.web, { product: cell.productCode });
    assert.equal(page.items.length, 2, '同仓同商品多货主各自一行');
    const first = page.items.find((row) => row.ownerCode === 'DEMO-SUPPLIER')!;
    const second = page.items.find((row) => row.ownerCode === 'S0002')!;
    assert.deepEqual(first.agingBuckets, [1_000_000, 0, 0, 0, 0]);
    assert.deepEqual(second.agingBuckets, [0, 2_000_000, 0, 0, 0], '货主 B 库龄不被货主 A 覆盖/混算');
    assert.equal(first.unagingGrams, 0);
    assert.equal(second.unagingGrams, 0);
    // 商品详情：跨货主合计 3 吨，分仓行库龄按货主合并后相加。
    const product = stockProductDetailSchema.parse(
      (await c.web.get(`/api/v1/web/stock/products/${cell.productCode}`).expect(200)).body.data,
    );
    assert.deepEqual(product.totals.aging, { buckets: [1_000_000, 2_000_000, 0, 0, 0], unagingGrams: 0 });
    assert.deepEqual(product.warehouses[0]!.aging, { buckets: [1_000_000, 2_000_000, 0, 0, 0], unagingGrams: 0 });
    // 仓库详情：每个货主行库龄独立。
    const warehouse = stockWarehouseDetailSchema.parse(
      (await c.web.get(`/api/v1/web/stock/warehouses/${cell.warehouseCode}?product=${cell.productCode}`).expect(200))
        .body.data,
    );
    const whFirst = warehouse.items.find((row) => row.ownerCode === 'DEMO-SUPPLIER')!;
    const whSecond = warehouse.items.find((row) => row.ownerCode === 'S0002')!;
    assert.deepEqual(whFirst.agingBuckets, [1_000_000, 0, 0, 0, 0]);
    assert.deepEqual(whSecond.agingBuckets, [0, 2_000_000, 0, 0, 0]);
    // 概览：货主卡库龄按 owner 独立（第二货主仅本商品 2 吨）。
    const overview = (
      await c.web.get('/api/v1/web/stock/overview').query({ view: 'owner' }).expect(200)
    ).body.data as {
      owners: { ownerCode: string; aging: { buckets: number[]; unagingGrams: number } }[];
    };
    const secondOwner = overview.owners.find((row) => row.ownerCode === 'S0002')!;
    assert.deepEqual(secondOwner.aging, { buckets: [0, 2_000_000, 0, 0, 0], unagingGrams: 0 });
    const firstOwner = overview.owners.find((row) => row.ownerCode === 'DEMO-SUPPLIER')!;
    assert.ok(firstOwner.aging.buckets[0]! >= 1_000_000, '默认货主含本商品 1 吨');
    console.log('P20_N01 multiOwnerAging list=2 product=3t warehouse=2 overviewOwner=2t isolated=true');
  } finally {
    await c.dispose();
  }
});
