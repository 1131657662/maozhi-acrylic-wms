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

test('P3-2 StockBalance：cellBalances 按业务日期回归聚合 + 实桶', async () => {
  const c = await fixture();
  try {
    const product = await c.db.get("SELECT id FROM master_products WHERE code='ACR-032'");
    const productId = String(product?.id);
    const base = {
      warehouse: 'DEMO-WH',
      owner: 'DEMO-SUPPLIER',
      product: 'ACR-032',
      effective: '2026-01-10',
      createdAt: '2026-01-10 10:00:00.000',
    };
    await c.db.run(
      `INSERT INTO stock_journal(warehouse_code,owner_code,product_code,packages_delta,tonnes_delta,
        packages_before,packages_after,tonnes_before,tonnes_after,inventory_layer,created_at,effective_date,
        effective_date_source,source_del_flag)
       VALUES(?,?,?,6,'1.8000',0,6,'0.0000','1.8000','aggregate',?,?,'operation',0)`,
      [base.warehouse, base.owner, base.product, base.createdAt, base.effective],
    );
    await c.db.run(
      `INSERT INTO stock_journal(warehouse_code,owner_code,product_code,product_id,packages_delta,tonnes_delta,
        packages_before,packages_after,tonnes_before,tonnes_after,inventory_layer,pieces_delta,piece_weight_grams,
        pieces_before,pieces_after,created_at,effective_date,effective_date_source,source_del_flag)
       VALUES(?,?,?,?,0,'0.0000',0,0,'0.0000','0.0000','bucket',2,300000,0,2,?,?,'operation',0)`,
      [base.warehouse, base.owner, base.product, productId, base.createdAt, base.effective],
    );

    const beforeDay = await cellBalances(c.db, { productCodes: [base.product] }, { businessDate: '2026-01-09' });
    assert.deepEqual(beforeDay, []);
    const rows = await cellBalances(c.db, { productCodes: [base.product] }, { businessDate: base.effective });
    assert.equal(rows.length, 1);
    assert.deepEqual(rows[0]!.aggregate, { packages: 6, weightGrams: 1_800_000 });
    assert.deepEqual(rows[0]!.bucket, { pieces: 2, weightGrams: 600_000 });
    assert.deepEqual(rows[0]!.total, { packages: 8, weightGrams: 2_400_000 });
  } finally {
    await c.dispose();
  }
});

test('P3-2 StockBalance：桶层 available 按计划扣减、单桶只返回桶在库', async () => {
  const c = await fixture();
  try {
    await c.db.run("UPDATE outbound_orders SET status='voided' WHERE id LIKE 'DEMO-%'");
    const product = await c.db.get("SELECT id FROM master_products WHERE code='ACR-032'");
    const productId = String(product?.id);
    await c.db.run(
      `INSERT INTO stock_buckets(warehouse_code,owner_code,product_id,batch_id,grade,piece_weight_grams,pieces,is_shadow,created_at,updated_at)
       VALUES('DEMO-WH','DEMO-SUPPLIER',?,NULL,NULL,300000,2,0,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3)),
             ('DEMO-WH','DEMO-SUPPLIER',?,NULL,NULL,305000,1,0,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`,
      [productId, productId],
    );
    const plan = randomUUID();
    await c.db.run(
      `INSERT INTO outbound_orders(id,order_no,customer_name,owner_code,owner_name_snapshot,warehouse_code,vehicle_no,status,created_at,source_del_flag)
       VALUES(?,?,'待发客户','DEMO-SUPPLIER','合成货主','DEMO-WH','测试车辆','open',UTC_TIMESTAMP(3),0)`,
      [plan, plan],
    );
    await c.db.run(
      `INSERT INTO outbound_lines(id,order_id,owner_code,product_code,product_id,product_name,planned_packages,planned_weight_tonnes,measure_mode,source_del_flag)
       VALUES(?,?,'DEMO-SUPPLIER','ACR-032',?,'待发商品',2,'0.6100','piece_weight',0)`,
      [randomUUID(), plan, productId],
    );

    const cellAvailable = await available(c.db, cell, 'bucket');
    assert.deepEqual(cellAvailable, { pieces: 1, weightGrams: 295000 });
    const bucketAvailable = await available(c.db, cell, 'bucket', {
      batchId: null,
      grade: null,
      pieceWeightGrams: 300000,
    });
    assert.deepEqual(bucketAvailable, { pieces: 2, weightGrams: 600000 });
  } finally {
    await c.dispose();
  }
});

test('P3-2 StockBalance：两货主同仓同品待发按货主隔离', async () => {
  const c = await fixture();
  try {
    await c.db.run("UPDATE outbound_orders SET status='voided' WHERE id LIKE 'DEMO-%'");
    const secondOwner = 'S0002';
    await c.db.run(
      `INSERT INTO master_owners(code,name,active,created_at,updated_at,source_del_flag,is_default)
       VALUES(?,?,1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),0,0)`,
      [secondOwner, '第二货主'],
    );
    await insertStockCell(c.db, {
      warehouseCode: 'DEMO-WH',
      ownerCode: secondOwner,
      productCode: 'ACR-032',
      packages: 2,
      tonnes: '0.6000',
    });
    const productId = String((await c.db.get("SELECT id FROM master_products WHERE code='ACR-032'"))?.id);
    const plan = randomUUID();
    await c.db.run(
      `INSERT INTO outbound_orders(id,order_no,customer_name,owner_code,owner_name_snapshot,warehouse_code,vehicle_no,status,created_at,source_del_flag)
       VALUES(?,?,'待发客户',?,'第二货主','DEMO-WH','测试车辆','open',UTC_TIMESTAMP(3),0)`,
      [plan, plan, secondOwner],
    );
    // 历史 pre-044 形状：同商品跨货主单据行在 044 复合 FK 之前可能存在；测试库临时关闭 FK 构造该证据。
    await c.db.run('SET FOREIGN_KEY_CHECKS=0');
    try {
      await c.db.run(
        `INSERT INTO outbound_lines(id,order_id,owner_code,product_code,product_id,product_name,planned_packages,planned_weight_tonnes,measure_mode,source_del_flag)
         VALUES(?,?,?,'ACR-032',?,'待发商品',1,'0.3000','package_tonne',0)`,
        [randomUUID(), plan, secondOwner, productId],
      );
    } finally {
      await c.db.run('SET FOREIGN_KEY_CHECKS=1');
    }

    assert.deepEqual(await available(c.db, cell, 'aggregate'), { packages: 6, weightGrams: 1_800_000 });
    assert.deepEqual(
      await available(c.db, { warehouseCode: 'DEMO-WH', ownerCode: secondOwner, productCode: 'ACR-032' }, 'aggregate'),
      { packages: 1, weightGrams: 300_000 },
    );
    const rows = await cellBalances(c.db, { productCodes: ['ACR-032'] });
    assert.equal(rows.find((row) => row.ownerCode === 'DEMO-SUPPLIER')!.total.packages, 6);
    assert.equal(rows.find((row) => row.ownerCode === secondOwner)!.total.packages, 2);
  } finally {
    await c.dispose();
  }
});

test('P3-2 StockBalance：未应用 050/044 的旧库退化为 stock 基表且不 500', async () => {
  const withBuckets = await fixture('049_p3_0e_exception_cycle_count');
  try {
    await withBuckets.db.run("UPDATE outbound_orders SET status='voided' WHERE id LIKE 'DEMO-%'");
    const rows = await cellBalances(withBuckets.db, { productCodes: ['ACR-032'] });
    assert.equal(rows.length, 1);
    assert.deepEqual(rows[0]!.aggregate, { packages: 6, weightGrams: 1_800_000 });
    assert.deepEqual(rows[0]!.bucket, { pieces: 0, weightGrams: 0 });
    assert.deepEqual(await getBuckets(withBuckets.db, cell), []);
    assert.deepEqual(await available(withBuckets.db, cell, 'aggregate'), {
      packages: 6,
      weightGrams: 1_800_000,
    });
  } finally {
    await withBuckets.dispose();
  }

  const withoutBuckets = await fixture('043_outbound_work_list');
  try {
    await withoutBuckets.db.run("UPDATE outbound_orders SET status='voided' WHERE id LIKE 'DEMO-%'");
    const rows = await cellBalances(withoutBuckets.db, { productCodes: ['ACR-032'] });
    assert.equal(rows.length, 1);
    assert.deepEqual(rows[0]!.bucket, { pieces: 0, weightGrams: 0 });
    assert.deepEqual(await getBuckets(withoutBuckets.db, cell), []);
    assert.deepEqual(await available(withoutBuckets.db, cell, 'bucket'), { pieces: 0, weightGrams: 0 });
  } finally {
    await withoutBuckets.dispose();
  }
});
