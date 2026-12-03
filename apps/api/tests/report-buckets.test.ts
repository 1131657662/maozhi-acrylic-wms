import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import {
  reportMonthlySchema,
  reportDetailsSchema,
  reportAgingSchema,
  webStockListSchema,
  workbenchSchema,
  stockAsOfSchema,
} from '@wms/contracts';
import { actor, fixture } from './fixture.ts';
import { createBatch } from '../src/features/batches/service.ts';
import { createInbound } from '../src/features/inbound/create.ts';
import { confirmInbound } from '../src/features/inbound/confirm.ts';
import type { Database } from '../src/db/mysql.ts';

const DAY = 86_400_000;
const stamp = (date: Date) => date.toISOString().replace('T', ' ').slice(0, 23);
const day = (offset: number) => new Date(Date.now() - offset * DAY + 8 * 3_600_000).toISOString().slice(0, 10);

async function loginWeb(app: Parameters<typeof request.agent>[0]) {
  const web = request.agent(app);
  await web
    .post('/api/v1/auth/login')
    .send({ username: 'owner', password: 'test-only-password', channel: 'web' })
    .expect(200);
  return web;
}
async function cell(db: Database, tag: string) {
  const owner = String((await db.get('SELECT code FROM master_owners WHERE is_default=1'))!.code);
  const productId = randomUUID();
  const warehouse = `B2-WH-${tag}`;
  const code = productId;
  await db.run(
    `INSERT INTO master_warehouses(code,name,created_at,updated_at) VALUES(?,?,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`,
    [warehouse, `报表并入桶仓 ${tag}`],
  );
  await db.run(
    `INSERT INTO master_products(id,code,owner_code,name,active,source_kind,origin_kind,inventory_eligible,created_at,updated_at)
    VALUES(?,?,?,?,1,'local','local',1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`,
    [productId, code, owner, `报表并入桶商品 ${tag}`],
  );
  await db.run(
    `INSERT INTO stock(warehouse_code,owner_code,product_code,packages,weight_tonnes,source_del_flag)
    VALUES(?,?,?,?,?,0)`,
    [warehouse, owner, code, 2, '0.6000'],
  );
  return { owner, productId, productCode: code, warehouse };
}
/** 直接写流水（含桶层）以构造读模型夹具：聚合 2 包/0.6 吨 + 桶 2 件×305.5kg（40 天前）。 */
async function seedLayers(db: Database, input: Awaited<ReturnType<typeof cell>>) {
  const old = new Date(Date.now() - 40 * DAY);
  const operation = randomUUID();
  await db.run(
    `INSERT INTO inventory_operations(id,operation_type,target_id,reason,actor,created_at)
    VALUES(?,'inbound.confirm',?,'报表并桶验收','owner',?)`,
    [operation, input.productCode, stamp(old)],
  );
  const effective = day(40);
  await db.run(
    `INSERT INTO stock_journal(operation_id,warehouse_code,owner_code,product_code,packages_delta,tonnes_delta,
      packages_before,packages_after,tonnes_before,tonnes_after,source_del_flag,effective_date,effective_date_source,created_at)
    VALUES(?,?,?,?,2,'0.6000',0,2,'0.0000','0.6000',0,?,'business_date',?)`,
    [operation, input.warehouse, input.owner, input.productCode, effective, stamp(old)],
  );
  const bucket = randomUUID();
  await db.run(
    `INSERT INTO inventory_operations(id,operation_type,target_id,reason,actor,created_at)
    VALUES(?,'inbound.confirm',?,'报表并桶验收','owner',?)`,
    [bucket, input.productCode, stamp(old)],
  );
  await db.run(
    `INSERT INTO stock_buckets(warehouse_code,owner_code,product_id,piece_weight_grams,pieces,is_shadow,created_at,updated_at)
    VALUES(?,?,?,305500,2,0,?,?)`,
    [input.warehouse, input.owner, input.productId, stamp(old), stamp(old)],
  );
  await db.run(
    `INSERT INTO stock_journal(operation_id,warehouse_code,owner_code,product_code,product_id,inventory_layer,
      pieces_delta,piece_weight_grams,pieces_before,pieces_after,packages_delta,tonnes_delta,
      packages_before,packages_after,tonnes_before,tonnes_after,source_del_flag,effective_date,effective_date_source,created_at)
    VALUES(?,?,?,?,?,'bucket',2,305500,0,2,0,'0.0000',0,0,'0.0000','0.0000',0,?,'business_date',?)`,
    [bucket, input.warehouse, input.owner, input.productCode, input.productId, effective, stamp(old)],
  );
  // 今天再入 1 件 300kg 桶：工作台今日/趋势与库龄 0–30 档都要计入。
  const todayOp = randomUUID();
  const now = new Date();
  await db.run(
    `INSERT INTO inventory_operations(id,operation_type,target_id,reason,actor,created_at)
    VALUES(?,'inbound.confirm',?,'报表并桶验收','owner',UTC_TIMESTAMP(3))`,
    [todayOp, input.productCode],
  );
  await db.run(
    `INSERT INTO stock_buckets(warehouse_code,owner_code,product_id,piece_weight_grams,pieces,is_shadow,created_at,updated_at)
    VALUES(?,?,?,300000,1,0,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`,
    [input.warehouse, input.owner, input.productId],
  );
  await db.run(
    `INSERT INTO stock_journal(operation_id,warehouse_code,owner_code,product_code,product_id,inventory_layer,
      pieces_delta,piece_weight_grams,pieces_before,pieces_after,packages_delta,tonnes_delta,
      packages_before,packages_after,tonnes_before,tonnes_after,source_del_flag,effective_date,effective_date_source,created_at)
    VALUES(?,?,?,?,?,'bucket',1,300000,0,1,0,'0.0000',0,0,'0.0000','0.0000',0,?,'business_date',?)`,
    [todayOp, input.warehouse, input.owner, input.productCode, input.productId, day(0), stamp(now)],
  );
  return { old };
}

test('P3-3b2b-2 报表并入实桶：月度/明细/库龄 A+B 只算一次，影子桶不计', async () => {
  const f = await fixture();
  try {
    const input = await cell(f.db, 'A');
    await seedLayers(f.db, input);
    const web = await loginWeb(f.app);
    const query = {
      scope: 'inventory',
      fromDay: day(30),
      toDay: day(0),
      productCode: input.productCode,
      page: '1',
      pageSize: '200',
      sortBy: 'warehouseCode',
      direction: 'asc',
    };
    const monthly = reportMonthlySchema.parse(
      (await web.get('/api/v1/web/reports/monthly').query(query).expect(200)).body.data,
    );
    const row = monthly.items.find((item) => item.period === day(0).slice(0, 7))!;
    assert.equal(row.openingPackages, 4, '期初 = 聚合 2 + 桶 2（1 件 = 1 包）');
    assert.equal(row.openingGrams, 1_211_000);
    assert.equal(row.inboundPackages, 1, '本期只入 1 件 300kg 桶');
    assert.equal(row.inboundGrams, 300_000);
    assert.equal(row.closingPackages, 5);
    assert.equal(row.closingGrams, 1_511_000);
    assert.equal(row.differencePackages, 0);
    assert.equal(row.differenceGrams, 0);
    assert.equal(row.checkState, '可验证', JSON.stringify(row.reasons));

    // 明细按入账时间筛选：把范围放宽到 60 天以覆盖 40 天前的聚合与桶流水。
    const details = reportDetailsSchema.parse(
      (
        await web
          .get('/api/v1/web/reports/details')
          .query({ ...query, fromDay: day(60), sortBy: 'postedAt' })
          .expect(200)
      ).body.data,
    );
    const bucketRows = details.items.filter((item) => item.inventoryLayer === 'bucket');
    assert.equal(bucketRows.length, 2);
    assert.ok(bucketRows.every((item) => item.inventoryLayerLabel === '件重桶层'));
    assert.deepEqual(
      bucketRows.map((item) => [item.pieceWeightGrams, item.packages, item.weightGrams]),
      [
        [305500, 2, 611_000],
        [300000, 1, 300_000],
      ],
    );
    assert.ok(details.items.some((item) => item.inventoryLayer === 'aggregate' && item.packages === 2));

    const aging = reportAgingSchema.parse(
      (
        await web
          .get('/api/v1/web/reports/aging')
          .query({ ...query, cutoffDay: day(0), fromDay: day(30), toDay: day(0) })
          .expect(200)
      ).body.data,
    );
    const agingRow = aging.items[0]!;
    assert.equal(agingRow.closingPackages, 5);
    assert.equal(agingRow.closingGrams, 1_511_000);
    assert.deepEqual(
      [
        agingRow.age0To30Grams,
        agingRow.age31To90Grams,
        agingRow.age91To180Grams,
        agingRow.age181To365Grams,
        agingRow.ageOver365Grams,
      ],
      [300_000, 1_211_000, 0, 0, 0],
    );
    assert.equal(agingRow.unagedGrams, 0);
    assert.equal(agingRow.checkState, '可验证', JSON.stringify(agingRow.reasons));
  } finally {
    await f.dispose();
  }
});

test('P3-3b2b-2 库存列表全部层合并行与按层待发/可发；聚合层视图保持单层', async () => {
  const f = await fixture();
  try {
    const input = await cell(f.db, 'B');
    await seedLayers(f.db, input);
    const web = await loginWeb(f.app);
    const orderId = randomUUID();
    await f.db.run(
      `INSERT INTO outbound_orders(id,order_no,customer_name,owner_code,owner_name_snapshot,warehouse_code,vehicle_no,status,created_at,source_del_flag)
      VALUES(?,?,'并桶验收客户',?,'合成货主',?,'','open',UTC_TIMESTAMP(3),0)`,
      [orderId, orderId, input.owner, input.warehouse],
    );
    for (const [mode, packages, tonnes] of [
      ['package_tonne', 2, '0.6000'],
      ['piece_weight', 1, '0.3000'],
    ] as const)
      await f.db.run(
        `INSERT INTO outbound_lines(id,order_id,owner_code,product_code,product_id,product_name,planned_packages,
          planned_weight_tonnes,measure_mode,source_del_flag) VALUES(?,?,?,?,?,?,?,?,?,0)`,
        [randomUUID(), orderId, input.owner, input.productCode, input.productId, '并桶验收商品', packages, tonnes, mode],
      );
    const list = webStockListSchema.parse(
      (
        await web
          .get('/api/v1/web/lists/stock')
          .query({ scope: 'inventory', productCode: input.productCode, pageSize: '20' })
          .expect(200)
      ).body.data,
    );
    assert.equal(list.total, 1);
    const row = list.items[0]!;
    assert.equal(row.packages, 5);
    assert.equal(row.weightGrams, 1_511_000);
    assert.deepEqual(row.bucket, { pieces: 3, weightGrams: 911_000 });
    assert.deepEqual(row.total, { packages: 5, weightGrams: 1_511_000 });
    assert.deepEqual(row.layers.aggregate.onHand, { packages: 2, weightGrams: 600_000 });
    assert.deepEqual(row.layers.bucket.onHand, { pieces: 3, weightGrams: 911_000 });
    assert.deepEqual(row.pending, { packages: 3, weightGrams: 900_000 });
    assert.deepEqual(row.layers.aggregate.pending, { packages: 2, weightGrams: 600_000 });
    assert.deepEqual(row.layers.bucket.pending, { pieces: 1, weightGrams: 300_000 });
    assert.deepEqual(row.available, { packages: 2, weightGrams: 611_000 });
    assert.equal(
      row.agingBuckets.reduce((sum, grams) => sum + grams, row.unagingGrams),
      row.onHand.weightGrams,
    );
    assert.deepEqual(list.subtotal, { packages: 2, weightGrams: 600_000 });
    assert.deepEqual(list.bucketSubtotal, { packages: 3, weightGrams: 911_000 });

    // layer=aggregate 与改造前聚合层单层一致：不把桶件数混进包数/重量。
    const aggregate = webStockListSchema.parse(
      (
        await web
          .get('/api/v1/web/lists/stock')
          .query({ scope: 'inventory', productCode: input.productCode, layer: 'aggregate', pageSize: '20' })
          .expect(200)
      ).body.data,
    );
    assert.equal(aggregate.items[0]!.packages, 2);
    assert.equal(aggregate.items[0]!.weightGrams, 600_000);
    assert.deepEqual(aggregate.items[0]!.bucket, { pieces: 0, weightGrams: 0 });
  } finally {
    await f.dispose();
  }
});

test('P3-3b2b-2 工作台今日/趋势并入实桶；只读调用不改库存/流水', async () => {
  const f = await fixture();
  try {
    const input = await cell(f.db, 'C');
    await seedLayers(f.db, input);
    const web = await loginWeb(f.app);
    const before = await f.db.get(
      `SELECT (SELECT SUM(packages) FROM stock) AS packages,
        (SELECT SUM(pieces) FROM stock_buckets WHERE is_shadow=0) AS pieces,
        (SELECT MAX(id) FROM stock_journal) AS journal`,
    );
    const dashboard = workbenchSchema.parse((await web.get('/api/v1/web/dashboard').expect(200)).body.data);
    assert.equal(dashboard.verification, 'verified');
    const todayGrams = dashboard.today.data!.inbound.grams.value!;
    assert.ok(todayGrams >= 300_000, `今日入库应含实桶，实际 ${todayGrams}`);
    const point = dashboard.trend14d.data!.find((item) => item.day === day(0))!;
    assert.ok((point.inbound.grams.value ?? 0) >= 300_000);
    const after = await f.db.get(
      `SELECT (SELECT SUM(packages) FROM stock) AS packages,
        (SELECT SUM(pieces) FROM stock_buckets WHERE is_shadow=0) AS pieces,
        (SELECT MAX(id) FROM stock_journal) AS journal`,
    );
    assert.deepEqual(after, before);
    // 截止库存同样 = 聚合 + 实桶（影子不计）。
    const asOf = stockAsOfSchema.parse(
      (await web.get('/api/v1/stock/as-of').query({ date: day(0) }).expect(200)).body.data,
    );
    const asOfRow = asOf.rows.find((item) => item.productCode === input.productCode)!;
    assert.equal(asOfRow.packages, 5);
    assert.equal(asOfRow.weightGrams, 1_511_000);
  } finally {
    await f.dispose();
  }
});

test('P3-3b2b-2 旧库（045/044 未应用）读路径只按聚合层工作', async () => {
  const f = await fixture('043_outbound_work_list');
  try {
    const web = await loginWeb(f.app);
    const list = webStockListSchema.parse(
      (
        await web
          .get('/api/v1/web/lists/stock')
          .query({ scope: 'inventory', pageSize: '20' })
          .expect(200)
      ).body.data,
    );
    assert.equal(list.items.length > 0, true);
    assert.ok(list.items.every((item) => item.bucket.pieces === 0 && item.layers.bucket.onHand.pieces === 0));
    const dashboard = workbenchSchema.parse((await web.get('/api/v1/web/dashboard').expect(200)).body.data);
    assert.notEqual(dashboard.verification, 'unverifiable');
    const monthly = reportMonthlySchema.parse(
      (
        await web
          .get('/api/v1/web/reports/monthly')
          .query({ scope: 'inventory', fromDay: '2026-01-01', toDay: '2026-01-31', pageSize: '20' })
          .expect(200)
      ).body.data,
    );
    assert.ok(Array.isArray(monthly.items));
  } finally {
    await f.dispose();
  }
});

test('P3-3b2b-2 件重桶入库写路径仍只写桶层（读模型 A+B 不重复计数）', async () => {
  const f = await fixture();
  try {
    const product = (await f.db.get("SELECT id,owner_code FROM master_products WHERE code='ACR-032'"))!;
    const batch = await createBatch(
      f.db,
      { ownerCode: String(product.owner_code), productId: String(product.id), batchNo: `B2-${randomUUID().slice(0, 8)}` },
      actor,
    );
    const receipt = await createInbound(
      f.db,
      {
        receiptNo: `IN-B2-${randomUUID().slice(0, 8)}`,
        supplierCode: 'DEMO-SUPPLIER',
        warehouseCode: 'DEMO-WH',
        lines: [
          {
            productCode: 'ACR-032',
            packages: 1,
            weightGrams: 305500,
            measureMode: 'piece_weight',
            batchId: batch.id,
            grade: '合格品',
            pieceWeightsGrams: [305500],
          },
        ],
      },
      randomUUID(),
      actor,
    );
    await confirmInbound(f.db, receipt.id, randomUUID(), actor);
    const web = await loginWeb(f.app);
    const list = webStockListSchema.parse(
      (
        await web
          .get('/api/v1/web/lists/stock')
          .query({ scope: 'inventory', productCode: 'ACR-032', pageSize: '20' })
          .expect(200)
      ).body.data,
    );
    const row = list.items[0]!;
    assert.equal(row.layers.aggregate.onHand.packages, 6, '聚合层保持 6 包');
    assert.equal(row.bucket.pieces, 1);
    assert.equal(row.packages, 7, '合计 = 聚合 + 实桶，只算一次');
    assert.equal(row.weightGrams, 1_800_000 + 305_500);
  } finally {
    await f.dispose();
  }
});
