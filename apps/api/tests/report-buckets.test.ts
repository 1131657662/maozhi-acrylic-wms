import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import {
  reportStockSummarySchema,
  reportDetailsSchema,
  reportAgingSchema,
  webStockQueryListSchema,
  workbenchSchema,
  stockAsOfSchema,
} from '@wms/contracts';
import { insertStockCell } from '../../../scripts/stock-fixture.ts';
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
  await insertStockCell(db, { warehouseCode: warehouse, ownerCode: owner, productCode: code, packages: 2, tonnes: '0.6000' });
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
    const monthly = reportStockSummarySchema.parse(
      (await web.get('/api/v1/web/reports/stock-summary').query(query).expect(200)).body.data,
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
  assert.ok(bucketRows.every((item) => item.inventoryLayerLabel === '按件重登记'));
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
    const list = webStockQueryListSchema.parse(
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
    const aggregate = webStockQueryListSchema.parse(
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
    // T4-F6：聚合层视图的待发/可发只计同层 package_tonne 行，不把件重计划量压到聚合库存上。
    assert.deepEqual(aggregate.items[0]!.pending, { packages: 2, weightGrams: 600_000 });
    assert.deepEqual(aggregate.items[0]!.available, { packages: 0, weightGrams: 0 });
    assert.deepEqual(aggregate.items[0]!.layers.bucket.pending, { pieces: 0, weightGrams: 0 });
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
      `SELECT (SELECT SUM(packages) FROM stock_aggregate) AS packages,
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
      `SELECT (SELECT SUM(packages) FROM stock_aggregate) AS packages,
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
    const list = webStockQueryListSchema.parse(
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
    const monthly = reportStockSummarySchema.parse(
      (
        await web
          .get('/api/v1/web/reports/stock-summary')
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
    const list = webStockQueryListSchema.parse(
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

async function readMonthly(
  web: Awaited<ReturnType<typeof loginWeb>>,
  productCode: string,
  fromDay = day(60),
) {
  return reportStockSummarySchema.parse(
    (
      await web
        .get('/api/v1/web/reports/stock-summary')
        .query({ scope: 'inventory', fromDay, toDay: day(0), productCode, page: '1', pageSize: '200', sortBy: 'warehouseCode', direction: 'asc' })
        .expect(200)
    ).body.data,
  );
}
async function readAging(web: Awaited<ReturnType<typeof loginWeb>>, productCode: string) {
  return reportAgingSchema.parse(
    (
      await web
        .get('/api/v1/web/reports/aging')
        .query({ scope: 'inventory', fromDay: day(90), toDay: day(0), cutoffDay: day(0), productCode, page: '1', pageSize: '20', sortBy: 'warehouseCode', direction: 'asc' })
        .expect(200)
    ).body.data,
  );
}
async function aggregateRow(
  db: Database,
  input: Awaited<ReturnType<typeof cell>>,
  row: { before: number; after: number; beforeTonnes: string; afterTonnes: string; createdAt: Date },
) {
  const operation = randomUUID();
  await db.run(
    `INSERT INTO inventory_operations(id,operation_type,target_id,reason,actor,created_at)
    VALUES(?,'inbound.confirm',?,'报表并桶验收','owner',?)`,
    [operation, input.productCode, stamp(row.createdAt)],
  );
  await db.run(
    `INSERT INTO stock_journal(operation_id,warehouse_code,owner_code,product_code,packages_delta,tonnes_delta,
      packages_before,packages_after,tonnes_before,tonnes_after,source_del_flag,effective_date,effective_date_source,created_at)
    VALUES(?,?,?,?,?,?,?,?,?,?,0,?,'business_date',?)`,
    [
      operation,
      input.warehouse,
      input.owner,
      input.productCode,
      row.after - row.before,
      (Number(row.afterTonnes) - Number(row.beforeTonnes)).toFixed(4),
      row.before,
      row.after,
      row.beforeTonnes,
      row.afterTonnes,
      day(Math.max(0, Math.round((Date.now() - row.createdAt.getTime()) / DAY))),
      stamp(row.createdAt),
    ],
  );
  return operation;
}
async function bucketRow(
  db: Database,
  input: Awaited<ReturnType<typeof cell>>,
  row: { pieces: number; before: number; after: number; weightGrams: number; createdAt: Date },
) {
  const operation = randomUUID();
  await db.run(
    `INSERT INTO inventory_operations(id,operation_type,target_id,reason,actor,created_at)
    VALUES(?,'inbound.confirm',?,'报表并桶验收','owner',?)`,
    [operation, input.productCode, stamp(row.createdAt)],
  );
  await db.run(
    `INSERT INTO stock_buckets(warehouse_code,owner_code,product_id,piece_weight_grams,pieces,is_shadow,created_at,updated_at)
    VALUES(?,?,?,?,?,0,?,?)`,
    [input.warehouse, input.owner, input.productId, row.weightGrams, row.pieces, stamp(row.createdAt), stamp(row.createdAt)],
  );
  await db.run(
    `INSERT INTO stock_journal(operation_id,warehouse_code,owner_code,product_code,product_id,inventory_layer,
      pieces_delta,piece_weight_grams,pieces_before,pieces_after,packages_delta,tonnes_delta,
      packages_before,packages_after,tonnes_before,tonnes_after,source_del_flag,effective_date,effective_date_source,created_at)
    VALUES(?,?,?,?,?,'bucket',?,?,?,?,0,'0.0000',0,0,'0.0000','0.0000',0,?,'business_date',?)`,
    [
      operation,
      input.warehouse,
      input.owner,
      input.productCode,
      input.productId,
      row.after - row.before,
      row.weightGrams,
      row.before,
      row.after,
      day(Math.max(0, Math.round((Date.now() - row.createdAt.getTime()) / DAY))),
      stamp(row.createdAt),
    ],
  );
  return operation;
}

test('P3-3b2b-2 T4-F1 锚点负例写回合并行：聚合末笔与 stock 不一致标不可验证', async () => {
  const f = await fixture();
  try {
    const input = await cell(f.db, 'F1A');
    await seedLayers(f.db, input);
    // 流水末笔 after=2，但 stock 被改成 3：锚点必须把合并月度行标不可验证。
    await f.db.run('UPDATE stock_aggregate SET packages=3 WHERE warehouse_code=? AND product_code=?', [
      input.warehouse,
      input.productCode,
    ]);
    const web = await loginWeb(f.app);
    const monthly = await readMonthly(web, input.productCode);
    const affected = monthly.items.filter((item) => item.checkState === '不可验证');
    assert.ok(affected.length > 0, '聚合锚点不一致必须影响合并行');
    assert.ok(
      affected.some((item) => item.reasons.some((reason) => reason.includes('末笔库存变动后的余额与当前库存不一致'))),
      JSON.stringify(affected.map((item) => item.reasons)),
    );
  } finally {
    await f.dispose();
  }
});

test('P3-3b2b-2 T4-F1 锚点负例写回合并行：桶末笔与 stock_buckets 不一致标不可验证', async () => {
  const f = await fixture();
  try {
    const input = await cell(f.db, 'F1B');
    await seedLayers(f.db, input);
    // 桶流水末笔 after=1，但桶当前件数被改成 3。
    await f.db.run(
      'UPDATE stock_buckets SET pieces=3 WHERE warehouse_code=? AND product_id=? AND piece_weight_grams=300000',
      [input.warehouse, input.productId],
    );
    const web = await loginWeb(f.app);
    const monthly = await readMonthly(web, input.productCode);
    const affected = monthly.items.filter((item) => item.checkState === '不可验证');
    assert.ok(affected.length > 0, '桶锚点不一致必须影响合并行');
    assert.ok(
    affected.some((item) => item.reasons.some((reason) => reason.includes('最近一笔流水的结存件数与当前库存不符，请核对后续出入库和盘点记录。'))),
      JSON.stringify(affected.map((item) => item.reasons)),
    );
  } finally {
    await f.dispose();
  }
});

test('P3-3b2b-2 T4-F2 历史导入库存页库龄恢复逐层归龄（sourceRow）', async () => {
  const f = await fixture();
  try {
    const input = await cell(f.db, 'F2');
    const old = new Date(Date.now() - 40 * DAY);
    const sourceRow = JSON.stringify({
      create_time: stamp(old).slice(0, 19),
      before_qty: 0,
      after_qty: 2,
      before_weight: '0.0000',
      after_weight: '0.6000',
      stock_qty: 2,
      stock_weight: '0.6000',
      remark: '历史导入验收',
    });
    await f.db.run('UPDATE stock_aggregate SET source_row_json=? WHERE warehouse_code=? AND product_code=?', [
      sourceRow,
      input.warehouse,
      input.productCode,
    ]);
    await f.db.run(
      `INSERT INTO stock_journal(source_id,source_business_type,warehouse_code,owner_code,product_code,
        packages_delta,tonnes_delta,source_row_json,source_del_flag,effective_date,effective_date_source,created_at)
      VALUES(?,'inbound',?,?,?,2,'0.6000',?,0,?,'business_date',?)`,
      ['HIST-' + randomUUID(), input.warehouse, input.owner, input.productCode, sourceRow, day(40), stamp(old)],
    );
    const web = await loginWeb(f.app);
    const list = webStockQueryListSchema.parse(
      (await web.get('/api/v1/web/lists/stock').query({ scope: 'inventory', productCode: input.productCode, pageSize: '20' }).expect(200)).body.data,
    );
    const row = list.items[0]!;
    assert.deepEqual(row.agingBuckets, [0, 600_000, 0, 0, 0]);
    assert.equal(row.unagingGrams, 0);
  } finally {
    await f.dispose();
  }
});

test('P3-3b2b-2 T4-F3 报表库龄逐链隔离：聚合断链不影响干净桶链归龄', async () => {
  const f = await fixture();
  try {
    const input = await cell(f.db, 'F3');
    const base = new Date(Date.now() - 40 * DAY),
      next = new Date(Date.now() - 39 * DAY);
    await aggregateRow(f.db, input, { before: 0, after: 2, beforeTonnes: '0.0000', afterTonnes: '0.6000', createdAt: base });
    await bucketRow(f.db, input, { pieces: 2, before: 0, after: 2, weightGrams: 305500, createdAt: base });
    // 聚合链断点：前值 5 ≠ 上一条 after=2；库存行按末笔 after=6 对齐，仅链内断。
    await aggregateRow(f.db, input, { before: 5, after: 6, beforeTonnes: '5.0000', afterTonnes: '6.0000', createdAt: next });
    await f.db.run("UPDATE stock_aggregate SET packages=6,weight_tonnes='6.0000' WHERE warehouse_code=? AND product_code=?", [
      input.warehouse,
      input.productCode,
    ]);
    const web = await loginWeb(f.app);
    const aging = await readAging(web, input.productCode);
    const row = aging.items[0]!;
    assert.equal(row.checkState, '不可验证', JSON.stringify(row.reasons));
    assert.equal(row.age31To90Grams, 611_000, '干净桶链必须仍进入 31–90 档');
    assert.equal(row.closingPackages, 8);
    assert.equal(row.closingGrams, 6_611_000);
    assert.equal(row.unagedGrams, 6_000_000, '断链聚合余额进入无法归龄');
  } finally {
    await f.dispose();
  }
});
