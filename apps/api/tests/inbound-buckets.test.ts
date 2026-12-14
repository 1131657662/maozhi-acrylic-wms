import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import {
  journalSchema,
  stockSchema,
  stockAsOfSchema,
  stockBucketListSchema,
  stockMovementPageSchema,
  stockPeekSchema,
  sourceStockSchema,
  webStockQueryListSchema,
  type CreateInbound,
} from '@wms/contracts';
import { actor, fixture } from './fixture.ts';
import { createBatch } from '../src/features/batches/service.ts';
import { createInbound } from '../src/features/inbound/create.ts';
import { confirmInbound } from '../src/features/inbound/confirm.ts';
import { closeAccountingPeriod } from '../src/features/accounting-periods/commands.ts';
import { createPeriodSnapshot } from '../src/features/accounting-periods/snapshot.ts';
import { captureBaseline } from '../src/features/maintenance/baseline.ts';
import { createStocktake } from '../src/features/stocktake/create.ts';
import { voidStocktake } from '../src/features/stocktake/void.ts';
import { periodOf, shanghaiToday } from '@wms/contracts';
import type { Database } from '../src/db/mysql.ts';

async function batchFor(db: Database, batchNo: string, grade = '合格品') {
  const product = (await db.get("SELECT id,owner_code FROM master_products WHERE code='ACR-032'"))!;
  const batch = await createBatch(
    db,
    { ownerCode: String(product.owner_code), productId: String(product.id), batchNo },
    actor,
  );
  return { id: batch.id, grade };
}

function inbound(lines: CreateInbound['lines'], receiptNo: string): CreateInbound {
  return { receiptNo, supplierCode: 'DEMO-SUPPLIER', warehouseCode: 'DEMO-WH', lines };
}

async function pieceLine(input: {
  packages: number;
  weightGrams: number;
  weights: number[];
  batchId?: string;
  grade?: string;
}): Promise<CreateInbound['lines'][number]> {
  return {
    productCode: 'ACR-032',
    packages: input.packages,
    weightGrams: input.weightGrams,
    measureMode: 'piece_weight',
    ...(input.batchId ? { batchId: input.batchId } : {}),
    ...(input.grade ? { grade: input.grade } : {}),
    pieceWeightsGrams: input.weights,
  };
}

async function loginWeb(app: Parameters<typeof request.agent>[0]) {
  const web = request.agent(app);
  await web
    .post('/api/v1/auth/login')
    .send({ username: 'owner', password: 'test-only-password', channel: 'web' })
    .expect(200);
  return web;
}

test('P3-3b1 按件重确认写桶层：同克重合并、无批号无等级可建桶、聚合层不重复计入', async () => {
  const context = await fixture();
  try {
    const batch = await batchFor(context.db, 'B-BUCKET-001');
    const receipt = await createInbound(
      context.db,
      inbound(
        [
          await pieceLine({ packages: 3, weightGrams: 902500, weights: [302500, 297500, 302500], batchId: batch.id, grade: '合格品' }),
          await pieceLine({ packages: 2, weightGrams: 600000, weights: [300000, 300000] }),
        ],
        'IN-BUCKET-001',
      ),
      randomUUID(),
      actor,
    );
    const confirmKey = randomUUID();
    const confirmed = await confirmInbound(context.db, receipt.id, confirmKey, actor);

    // 聚合层：按件重行不写 stock；seedDemo 的 6 包/1.8000 吨保持不变。
    assert.deepEqual(
      await context.db.get("SELECT packages,weight_tonnes FROM stock_aggregate WHERE product_code='ACR-032'"),
      { packages: 6, weight_tonnes: '1.8000' },
    );
    const buckets = await context.db.all(
      `SELECT batch_id,grade,piece_weight_grams,pieces,is_shadow FROM stock_buckets
      WHERE product_id=(SELECT id FROM master_products WHERE code='ACR-032')
      ORDER BY piece_weight_grams`,
    );
    assert.deepEqual(
      buckets.map((row) => ({
        batchId: row.batch_id,
        grade: row.grade,
        weight: Number(row.piece_weight_grams),
        pieces: Number(row.pieces),
        shadow: Number(row.is_shadow),
      })),
      [
        { batchId: batch.id, grade: '合格品', weight: 297500, pieces: 1, shadow: 0 },
        { batchId: null, grade: null, weight: 300000, pieces: 2, shadow: 0 },
        { batchId: batch.id, grade: '合格品', weight: 302500, pieces: 2, shadow: 0 },
      ],
    );
    const journal = await context.db.all(
      `SELECT inventory_layer,packages_delta,tonnes_delta,pieces_delta,piece_weight_grams,pieces_before,pieces_after,
        product_id,batch_id,grade,operation_id,inbound_receipt_id,effective_date
      FROM stock_journal WHERE inbound_receipt_id=? ORDER BY id`,
      [receipt.id],
    );
    assert.equal(journal.length, 3);
    assert.ok(journal.every((row) => row.inventory_layer === 'bucket'));
    assert.ok(journal.every((row) => Number(row.packages_delta) === 0 && String(row.tonnes_delta) === '0.0000'));
    assert.ok(journal.every((row) => String(row.operation_id) === confirmed.confirmationOperationId));
    assert.ok(journal.every((row) => row.product_id != null));
    assert.deepEqual(
      journal.map((row) => ({
        weight: Number(row.piece_weight_grams),
        before: Number(row.pieces_before),
        after: Number(row.pieces_after),
        delta: Number(row.pieces_delta),
      })),
      [
        { weight: 297500, before: 0, after: 1, delta: 1 },
        { weight: 302500, before: 0, after: 2, delta: 2 },
        { weight: 300000, before: 0, after: 2, delta: 2 },
      ],
    );
    assert.ok(journal.every((row) => String(row.effective_date) === confirmed.businessDate));

    const web = await loginWeb(context.app);
    const list = stockBucketListSchema.parse((await web.get('/api/v1/stock/buckets?pageSize=50').expect(200)).body.data);
    assert.equal(list.total, 3);
    assert.equal(list.summary.pieces, 5);
    assert.equal(list.summary.weightGrams, 1_502_500);
    const batchBucket = list.items.find((row) => row.batchId === batch.id && row.pieceWeightGrams === 302500)!;
    assert.equal(batchBucket.batchNo, 'B-BUCKET-001');
    assert.equal(batchBucket.grade, '合格品');
    assert.equal(batchBucket.pieces, 2);
    assert.equal(batchBucket.weightGrams, 605000);
    const plainBucket = list.items.find((row) => row.batchId === null)!;
    assert.equal(plainBucket.batchNo, null);
    assert.equal(plainBucket.grade, null);

    // 库存列表按层展示：聚合小计不变，件重桶单独汇总。
    const stockPage = webStockQueryListSchema.parse(
      (await web.get('/api/v1/web/lists/stock?scope=inventory&pageSize=50').expect(200)).body.data,
    );
    assert.deepEqual(stockPage.bucketSubtotal, { packages: 5, weightGrams: 1_502_500 });

    // 流水 API 返回桶层字段，聚合行仍为 aggregate。
    const journalApi = journalSchema.parse((await web.get('/api/v1/stock/journal?limit=20').expect(200)).body.data);
    const bucketRows = journalApi.filter((row) => row.inventoryLayer === 'bucket');
    assert.equal(bucketRows.length, 3);
    assert.ok(bucketRows.every((row) => row.piecesDelta !== null && row.pieceWeightGrams !== null));
    // F2：movements/peek 必须返回桶层字段，桶行不能伪装成 aggregate 0/0。
    const movements = stockMovementPageSchema.parse(
      (
        await web
          .get('/api/v1/stock/movements?warehouseCode=DEMO-WH&productCode=ACR-032&pageSize=20')
          .expect(200)
      ).body.data,
    );
    const movementBuckets = movements.items.filter((row) => row.inventoryLayer === 'bucket');
    assert.equal(movementBuckets.length, 3);
    assert.ok(
      movementBuckets.every(
        (row) => row.piecesDelta !== null && row.pieceWeightGrams !== null && row.piecesBefore !== null,
      ),
    );
    const peek = stockPeekSchema.parse(
      (
        await web
          .post('/api/v1/stock/peek')
          .set('Origin', 'http://127.0.0.1:5173')
          .send([{ warehouseCode: 'DEMO-WH', productCode: 'ACR-032' }])
          .expect(200)
      ).body.data,
    );
    assert.ok(peek[0]!.items.some((row) => row.inventoryLayer === 'bucket' && row.piecesDelta === 2));

    // F4：drilldown 的 warehouseCodes/productCode 进入桶查询与小计。
    const filteredBuckets = stockBucketListSchema.parse(
      (await web.get('/api/v1/stock/buckets?warehouseCodes=DEMO-WH&productCode=ACR-032&pageSize=50').expect(200))
        .body.data,
    );
    assert.equal(filteredBuckets.total, 3);
    const filteredStock = webStockQueryListSchema.parse(
      (
        await web
          .get('/api/v1/web/lists/stock?scope=inventory&warehouseCodes=DEMO-WH&productCode=ACR-032&pageSize=20')
          .expect(200)
      ).body.data,
    );
    assert.deepEqual(filteredStock.bucketSubtotal, { packages: 5, weightGrams: 1_502_500 });

    // 截止库存与关账快照的“总量”必须包含实桶，且不能把桶件数再算进聚合层。
    const asOf = stockAsOfSchema.parse(
      (await web.get(`/api/v1/stock/as-of?date=${confirmed.businessDate}`).expect(200)).body.data,
    );
    assert.deepEqual(asOf.totals, { packages: 5, weightGrams: 1_502_500, productCount: 1 });
    const legacyStock = stockSchema.parse((await web.get('/api/v1/stock').expect(200)).body.data);
    assert.deepEqual(
      legacyStock.find((row) => row.warehouseCode === 'DEMO-WH' && row.productCode === 'ACR-032'),
      { warehouseCode: 'DEMO-WH', productCode: 'ACR-032', packages: 11, weightGrams: 3_302_500 },
    );
    const bySource = sourceStockSchema.parse(
      (await web.get('/api/v1/stock/by-source?source=erp-product').expect(200)).body.data,
    );
    if (bySource.source !== 'unclassified')
      assert.deepEqual(bySource.subtotal, { packages: 11, weightGrams: 3_302_500 });
    const baseline = await captureBaseline(context.db);
    assert.deepEqual(baseline.inventory.buckets, { rows: 3, pieces: 5, weightGrams: 1_502_500 });
    const currentPeriod = periodOf(shanghaiToday());
    await context.db.run(
      `INSERT INTO accounting_periods(period,status,version,created_at,updated_at)
      VALUES(?,'open',0,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`,
      [currentPeriod],
    );
    await createPeriodSnapshot(context.db, {
      period: currentPeriod,
      version: 1,
      at: new Date().toISOString().replace('T', ' ').slice(0, 23),
      actor,
    });
    const snapshotTotals = await context.db.get(`SELECT SUM(packages) AS packages,SUM(weight_tonnes) AS tonnes
      FROM accounting_period_snapshot_lines`);
    assert.deepEqual(
      { packages: Number(snapshotTotals?.packages), tonnes: String(snapshotTotals?.tonnes) },
      { packages: 5, tonnes: '1.5025' },
    );
    // P3-3b2b-1：分层盘点取代 b1 临时守卫；聚合层盘点允许存在实桶，只盘聚合层。
    const aggregateTake = await createStocktake(context.db, { warehouseCode: 'DEMO-WH' }, randomUUID(), actor);
    assert.equal(aggregateTake.inventoryLayer, 'aggregate');
    await voidStocktake(context.db, {
      id: aggregateTake.id,
      input: { expectedRevision: aggregateTake.revision, reason: '释放聚合盘点窗口' },
      key: randomUUID(),
      actor,
    });

    // 影子桶不计入列表/小计。
    const runId = randomUUID();
    await context.db.run(
      `INSERT INTO stock_bucket_switch_runs
        (id,warehouse_code,owner_code,product_id,expected_packages,expected_tonnes,journal_watermark,status,created_by,created_at)
      VALUES(?,'DEMO-WH','DEMO-SUPPLIER',(SELECT id FROM master_products WHERE code='ACR-032'),0,'0.0000',0,'shadow','owner',UTC_TIMESTAMP(3))`,
      [runId],
    );
    await context.db.run(
      `INSERT INTO stock_buckets
        (warehouse_code,owner_code,product_id,piece_weight_grams,pieces,is_shadow,switch_run_id,created_at,updated_at)
      VALUES('DEMO-WH','DEMO-SUPPLIER',(SELECT id FROM master_products WHERE code='ACR-032'),300000,99,1,?,
        UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`,
      [runId],
    );
    const afterShadow = stockBucketListSchema.parse(
      (await web.get('/api/v1/stock/buckets?pageSize=50').expect(200)).body.data,
    );
    assert.equal(afterShadow.summary.pieces, 5);
    assert.equal(afterShadow.total, 3);

    // 幂等重放不重复建桶。
    await confirmInbound(context.db, receipt.id, confirmKey, actor);
    assert.equal(
      Number(
        (
          await context.db.get(
            `SELECT SUM(pieces) AS pieces FROM stock_buckets WHERE is_shadow=0 AND product_id=(SELECT id FROM master_products WHERE code='ACR-032')`,
          )
        )?.pieces,
      ),
      5,
    );
    // F5：桶查询与库存页桶小计都按 inventory_eligible 对齐；非库存资格商品不进入桶合计。
    await context.db.run("UPDATE master_products SET inventory_eligible=0 WHERE code='ACR-032'");
    const hiddenBuckets = stockBucketListSchema.parse(
      (await web.get('/api/v1/stock/buckets?pageSize=50').expect(200)).body.data,
    );
    assert.equal(hiddenBuckets.total, 0);
    const hiddenStock = webStockQueryListSchema.parse(
      (await web.get('/api/v1/web/lists/stock?scope=inventory&pageSize=20').expect(200)).body.data,
    );
    assert.deepEqual(hiddenStock.bucketSubtotal, { packages: 0, weightGrams: 0 });
    await context.db.run("UPDATE master_products SET inventory_eligible=1 WHERE code='ACR-032'");
    console.log('P3_3B1_BUCKET confirm=3buckets pieces=5 grams=1502500 layers=bucket aggregateUnchanged=true');
  } finally {
    await context.dispose();
  }
});

test('P3-3b1 同桶跨单累加前后件数；无批号桶不写等级', async () => {
  const context = await fixture();
  try {
    const first = await createInbound(
      context.db,
      inbound([await pieceLine({ packages: 2, weightGrams: 611000, weights: [305500, 305500] })], 'IN-BUCKET-002'),
      randomUUID(),
      actor,
    );
    await confirmInbound(context.db, first.id, randomUUID(), actor);
    const second = await createInbound(
      context.db,
      inbound([await pieceLine({ packages: 1, weightGrams: 305500, weights: [305500] })], 'IN-BUCKET-003'),
      randomUUID(),
      actor,
    );
    await confirmInbound(context.db, second.id, randomUUID(), actor);
    const bucket = await context.db.get(
      `SELECT pieces,batch_id,grade FROM stock_buckets
      WHERE pieces>0 AND is_shadow=0 AND piece_weight_grams=305500`,
    );
    assert.deepEqual(bucket, { pieces: 3, batch_id: null, grade: null });
    const rows = await context.db.all(
      `SELECT pieces_before,pieces_after,pieces_delta FROM stock_journal
      WHERE inventory_layer='bucket' AND piece_weight_grams=305500 ORDER BY id`,
    );
    assert.deepEqual(
      rows.map((row) => [Number(row.pieces_before), Number(row.pieces_after), Number(row.pieces_delta)]),
      [
        [0, 2, 2],
        [2, 3, 1],
      ],
    );
  } finally {
    await context.dispose();
  }
});

test('P3-3b1 混合单：按包/吨行仍只写聚合层，按件重行只写桶层，合计只算一次', async () => {
  const context = await fixture();
  try {
    const receipt = await createInbound(
      context.db,
      inbound(
        [
          await pieceLine({ packages: 2, weightGrams: 600000, weights: [300000, 300000] }),
          { productCode: 'ACR-032', packages: 1, weightGrams: 300000 },
        ],
        'IN-BUCKET-004',
      ),
      randomUUID(),
      actor,
    );
    await confirmInbound(context.db, receipt.id, randomUUID(), actor);
    // 只有 package_tonne 行进入聚合层：+1 包 / +0.3000 吨。
    assert.deepEqual(
      await context.db.get("SELECT packages,weight_tonnes FROM stock_aggregate WHERE product_code='ACR-032'"),
      { packages: 7, weight_tonnes: '2.1000' },
    );
    assert.equal(
      Number(
        (
          await context.db.get(
            `SELECT SUM(pieces) AS pieces FROM stock_buckets WHERE is_shadow=0 AND product_id=(SELECT id FROM master_products WHERE code='ACR-032')`,
          )
        )?.pieces,
      ),
      2,
    );
    const layers = await context.db.all(
      'SELECT inventory_layer,COUNT(*) AS n FROM stock_journal WHERE inbound_receipt_id=? GROUP BY inventory_layer ORDER BY inventory_layer',
      [receipt.id],
    );
    assert.deepEqual(
      layers.map((row) => [row.inventory_layer, Number(row.n)]),
      [
        ['aggregate', 1],
        ['bucket', 1],
      ],
    );
    console.log('P3_3B1_MIXED aggregate=1line bucket=1line doubleCount=false');
  } finally {
    await context.dispose();
  }
});

test('P3-3b1 关账月按件重确认零写入，不建桶/不写流水', async () => {
  const context = await fixture();
  try {
    const period = periodOf(shanghaiToday());
    await context.db.run("UPDATE outbound_orders SET status='voided' WHERE status='open'");
    await closeAccountingPeriod(context.db, { period, key: randomUUID(), actor });
    // 关账后不能再建单；按升级前同构直写一张待确认单据，验证确认环节的桶层守卫。
    await context.db.run(
      `INSERT INTO inbound_receipts
        (id,receipt_no,owner_code,warehouse_code,created_by,created_at,business_date,status,posting_state,source_del_flag)
      VALUES('IN-BUCKET-CLOSED','IN-BUCKET-CLOSED','DEMO-SUPPLIER','DEMO-WH','owner',UTC_TIMESTAMP(3),?,'pending','pending',0)`,
      [shanghaiToday()],
    );
    await context.db.run(
      `INSERT INTO inbound_lines
        (id,receipt_id,owner_code,product_code,product_id,measure_mode,piece_weights_json,packages,weight_tonnes)
      VALUES('IN-BUCKET-CLOSED-01','IN-BUCKET-CLOSED','DEMO-SUPPLIER','ACR-032',
        (SELECT id FROM master_products WHERE code='ACR-032'),'piece_weight','[305500]',1,'0.3055')`,
    );
    await assert.rejects(
      confirmInbound(context.db, 'IN-BUCKET-CLOSED', randomUUID(), actor),
      { code: 'PERIOD_CLOSED' },
    );
    assert.equal(Number((await context.db.get('SELECT COUNT(*) AS n FROM stock_buckets'))?.n), 0);
    assert.equal(Number((await context.db.get('SELECT COUNT(*) AS n FROM stock_journal'))?.n), 0);
  } finally {
    await context.dispose();
  }
});
