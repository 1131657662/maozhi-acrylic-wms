import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { fixture } from './fixture.ts';
import { insertStockCell } from '../../../scripts/stock-fixture.ts';
import {
  available,
  cellBalances,
  getAggregate,
  getBuckets,
  totalPackages,
  totalTonnes,
  totalWeightGrams,
} from '../src/features/stock/balance.ts';

const cell = { warehouseCode: 'DEMO-WH', ownerCode: 'DEMO-SUPPLIER', productCode: 'ACR-032' };

test('P3-2 StockBalance：聚合/实桶/合计、可用量按货主隔离，只读不改库存', async () => {
  const c = await fixture();
  try {
    await c.db.run("UPDATE outbound_orders SET status='voided' WHERE id LIKE 'DEMO-%'");
    const secondOwner = 'S0002';
    await c.db.run(
      `INSERT INTO master_owners(code,name,active,created_at,updated_at,source_del_flag,is_default)
       VALUES(?,?,1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),0,0)`,
      [secondOwner, '第二货主'],
    );
    const secondProductId = randomUUID();
    await c.db.run(
      `INSERT INTO master_products(code,id,owner_code,name,model,active,created_at,updated_at,source_kind,source_del_flag,inventory_eligible)
       VALUES('ACR-032-B',?,?,'第二货主商品','P3-2',1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),'erp-product',0,1)`,
      [secondProductId, secondOwner],
    );
    await insertStockCell(c.db, {
      warehouseCode: 'DEMO-WH',
      ownerCode: secondOwner,
      productCode: 'ACR-032-B',
      packages: 2,
      tonnes: '0.6000',
    });
    const product = await c.db.get("SELECT id FROM master_products WHERE code='ACR-032'");
    await c.db.run(
      `INSERT INTO stock_buckets(warehouse_code,owner_code,product_id,batch_id,grade,piece_weight_grams,pieces,is_shadow,created_at,updated_at)
       VALUES('DEMO-WH','DEMO-SUPPLIER',?,NULL,NULL,300000,2,0,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`,
      [String(product?.id)],
    );
    const plan = randomUUID();
    await c.db.run(
      `INSERT INTO outbound_orders(id,order_no,customer_name,owner_code,owner_name_snapshot,warehouse_code,vehicle_no,status,created_at,source_del_flag)
       VALUES(?,?,'待发客户',?,'第二货主','DEMO-WH','测试车辆','open',UTC_TIMESTAMP(3),0)`,
      [plan, plan, secondOwner],
    );
    await c.db.run(
      `INSERT INTO outbound_lines(id,order_id,owner_code,product_code,product_id,product_name,planned_packages,planned_weight_tonnes,measure_mode,source_del_flag)
       VALUES(?,?,?,'ACR-032-B',?,'待发商品',1,'0.3000','package_tonne',0)`,
      [randomUUID(), plan, secondOwner, secondProductId],
    );
    const before = await c.db.get(
      `SELECT (SELECT COUNT(*) FROM stock_aggregate) AS aggregateRows,
        (SELECT COUNT(*) FROM stock_buckets) AS bucketRows,
        (SELECT COUNT(*) FROM stock_journal) AS journalRows`,
    );

    const first = await getAggregate(c.db, cell);
    assert.deepEqual({ packages: first.packages, weightGrams: first.weightGrams }, { packages: 6, weightGrams: 1_800_000 });
    const buckets = await getBuckets(c.db, cell);
    assert.deepEqual(buckets, [{ batchId: null, grade: null, pieceWeightGrams: 300_000, pieces: 2, weightGrams: 600_000 }]);

    const cells = await cellBalances(c.db, { productCodes: ['ACR-032', 'ACR-032-B'] });
    const firstCell = cells.find((row) => row.productCode === 'ACR-032')!;
    const secondCell = cells.find((row) => row.productCode === 'ACR-032-B')!;
    assert.deepEqual(firstCell.bucket, { pieces: 2, weightGrams: 600_000 });
    assert.equal(totalPackages(firstCell), 8);
    assert.equal(totalWeightGrams(firstCell), 2_400_000);
    assert.equal(totalTonnes(firstCell), '2.4000');

    // 待发只落到有计划的第二货主；第一货主不受同仓同品他货主计划影响。
    const firstAvailable = await available(c.db, cell, 'aggregate');
    const secondAvailable = await available(
      c.db,
      { warehouseCode: 'DEMO-WH', ownerCode: secondOwner, productCode: 'ACR-032-B' },
      'aggregate',
    );
    assert.deepEqual(firstAvailable, { packages: 6, weightGrams: 1_800_000 });
    assert.deepEqual(secondAvailable, { packages: 1, weightGrams: 300_000 });
    assert.equal(secondCell.total.packages, 2);

    // 只读：调用前后库存/流水/桶行数不变。
    const after = await c.db.get(
      `SELECT (SELECT COUNT(*) FROM stock_aggregate) AS aggregateRows,
        (SELECT COUNT(*) FROM stock_buckets) AS bucketRows,
        (SELECT COUNT(*) FROM stock_journal) AS journalRows`,
    );
    assert.deepEqual(after, before);
  } finally {
    await c.dispose();
  }
});

test('P3-2 StockBalance：051 后不再依赖 stock 兼容视图', async () => {
  const c = await fixture();
  try {
    const view = await c.db.get(
      "SELECT TABLE_NAME AS name FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='stock'",
    );
    assert.equal(view, undefined);
    assert.equal((await cellBalances(c.db, { productCodes: ['ACR-032'] })).length > 0, true);
  } finally {
    await c.dispose();
  }
});
