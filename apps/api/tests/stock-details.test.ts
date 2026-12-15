import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import {
  stockProductDetailSchema,
  stockWarehouseDetailSchema,
  shanghaiToday,
} from '@wms/contracts';
import { actor, fixture } from './fixture.ts';
import { newPlan, newReceipt, numberingFixture } from './numbering-fixture.ts';
import { createInbound } from '../src/features/inbound/create.ts';
import { confirmInbound } from '../src/features/inbound/confirm.ts';
import { createOutboundPlan } from '../src/features/outbound/plans.ts';
import { readStockProductDetail } from '../src/features/stock/product-detail.ts';
import { readStockWarehouseDetail } from '../src/features/stock/warehouse-detail.ts';
import type { Database } from '../src/db/mysql.ts';

async function confirmedInbound(
  db: Database,
  line: { productCode: string; packages: number; weightGrams: number },
) {
  const receipt = await createInbound(
    db,
    { ...newReceipt(), businessDate: shanghaiToday(), lines: [line] },
    randomUUID(),
    actor,
  );
  await confirmInbound(db, receipt.id, randomUUID(), actor);
  return receipt;
}

async function confirmedBucketInbound(db: Database, weights: number[]) {
  const receipt = await createInbound(
    db,
    {
      ...newReceipt(),
      businessDate: shanghaiToday(),
      lines: [
        {
          productCode: 'ACR-032',
          packages: weights.length,
          weightGrams: weights.reduce((sum, weight) => sum + weight, 0),
          measureMode: 'piece_weight' as const,
          pieceWeightsGrams: weights,
        },
      ],
    },
    randomUUID(),
    actor,
  );
  await confirmInbound(db, receipt.id, randomUUID(), actor);
  return receipt;
}

async function pendingOutbound(db: Database, packages: number, weightGrams: number) {
  return createOutboundPlan(
    db,
    {
      ...newPlan(),
      businessDate: shanghaiToday(),
      lines: [{ productCode: 'ACR-032', plannedPackages: packages, plannedWeightGrams: weightGrams }],
    },
    randomUUID(),
    actor,
  );
}

async function fingerprint(db: Database) {
  return {
    aggregate: await db.all('SELECT * FROM stock_aggregate ORDER BY warehouse_code,owner_code,product_code'),
    buckets: await db.all(
      'SELECT * FROM stock_buckets ORDER BY warehouse_code,owner_code,product_id,batch_key,grade_key,piece_weight_grams',
    ),
    journal: await db.all('SELECT * FROM stock_journal ORDER BY id'),
    audit: await db.all('SELECT id,action,target_id FROM operation_log ORDER BY id'),
  };
}

async function seedDetailStock(db: Database) {
  await confirmedInbound(db, { productCode: 'ACR-032', packages: 5, weightGrams: 1_500_000 });
  await confirmedBucketInbound(db, [302500, 302500]);
  await pendingOutbound(db, 2, 605_000);
}

test('P6-5 仓库详情：全仓 KPI/商品×货主行/当前页合计/库龄/最近变动，404 正确且零写入', async () => {
  const context = await numberingFixture();
  try {
    await seedDetailStock(context.db);
    const before = await fingerprint(context.db);
    const detail = stockWarehouseDetailSchema.parse(
      (await context.web.get('/api/v1/web/stock/warehouses/DEMO-WH').expect(200)).body.data,
    );
    assert.deepEqual(detail.warehouse, { code: 'DEMO-WH', name: '合成仓库', active: true });
    // 在库 = 聚合层 6+5 包/3.3t + 实桶 2 件/0.605t；待发 = 种子 3 单各 2 包 + 新单 2 包。
    assert.deepEqual(detail.totals.onHand, { packages: 13, weightGrams: 3_905_000 });
    assert.deepEqual(detail.totals.pending, { packages: 8, weightGrams: 2_405_000 });
    assert.deepEqual(detail.totals.available, { packages: 5, weightGrams: 1_500_000 });
    assert.equal(detail.totals.productCount, 1);
    assert.equal(detail.totals.ownerCount, 1);
    const aged =
      detail.totals.aging.buckets.reduce((sum, value) => sum + value, 0) + detail.totals.aging.unagingGrams;
    assert.equal(aged, detail.totals.onHand.weightGrams, '五档 + 无法归龄 = 在库吨数');
    assert.equal(detail.items.length, 1);
    const item = detail.items[0]!;
    assert.equal(item.productCode, 'ACR-032');
    assert.equal(item.ownerName, '合成货主');
    // P17：行数计数来自服务端单独计数；成功后 total 与筛选行数一致，不是本页行数伪装。
    assert.deepEqual(detail.counts, { status: 'ok', total: 1, retryable: false });
    assert.deepEqual(item.total, { packages: 13, weightGrams: 3_905_000 });
    assert.deepEqual(item.layers.aggregate.onHand, { packages: 11, weightGrams: 3_300_000 });
    assert.deepEqual(item.bucket, { pieces: 2, weightGrams: 605_000 });
    assert.deepEqual(item.pending, { packages: 8, weightGrams: 2_405_000 });
    assert.deepEqual(item.gap, { packages: 0, weightGrams: 0 }, '待发未超过在库时无缺口');
    assert.equal(item.hasGap, false);
    assert.equal(typeof item.lastMovementAt, 'string');
    assert.deepEqual(detail.pageSubtotal, { packages: 13, weightGrams: 3_905_000 });
    assert.deepEqual(detail.layerSubtotal.aggregate, { packages: 11, weightGrams: 3_300_000 });
    assert.deepEqual(detail.layerSubtotal.bucket, { packages: 2, weightGrams: 605_000 });
    assert.ok(detail.recentMovements.length > 0 && detail.recentMovements.length <= 6);
    assert.ok(detail.recentMovements.every((movement) => movement.evidenceHref.startsWith('/stock/journal?')));

    const filtered = stockWarehouseDetailSchema.parse(
      (await context.web
        .get('/api/v1/web/stock/warehouses/DEMO-WH')
        .query({ product: 'ACR-032', owner: 'DEMO-SUPPLIER', sortBy: 'packages', direction: 'asc', pageSize: 20 })
        .expect(200)).body.data,
    );
    assert.deepEqual(filtered.totals.onHand, detail.totals.onHand);

    const empty = stockWarehouseDetailSchema.parse(
      (await context.web
        .get('/api/v1/web/stock/warehouses/DEMO-WH')
        .query({ product: 'NO-SUCH-PRODUCT' })
        .expect(200)).body.data,
    );
    assert.deepEqual(empty.items, []);
    assert.deepEqual(empty.counts, { status: 'ok', total: 0, retryable: false });
    assert.deepEqual(empty.totals.onHand, { packages: 0, weightGrams: 0 });
    assert.equal(empty.totals.productCount, 0);

    const notFound = await context.web.get('/api/v1/web/stock/warehouses/NO-SUCH-WH').expect(404);
    assert.equal(notFound.body.code, 'WAREHOUSE_NOT_FOUND');
    await context.web.get('/api/v1/web/stock/warehouses/DEMO-WH').query({ layer: 'all' }).expect(422);
    assert.deepEqual(await fingerprint(context.db), before, '仓库详情读操作不得写库存/流水/审计');
    console.log(
      `P65_WAREHOUSE onHand=${JSON.stringify(detail.totals.onHand)} pending=${JSON.stringify(detail.totals.pending)} items=${detail.items.length}`,
    );
  } finally {
    await context.dispose();
  }
});

test('P6-5 商品详情：跨仓分布/件重桶/待发明细/最近流水/当前页合计，404 正确且零写入', async () => {
  const context = await numberingFixture();
  try {
    await seedDetailStock(context.db);
    const before = await fingerprint(context.db);
    const detail = stockProductDetailSchema.parse(
      (await context.web.get('/api/v1/web/stock/products/ACR-032').expect(200)).body.data,
    );
    assert.deepEqual(detail.product, {
      code: 'ACR-032',
      name: '腈纶原料 · 合成样本',
      model: null,
      ownerCode: 'DEMO-SUPPLIER',
      ownerName: '合成货主',
      active: true,
      sourceKind: 'erp-product',
    });
    assert.deepEqual(detail.totals.onHand, { packages: 13, weightGrams: 3_905_000 });
    assert.deepEqual(detail.totals.pending, { packages: 8, weightGrams: 2_405_000 });
    assert.deepEqual(detail.totals.available, { packages: 5, weightGrams: 1_500_000 });
    assert.equal(detail.totals.warehouseCount, 1);
    const aged =
      detail.totals.aging.buckets.reduce((sum, value) => sum + value, 0) + detail.totals.aging.unagingGrams;
    assert.equal(aged, detail.totals.onHand.weightGrams);
    assert.equal(detail.warehouses.length, 1);
    const warehouse = detail.warehouses[0]!;
    assert.equal(warehouse.warehouseCode, 'DEMO-WH');
    assert.equal(warehouse.warehouseName, '合成仓库');
    assert.equal(warehouse.active, true);
    assert.deepEqual(warehouse.onHand, detail.totals.onHand);
    assert.deepEqual(warehouse.pending, detail.totals.pending);
    assert.deepEqual(warehouse.available, detail.totals.available);
    assert.equal(typeof warehouse.lastMovementAt, 'string');
    assert.deepEqual(detail.pageSubtotal, detail.totals.onHand);

    assert.equal(detail.bucketTotal, 1);
    assert.equal(detail.bucketTruncated, false);
    assert.equal(detail.buckets.length, 1);
    assert.deepEqual(detail.buckets[0], {
      warehouseCode: 'DEMO-WH',
      warehouseName: '合成仓库',
      ownerCode: 'DEMO-SUPPLIER',
      ownerName: '合成货主',
      batchNo: null,
      grade: null,
      pieceWeightGrams: 302500,
      pieces: 2,
      weightGrams: 605_000,
    });
    assert.equal('batchId' in detail.buckets[0]!, false, '不返回内部 batchId/UUID');

    // 种子 3 张 open 单 + 新单 1 张；待发明细只计计划 - 有效已发。
    assert.equal(detail.pendingTotal, 4);
    assert.equal(detail.pendingTruncated, false);
    assert.equal(detail.pendingOutbound.length, 4);
    for (const row of detail.pendingOutbound) {
      assert.equal(row.status, 'open');
      assert.match(row.href, /^\/outbound\//);
      assert.equal(row.planned.packages, 2);
      assert.ok([600_000, 605_000].includes(row.planned.weightGrams), '计划吨数与建单一致');
      assert.deepEqual(row.shipped, { packages: 0, weightGrams: 0 });
      assert.deepEqual(row.pending, row.planned);
    }
    assert.ok(detail.recentMovements.length > 0 && detail.recentMovements.length <= 6);
    assert.ok(
      detail.recentMovements.every((movement) => movement.evidenceHref.includes('productCode=ACR-032')),
      '流水证据链接带商品',
    );

    const filtered = stockProductDetailSchema.parse(
      (await context.web.get('/api/v1/web/stock/products/ACR-032').query({ warehouse: 'NO-SUCH-WH' }).expect(200))
        .body.data,
    );
    assert.deepEqual(filtered.warehouses, []);
    assert.deepEqual(filtered.totals.onHand, { packages: 0, weightGrams: 0 });
    assert.deepEqual(filtered.totals.pending, { packages: 0, weightGrams: 0 });

    const notFound = await context.web.get('/api/v1/web/stock/products/NO-SUCH-PRODUCT').expect(404);
    assert.equal(notFound.body.code, 'PRODUCT_NOT_FOUND');
    await context.web.get('/api/v1/web/stock/products/ACR-032').query({ sortBy: 'packages' }).expect(422);
    assert.deepEqual(await fingerprint(context.db), before, '商品详情读操作不得写库存/流水/审计');
    console.log(
      `P65_PRODUCT onHand=${JSON.stringify(detail.totals.onHand)} buckets=${detail.bucketTotal} pending=${detail.pendingTotal}`,
    );
  } finally {
    await context.dispose();
  }
});

test('P6-5 商品详情件重桶：仅实桶、最多 200 条并明确截断，不返回 batchId', async () => {
  const { db, dispose } = await fixture();
  try {
    const product = (await db.get("SELECT id FROM master_products WHERE code='ACR-032'"))!;
    const values: string[] = [];
    const placeholders: string[] = [];
    for (let index = 1; index <= 201; index += 1) {
      placeholders.push('(?,?,?,NULL,NULL,?,1,0,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))');
      values.push('DEMO-WH', 'DEMO-SUPPLIER', String(product.id), String(index * 100));
    }
    await db.run(
      `INSERT INTO stock_buckets(warehouse_code,owner_code,product_id,batch_id,grade,piece_weight_grams,pieces,is_shadow,
        created_at,updated_at) VALUES ${placeholders.join(',')}`,
      values,
    );
    const detail = await readStockProductDetail(db, 'ACR-032', { page: 1, pageSize: 20 });
    assert.equal(detail.bucketTotal, 201);
    assert.equal(detail.bucketTruncated, true);
    assert.equal(detail.buckets.length, 200);
    assert.equal('batchId' in detail.buckets[0]!, false);
    assert.equal(detail.buckets[0]!.pieces, 1);
    assert.equal(detail.buckets[0]!.weightGrams, detail.buckets[0]!.pieceWeightGrams);
    console.log('P65_BUCKETS total=201 shown=200 truncated=true batch_id_hidden=true');
  } finally {
    await dispose();
  }
});

test('P6-5 仓库/商品详情在 043 旧库可读：无桶表不 500，桶明细为空', async () => {
  const context = await fixture('043_outbound_work_list');
  try {
    const warehouse = stockWarehouseDetailSchema.parse(
      await readStockWarehouseDetail(context.db, 'DEMO-WH', {
        product: '',
        page: 1,
        pageSize: 20,
        sortBy: 'weightGrams',
        direction: 'desc',
      }),
    );
    assert.deepEqual(warehouse.totals.onHand, { packages: 6, weightGrams: 1_800_000 });
    assert.deepEqual(warehouse.layerSubtotal.bucket, { packages: 0, weightGrams: 0 });
    const product = stockProductDetailSchema.parse(
      await readStockProductDetail(context.db, 'ACR-032', { page: 1, pageSize: 20 }),
    );
    assert.deepEqual(product.totals.onHand, { packages: 6, weightGrams: 1_800_000 });
    assert.deepEqual(product.buckets, []);
    assert.equal(product.bucketTotal, 0);
    assert.equal(product.bucketCountStatus, 'ok');
    assert.equal(product.pendingCountStatus, 'ok');
    assert.ok((product.pendingTotal ?? 0) >= 1);
    console.log(
      `P65_OLDDB warehouse=${JSON.stringify(warehouse.totals.onHand)} buckets=${product.bucketTotal} pending=${product.pendingTotal}`,
    );
  } finally {
    await context.dispose();
  }
});

/**
 * P17 计数失败注入：只让带指定标记的 SQL 抛错，其余读（含同一快照内其它查询）照常，
 * 用来证明「单个分区异常不误导其他数量」。
 */
function failingTransactionDb(db: Database, marker: string): Database {
  const wrap = (tx: object) =>
    new Proxy(tx, {
      get(target, property, receiver) {
        if (property === 'get' || property === 'all') {
          const original = (target as Record<string, (...args: unknown[]) => Promise<unknown>>)[property]!.bind(
            target,
          );
          return async (sql: string, values?: unknown[]) => {
            if (String(sql).includes(marker)) throw new Error(`simulated failure: ${marker}`);
            return original(sql, values);
          };
        }
        const value = Reflect.get(target, property, receiver);
        return typeof value === 'function' ? value.bind(target) : value;
      },
    });
  return new Proxy(db, {
    get(target, property, receiver) {
      if (property === 'readSnapshot')
        return async (run: (tx: object) => Promise<unknown>) => target.readSnapshot(async (tx) => run(wrap(tx)));
      if (property === 'transaction')
        return async (run: (tx: object) => Promise<unknown>) => target.transaction(async (tx) => run(wrap(tx)));
      const value = Reflect.get(target, property, receiver);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  }) as Database;
}

test('P17 仓库详情计数失败：total=null + 可重试，保留本页与当前页合计，不猜总数', async () => {
  const context = await numberingFixture();
  try {
    await seedDetailStock(context.db);
    const detail = stockWarehouseDetailSchema.parse(
      await readStockWarehouseDetail(failingTransactionDb(context.db, 'stock-warehouse-count'), 'DEMO-WH', {
        product: '',
        page: 1,
        pageSize: 20,
        sortBy: 'weightGrams',
        direction: 'desc',
      }),
    );
    assert.deepEqual(detail.counts, { status: 'unavailable', total: null, retryable: true });
    assert.equal(detail.items.length, 1, '计数失败仍保留本页行');
    assert.deepEqual(detail.pageSubtotal, detail.items[0]!.total, '当前页合计仍可用');
    assert.deepEqual(detail.totals.onHand, { packages: 13, weightGrams: 3_905_000 }, '其它数量不受影响');
    const ok = stockWarehouseDetailSchema.parse(
      await readStockWarehouseDetail(context.db, 'DEMO-WH', {
        product: '',
        page: 1,
        pageSize: 20,
        sortBy: 'weightGrams',
        direction: 'desc',
      }),
    );
    assert.deepEqual(ok.counts, { status: 'ok', total: 1, retryable: false });
    console.log('P17_WH_COUNT_FAIL total=null retryable=true items=1');
  } finally {
    await context.dispose();
  }
});

test('P17 商品详情：分仓缺口（净额为正也提示）与实桶/待发计数失败降级', async () => {
  const context = await numberingFixture();
  try {
    await seedDetailStock(context.db);
    await pendingOutbound(context.db, 10, 3_025_000);
    const detail = stockProductDetailSchema.parse(
      await readStockProductDetail(context.db, 'ACR-032', { page: 1, pageSize: 20 }),
    );
    const warehouse = detail.warehouses[0]!;
    assert.equal(warehouse.hasGap, true);
    assert.deepEqual(warehouse.gap, {
      packages: Math.max(warehouse.pending.packages - warehouse.onHand.packages, 0),
      weightGrams: Math.max(warehouse.pending.weightGrams - warehouse.onHand.weightGrams, 0),
    });
    assert.equal(detail.totals.gapWarehouseCount, 1, '净额为正/负都按本仓格判断缺口');
    assert.ok(detail.totals.gap.packages > 0);
    const bucketFailure = stockProductDetailSchema.parse(
      await readStockProductDetail(failingTransactionDb(context.db, 'stock-product-bucket-count'), 'ACR-032', {
        page: 1,
        pageSize: 20,
      }),
    );
    assert.deepEqual(
      {
        status: bucketFailure.bucketCountStatus,
        total: bucketFailure.bucketTotal,
        truncated: bucketFailure.bucketTruncated,
      },
      { status: 'unavailable', total: null, truncated: false },
    );
    assert.equal(bucketFailure.buckets.length, 1, '计数失败仍返回前 200 条实桶');
    assert.equal(bucketFailure.pendingCountStatus, 'ok');
    const pendingFailure = stockProductDetailSchema.parse(
      await readStockProductDetail(failingTransactionDb(context.db, 'stock-product-pending'), 'ACR-032', {
        page: 1,
        pageSize: 20,
      }),
    );
    assert.deepEqual(
      {
        status: pendingFailure.pendingCountStatus,
        total: pendingFailure.pendingTotal,
        truncated: pendingFailure.pendingTruncated,
      },
      { status: 'unavailable', total: null, truncated: false },
    );
    assert.deepEqual(pendingFailure.pendingOutbound, [], '待发分区失败不伪造行');
    assert.deepEqual(
      pendingFailure.totals.pending,
      detail.totals.pending,
      '合计待发仍来自库存待发读模型，分区失败不改 KPI',
    );
    assert.equal(pendingFailure.bucketCountStatus, 'ok');
    console.log(
      `P17_PRODUCT_GAP gap=${JSON.stringify(detail.totals.gap)} bucketUnavailable=true pendingUnavailable=true`,
    );
  } finally {
    await context.dispose();
  }
});

test('P20 N05 详情最近流水/依据：仓库详情应用 product 过滤、evidence 带 owner，精确 productCode 可用', async () => {
  const context = await numberingFixture();
  try {
    await seedDetailStock(context.db);
    const detail = stockWarehouseDetailSchema.parse(
      (await context.web.get('/api/v1/web/stock/warehouses/DEMO-WH').expect(200)).body.data,
    );
    assert.ok(detail.recentMovements.length > 0);
    for (const movement of detail.recentMovements) {
      assert.match(movement.evidenceHref, /warehouseCode=DEMO-WH/);
      assert.match(movement.evidenceHref, /ownerCode=DEMO-SUPPLIER/, '依据链接必须保留 owner');
      assert.match(movement.evidenceHref, /productCode=ACR-032/);
    }
    const fuzzy = stockWarehouseDetailSchema.parse(
      (await context.web
        .get('/api/v1/web/stock/warehouses/DEMO-WH')
        .query({ product: 'ACR-032' })
        .expect(200)).body.data,
    );
    assert.equal(fuzzy.recentMovements.length, detail.recentMovements.length);
    // 精确商品身份过滤 + 最近流水同样被商品筛选约束（无匹配商品时最近流水不能退回全仓/全商品）。
    const exact = stockWarehouseDetailSchema.parse(
      (await context.web
        .get('/api/v1/web/stock/warehouses/DEMO-WH')
        .query({ productCode: 'ACR-032' })
        .expect(200)).body.data,
    );
    assert.equal(exact.items.length, 1);
    assert.ok(exact.recentMovements.length > 0);
    assert.ok(exact.recentMovements.every((movement) => movement.evidenceHref.includes('productCode=ACR-032')));
    const noneExact = stockWarehouseDetailSchema.parse(
      (await context.web
        .get('/api/v1/web/stock/warehouses/DEMO-WH')
        .query({ productCode: 'NO-SUCH-PRODUCT' })
        .expect(200)).body.data,
    );
    assert.deepEqual(noneExact.items, []);
    assert.deepEqual(noneExact.recentMovements, [], '仓库详情最近流水应用精确 productCode 过滤');
    const noneFuzzy = stockWarehouseDetailSchema.parse(
      (await context.web
        .get('/api/v1/web/stock/warehouses/DEMO-WH')
        .query({ product: 'NO-SUCH-PRODUCT' })
        .expect(200)).body.data,
    );
    assert.deepEqual(noneFuzzy.recentMovements, [], '仓库详情最近流水应用 product 筛选');
    // 商品详情最近流水 evidence 带 owner/warehouse/product 精确条件。
    const product = stockProductDetailSchema.parse(
      (await context.web.get('/api/v1/web/stock/products/ACR-032').expect(200)).body.data,
    );
    assert.ok(product.recentMovements.length > 0);
    for (const movement of product.recentMovements) {
      assert.match(movement.evidenceHref, /ownerCode=DEMO-SUPPLIER/);
      assert.match(movement.evidenceHref, /warehouseCode=DEMO-WH/);
      assert.match(movement.evidenceHref, /productCode=ACR-032/);
    }
    console.log(
      `P20_N05 recentWarehouse=${detail.recentMovements.length} exact=1 noneExact=0 noneFuzzy=0 productEvidenceOwner=true`,
    );
  } finally {
    await context.dispose();
  }
});
