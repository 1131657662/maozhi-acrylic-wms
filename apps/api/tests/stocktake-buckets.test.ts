import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import {
  stocktakeSchema,
  stocktakeLinesSchema,
  stocktakePreviewSchema,
} from '@wms/contracts';
import { actor, fixture } from './fixture.ts';
import { createInbound } from '../src/features/inbound/create.ts';
import { confirmInbound } from '../src/features/inbound/confirm.ts';
import { createBatch } from '../src/features/batches/service.ts';
import type { Database } from '../src/db/mysql.ts';

const origin = 'http://127.0.0.1:5173';

async function seedBuckets(db: Database) {
  const receipt = await createInbound(
    db,
    {
      receiptNo: `IN-B2B1-${randomUUID().slice(0, 8)}`,
      supplierCode: 'DEMO-SUPPLIER',
      warehouseCode: 'DEMO-WH',
      lines: [
        {
          productCode: 'ACR-032',
          packages: 4,
          weightGrams: 1_205_000,
          measureMode: 'piece_weight',
          pieceWeightsGrams: [300_000, 300_000, 302_500, 302_500],
        },
      ],
    },
    randomUUID(),
    actor,
  );
  await confirmInbound(db, receipt.id, randomUUID(), actor);
}

async function bucketApi() {
  const c = await fixture();
  await seedBuckets(c.db);
  const web = request.agent(c.app);
  await web
    .post('/api/v1/auth/login')
    .send({ username: 'owner', password: 'test-only-password', channel: 'web' })
    .expect(200);
  const send = (method: 'post' | 'put', path: string, input: object, key = randomUUID()) =>
    web[method](`/api/v1${path}`).set('Origin', origin).set('Idempotency-Key', key).send(input);
  return { ...c, web, send };
}

async function createBucketTake(c: Awaited<ReturnType<typeof bucketApi>>, productCodes?: string[]) {
  return stocktakeSchema.parse(
    (
      await c
        .send('post', '/stocktakes', {
          warehouseCode: 'DEMO-WH',
          inventoryLayer: 'bucket',
          ...(productCodes ? { productCodes } : {}),
        })
        .expect(200)
    ).body.data,
  );
}

async function createAggregateTake(c: Awaited<ReturnType<typeof bucketApi>>) {
  return stocktakeSchema.parse(
    (await c.send('post', '/stocktakes', { warehouseCode: 'DEMO-WH', inventoryLayer: 'aggregate' }).expect(200)).body
      .data,
  );
}

async function detail(c: Awaited<ReturnType<typeof bucketApi>>, id: string) {
  return stocktakeSchema.parse((await c.web.get(`/api/v1/stocktakes/${id}`).expect(200)).body.data);
}

async function lines(c: Awaited<ReturnType<typeof bucketApi>>, id: string) {
  return stocktakeLinesSchema.parse((await c.web.get(`/api/v1/stocktakes/${id}/lines?pageSize=200`).expect(200)).body.data);
}

async function preview(c: Awaited<ReturnType<typeof bucketApi>>, id: string) {
  return stocktakePreviewSchema.parse((await c.web.get(`/api/v1/stocktakes/${id}/preview`).expect(200)).body.data);
}

async function bucketPieces(db: Database) {
  return (
    await db.all(
      `SELECT piece_weight_grams AS grams,pieces FROM stock_buckets
      WHERE product_id=(SELECT id FROM master_products WHERE code='ACR-032') AND is_shadow=0
      ORDER BY piece_weight_grams`,
    )
  ).map((row) => [Number(row.grams), Number(row.pieces)]);
}

async function inventoryFingerprint(db: Database) {
  return db.get(`SELECT
    (SELECT COUNT(*) FROM stock_aggregate) AS stockRows,
    (SELECT COALESCE(SUM(packages),0) FROM stock_aggregate) AS stockPackages,
    (SELECT COALESCE(SUM(weight_tonnes),0) FROM stock_aggregate) AS stockTonnes,
    (SELECT COUNT(*) FROM stock_journal WHERE inventory_layer='aggregate') AS aggregateJournal,
    (SELECT COALESCE(SUM(packages_delta),0) FROM stock_journal WHERE inventory_layer='aggregate') AS aggregateDelta,
    (SELECT COUNT(*) FROM stock_journal WHERE inventory_layer='bucket') AS bucketJournal,
    (SELECT COALESCE(SUM(pieces_delta),0) FROM stock_journal WHERE inventory_layer='bucket') AS bucketDelta`);
}

async function voidTake(c: Awaited<ReturnType<typeof bucketApi>>, id: string) {
  const current = await detail(c, id);
  return stocktakeSchema.parse(
    (
      await c
        .send('post', `/stocktakes/${id}/void`, {
          expectedRevision: current.revision,
          reason: '测试释放窗口',
        })
        .expect(200)
    ).body.data,
  );
}

test('P3-3b2b1 桶层建单：按完整桶键快照、同仓锁仓、盲盘与空桶 422', async () => {
  const c = await bucketApi();
  try {
    assert.deepEqual(await bucketPieces(c.db), [
      [300000, 2],
      [302500, 2],
    ]);
    const take = await createBucketTake(c);
    assert.equal(take.inventoryLayer, 'bucket');
    assert.equal(take.lineCount, 2);
    assert.equal(take.recordedCount, 0);
    assert.equal(take.snapshotPackages, 4);
    assert.equal(take.snapshotWeightGrams, 1_205_000);
    const row = await c.db.get('SELECT inventory_layer FROM stocktakes WHERE id=?', [take.id]);
    assert.equal(row?.inventory_layer, 'bucket');
    assert.equal(Number((await c.db.get('SELECT COUNT(*) AS n FROM stocktake_bucket_snapshots WHERE stocktake_id=?', [take.id]))?.n), 2);
    const readings = await c.db.all('SELECT pieces FROM stocktake_bucket_readings WHERE stocktake_id=?', [take.id]);
    assert.deepEqual(readings.map((item) => item.pieces), [null, null]);
    // 同仓第二张盘点单被窗口拒绝（不分层）。
    const conflict = await c
      .send('post', '/stocktakes', { warehouseCode: 'DEMO-WH', inventoryLayer: 'bucket' })
      .expect(409);
    assert.equal(conflict.body.code, 'WAREHOUSE_STOCKTAKE_PAUSED');
    // R1 F25/F26 安全错误合同：message 只展示人类可读盘点单号（take.number），不得暴露 UUID/内部路径；
    // 盘点单引用（stocktakeId）仅通过 data 供页面跳转，不进入 message。
    assert.equal(conflict.body.data?.number, take.number);
    assert.equal(conflict.body.data?.stocktakeId, take.id);
    assert.match(String(conflict.body.message), new RegExp(take.number), '冲突须给在办盘点单号（安全编号）');
    assert.doesNotMatch(String(conflict.body.message), new RegExp(take.id), 'message 不得暴露盘点 UUID');
    assert.doesNotMatch(
      String(conflict.body.message),
      /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i,
      'message 不得暴露任何 UUID',
    );
    assert.doesNotMatch(String(conflict.body.message), /\/stocktakes\/|迁移|SQL/i);
    // 盲盘桶层在建单前拒绝，零写入。
    const blindBucket = await c
      .send('post', '/stocktakes', { warehouseCode: 'DEMO-WH', inventoryLayer: 'bucket', mode: 'blind' })
      .expect(422);
    assert.equal(blindBucket.body.code, 'STOCKTAKE_BUCKET_BLIND_UNSUPPORTED');
    await voidTake(c, take.id);
  } finally {
    await c.dispose();
  }
});

test('P3-3b2b1 桶层计数/差异预览/回写：只改桶层并写桶流水，聚合层不变', async () => {
  const c = await bucketApi();
  try {
    const take = await createBucketTake(c);
    const before = await inventoryFingerprint(c.db);
    const listed = await lines(c, take.id);
    assert.equal(listed.total, 2);
    const first = listed.items[0]!;
    assert.equal(first.bucket?.ownerCode, 'DEMO-SUPPLIER');
    assert.equal(first.bucket?.pieceWeightGrams, 300000);
    assert.equal(first.snapshot.packages, 2);
    const second = listed.items[1]!;
    await c
      .send('put', `/stocktakes/${take.id}/bucket-lines`, {
        ownerCode: first.bucket!.ownerCode,
        productCode: first.productCode,
        batchId: first.bucket!.batchId,
        grade: first.bucket!.grade,
        pieceWeightGrams: first.bucket!.pieceWeightGrams,
        pieces: 3,
        expectedRevision: first.revision,
      })
      .expect(200);
    // P17-S3：桶层明细同样支持未盘/差异筛选；整单统计不随筛选变化。
    const unrecordedLines = stocktakeLinesSchema.parse(
      (await c.web.get(`/api/v1/stocktakes/${take.id}/lines?filter=unrecorded`).expect(200)).body.data,
    );
    assert.equal(unrecordedLines.filteredTotal, 1);
    assert.equal(unrecordedLines.items[0]!.bucket?.pieceWeightGrams, 302500);
    const changedLines = stocktakeLinesSchema.parse(
      (await c.web.get(`/api/v1/stocktakes/${take.id}/lines?filter=changed`).expect(200)).body.data,
    );
    assert.equal(changedLines.filteredTotal, 1);
    assert.equal(changedLines.items[0]!.bucket?.pieceWeightGrams, 300000);
    const filteredHeader = await detail(c, take.id);
    assert.deepEqual(
      [
        filteredHeader.lineCount,
        filteredHeader.recordedCount,
        filteredHeader.unrecordedCount,
        filteredHeader.changedCount,
      ],
      [2, 1, 1, 1],
      '桶层筛选不改变整单统计',
    );
    await c
      .send('put', `/stocktakes/${take.id}/bucket-lines`, {
        ownerCode: second.bucket!.ownerCode,
        productCode: second.productCode,
        batchId: second.bucket!.batchId,
        grade: second.bucket!.grade,
        pieceWeightGrams: second.bucket!.pieceWeightGrams,
        pieces: 1,
        expectedRevision: second.revision,
      })
      .expect(200);
    assert.equal((await detail(c, take.id)).recordedCount, 2);
    const pre = await preview(c, take.id);
    assert.equal(pre.blockers.length, 0);
    assert.equal(pre.stocktake.changedCount, 2);
    // 预览后读数再保存（即使件数不变）使旧 token 失效；旧 token 回写零写入。
    const refreshed = await lines(c, take.id);
    const secondAgain = refreshed.items[1]!;
    await c
      .send('put', `/stocktakes/${take.id}/bucket-lines`, {
        ownerCode: secondAgain.bucket!.ownerCode,
        productCode: secondAgain.productCode,
        batchId: secondAgain.bucket!.batchId,
        grade: secondAgain.bucket!.grade,
        pieceWeightGrams: secondAgain.bucket!.pieceWeightGrams,
        pieces: secondAgain.actual!.packages,
        expectedRevision: secondAgain.revision,
      })
      .expect(200);
    await c
      .send('post', `/stocktakes/${take.id}/post`, {
        expectedToken: pre.token,
        reason: '桶层盘点回写',
        acknowledgeSnapshotBasis: false,
      })
      .expect(409);
    const fresh = await preview(c, take.id);
    assert.equal(fresh.blockers.length, 0);
    const postKey = randomUUID();
    const posted = stocktakeSchema.parse(
      (
        await c
          .send('post', `/stocktakes/${take.id}/post`, {
            expectedToken: fresh.token,
            reason: '桶层盘点回写',
            acknowledgeSnapshotBasis: false,
          }, postKey)
          .expect(200)
      ).body.data,
    );
    assert.equal(posted.status, 'completed');
    assert.equal(posted.operationId !== null, true);
    assert.deepEqual(await bucketPieces(c.db), [
      [300000, 3],
      [302500, 1],
    ]);
    const journal = await c.db.all(
      `SELECT owner_code,product_id,batch_id,grade,piece_weight_grams,pieces_delta,pieces_before,pieces_after,
        packages_delta,tonnes_delta,packages_before,packages_after,tonnes_before,tonnes_after,inventory_layer
       FROM stock_journal WHERE operation_id=? ORDER BY piece_weight_grams`,
      [posted.operationId],
    );
    assert.equal(journal.length, 2);
    assert.deepEqual(
      journal.map((row) => [
        row.inventory_layer,
        Number(row.piece_weight_grams),
        Number(row.pieces_before),
        Number(row.pieces_after),
        Number(row.pieces_delta),
      ]),
      [
        ['bucket', 300000, 2, 3, 1],
        ['bucket', 302500, 2, 1, -1],
      ],
    );
    for (const row of journal)
      assert.deepEqual(
        [
          String(row.packages_delta),
          String(row.tonnes_delta),
          String(row.packages_before),
          String(row.packages_after),
          String(row.tonnes_before),
          String(row.tonnes_after),
        ],
        ['0', '0.0000', '0', '0', '0.0000', '0.0000'],
      );
    // 聚合层/聚合流水完全不变，只有桶流水新增 2 行。
    const after = await inventoryFingerprint(c.db);
    assert.deepEqual(
      {
        stockRows: Number(after?.stockRows),
        stockPackages: Number(after?.stockPackages),
        stockTonnes: String(after?.stockTonnes),
        aggregateJournal: Number(after?.aggregateJournal),
        aggregateDelta: String(after?.aggregateDelta),
      },
      {
        stockRows: Number(before?.stockRows),
        stockPackages: Number(before?.stockPackages),
        stockTonnes: String(before?.stockTonnes),
        aggregateJournal: Number(before?.aggregateJournal),
        aggregateDelta: String(before?.aggregateDelta),
      },
    );
    assert.equal(Number(after?.bucketJournal), Number(before?.bucketJournal) + 2);
    // 重复回写同键同正文只返回原结果，不再写流水。
    await c
      .send('post', `/stocktakes/${take.id}/post`, {
        expectedToken: fresh.token,
        reason: '桶层盘点回写',
        acknowledgeSnapshotBasis: false,
      }, postKey)
      .expect(200);
    assert.equal(
      Number((await c.db.get("SELECT COUNT(*) AS n FROM stock_journal WHERE inventory_layer='bucket'"))?.n),
      Number(before?.bucketJournal) + 2,
    );
  } finally {
    await c.dispose();
  }
});

test('P3-3b2b1 桶层 422/409 零写入：缺桶、跨层、版本、漂移与作废', async () => {
  const c = await bucketApi();
  try {
    const take = await createBucketTake(c);
    const listed = await lines(c, take.id);
    const first = listed.items[0]!;
    const key = {
      ownerCode: first.bucket!.ownerCode,
      productCode: first.productCode,
      batchId: first.bucket!.batchId,
      grade: first.bucket!.grade,
      pieceWeightGrams: first.bucket!.pieceWeightGrams,
    };
    // 缺桶/跨层/版本错误，零写入。
    await c.send('put', `/stocktakes/${take.id}/bucket-lines`, { ...key, pieceWeightGrams: 999000, pieces: 1, expectedRevision: 0 }).expect(422);
    await c.send('put', `/stocktakes/${take.id}/bucket-lines`, { ...key, pieces: 1, expectedRevision: 99 }).expect(409);
    await c
      .send('put', `/stocktakes/${take.id}/lines/${first.productCode}`, {
        expectedRevision: 0,
        actual: { packages: 1, weightGrams: 300000 },
      })
      .expect(422);
    await c
      .send('post', `/stocktakes/${take.id}/discoveries`, {
        productCode: 'ACR-032',
        packages: 1,
        weightGrams: 300000,
        reason: '桶层不应支持发现行',
      })
      .expect(422);
    assert.equal(Number((await c.db.get('SELECT COUNT(*) AS n FROM stocktake_bucket_readings WHERE stocktake_id=? AND pieces IS NOT NULL', [take.id]))?.n), 0);
    // 录入后直接改桶制造漂移：预览阻断，回写零写入。
    await c.send('put', `/stocktakes/${take.id}/bucket-lines`, { ...key, pieces: 1, expectedRevision: 0 }).expect(200);
    const second = listed.items[1]!;
    await c
      .send('put', `/stocktakes/${take.id}/bucket-lines`, {
        ownerCode: second.bucket!.ownerCode,
        productCode: second.productCode,
        batchId: second.bucket!.batchId,
        grade: second.bucket!.grade,
        pieceWeightGrams: second.bucket!.pieceWeightGrams,
        pieces: 2,
        expectedRevision: 0,
      })
      .expect(200);
    await c.db.run(
      "UPDATE stock_buckets SET pieces=pieces+1 WHERE piece_weight_grams=300000 AND product_id=(SELECT id FROM master_products WHERE code='ACR-032')",
    );
    const drifted = await preview(c, take.id);
    assert.ok(drifted.blockers.some((item) => item.code === 'STOCKTAKE_STOCK_DRIFT'));
    const before = await inventoryFingerprint(c.db);
    await c
      .send('post', `/stocktakes/${take.id}/post`, {
        expectedToken: drifted.token,
        reason: '漂移回写',
        acknowledgeSnapshotBasis: false,
      })
      .expect(409);
    const after = await inventoryFingerprint(c.db);
    assert.equal(Number(after?.bucketJournal), Number(before?.bucketJournal));
    assert.equal(String(after?.bucketDelta), String(before?.bucketDelta));
    // 作废：不改库存/流水，释放窗口。
    const voided = await voidTake(c, take.id);
    assert.equal(voided.status, 'voided');
    assert.equal(await c.db.get('SELECT stocktake_id FROM stocktake_windows WHERE active_warehouse=?', ['DEMO-WH']), undefined);
    const afterVoid = await inventoryFingerprint(c.db);
    assert.equal(Number(afterVoid?.bucketJournal), Number(before?.bucketJournal));
    // 桶层不能导出。
    await c.web.get(`/api/v1/stocktakes/${take.id}/export?kind=result`).set('Origin', origin).expect(422);
  } finally {
    await c.dispose();
  }
});

test('P3-3b2b1 聚合层盘点与桶层并存：聚合单只盘聚合层，不再被实桶阻止', async () => {
  const c = await bucketApi();
  try {
    const bucketsBefore = await bucketPieces(c.db);
    const take = await createAggregateTake(c);
    assert.equal(take.inventoryLayer, 'aggregate');
    const listed = await lines(c, take.id);
    assert.ok(listed.items.every((item) => item.bucket === undefined));
    await c
      .send('put', `/stocktakes/${take.id}/bucket-lines`, {
        ownerCode: 'DEMO-SUPPLIER',
        productCode: 'ACR-032',
        batchId: null,
        grade: null,
        pieceWeightGrams: 300000,
        pieces: 1,
        expectedRevision: 0,
      })
      .expect(422);
    await c
      .send('put', `/stocktakes/${take.id}/lines/ACR-032`, {
        expectedRevision: 0,
        actual: { packages: 6, weightGrams: 1_800_000 },
      })
      .expect(200);
    const pre = await preview(c, take.id);
    await c
      .send('post', `/stocktakes/${take.id}/post`, {
        expectedToken: pre.token,
        reason: '聚合层盘点',
        acknowledgeSnapshotBasis: false,
      })
      .expect(200);
    assert.deepEqual(await bucketPieces(c.db), bucketsBefore);
  } finally {
    await c.dispose();
  }
});

test('P3-3b2b1 桶级调整：只调已有实桶件数，货主定位/原因/版本与聚合不变', async () => {
  const c = await bucketApi();
  try {
    const before = await inventoryFingerprint(c.db);
    const adjusted = (
      await c
        .send('post', '/stock/bucket-adjustments', {
          warehouseCode: 'DEMO-WH',
          ownerCode: 'DEMO-SUPPLIER',
          productCode: 'ACR-032',
          batchId: null,
          grade: null,
          pieceWeightGrams: 300000,
          piecesDelta: -1,
          expectedPieces: 2,
          reason: '实物核对后更正',
        })
        .expect(200)
    ).body.data as {
      operationId: string;
      operationType: string;
      beforePieces: number;
      afterPieces: number;
    };
    assert.equal(adjusted.operationType, 'stock.adjust');
    assert.equal(adjusted.beforePieces, 2);
    assert.equal(adjusted.afterPieces, 1);
    assert.deepEqual(await bucketPieces(c.db), [
      [300000, 1],
      [302500, 2],
    ]);
    const journal = await c.db.get(
      `SELECT inventory_layer,pieces_delta,pieces_before,pieces_after,packages_delta,tonnes_delta
       FROM stock_journal WHERE operation_id=?`,
      [adjusted.operationId],
    );
    assert.deepEqual(
      [
        journal?.inventory_layer,
        Number(journal?.pieces_delta),
        Number(journal?.pieces_before),
        Number(journal?.pieces_after),
        String(journal?.packages_delta),
        String(journal?.tonnes_delta),
      ],
      ['bucket', -1, 2, 1, '0', '0.0000'],
    );
    const after = await inventoryFingerprint(c.db);
    assert.equal(Number(after?.aggregateJournal), Number(before?.aggregateJournal));
    assert.equal(String(after?.aggregateDelta), String(before?.aggregateDelta));
    assert.equal(Number(after?.bucketJournal), Number(before?.bucketJournal) + 1);
    // 带批次/等级的桶按完整桶键调整，批号随结果返回。
    const product = (await c.db.get("SELECT id FROM master_products WHERE code='ACR-032'"))!;
    const batch = await createBatch(
      c.db,
      { ownerCode: 'DEMO-SUPPLIER', productId: String(product.id), batchNo: `B-B2B1-${randomUUID().slice(0, 6)}`, active: true },
      actor,
    );
    await c.db.run(
      `INSERT INTO stock_buckets(warehouse_code,owner_code,product_id,batch_id,grade,piece_weight_grams,pieces,created_at,updated_at)
       VALUES('DEMO-WH','DEMO-SUPPLIER',?,?, '甲',310000,1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`,
      [String(product.id), batch.id],
    );
    const batchAdjusted = (
      await c.send('post', '/stock/bucket-adjustments', {
        warehouseCode: 'DEMO-WH', ownerCode: 'DEMO-SUPPLIER', productCode: 'ACR-032',
        batchId: batch.id, grade: '甲', pieceWeightGrams: 310000, piecesDelta: 2, expectedPieces: 1, reason: '批次桶核对',
      }).expect(200)
    ).body.data as { batchNo: string; beforePieces: number; afterPieces: number };
    assert.equal(batchAdjusted.batchNo, batch.batchNo);
    assert.deepEqual(
      [batchAdjusted.beforePieces, batchAdjusted.afterPieces],
      [1, 3],
    );
    assert.deepEqual(
      await c.db.get(
        `SELECT batch_id,grade,pieces FROM stock_buckets WHERE batch_id=? AND grade='甲'`,
        [batch.id],
      ),
      { batch_id: batch.id, grade: '甲', pieces: 3 },
    );
    // 版本过期/负件数/零调整/缺桶/批次不存在/无批次带等级。
    await c.send('post', '/stock/bucket-adjustments', {
      warehouseCode: 'DEMO-WH', ownerCode: 'DEMO-SUPPLIER', productCode: 'ACR-032',
      batchId: null, grade: null, pieceWeightGrams: 300000, piecesDelta: 1, expectedPieces: 2, reason: '过期版本',
    }).expect(409);
    await c.send('post', '/stock/bucket-adjustments', {
      warehouseCode: 'DEMO-WH', ownerCode: 'DEMO-SUPPLIER', productCode: 'ACR-032',
      batchId: null, grade: null, pieceWeightGrams: 300000, piecesDelta: -9, expectedPieces: 1, reason: '负件数',
    }).expect(422);
    await c.send('post', '/stock/bucket-adjustments', {
      warehouseCode: 'DEMO-WH', ownerCode: 'DEMO-SUPPLIER', productCode: 'ACR-032',
      batchId: null, grade: null, pieceWeightGrams: 300000, piecesDelta: 0, expectedPieces: 1, reason: '零调整',
    }).expect(422);
    await c.send('post', '/stock/bucket-adjustments', {
      warehouseCode: 'DEMO-WH', ownerCode: 'DEMO-SUPPLIER', productCode: 'ACR-032',
      batchId: null, grade: null, pieceWeightGrams: 999000, piecesDelta: 1, expectedPieces: 0, reason: '缺桶',
    }).expect(422);
    await c.send('post', '/stock/bucket-adjustments', {
      warehouseCode: 'DEMO-WH', ownerCode: 'DEMO-SUPPLIER', productCode: 'ACR-032',
      batchId: randomUUID(), grade: null, pieceWeightGrams: 300000, piecesDelta: 1, expectedPieces: 1, reason: '批次不存在',
    }).expect(422);
    await c.send('post', '/stock/bucket-adjustments', {
      warehouseCode: 'DEMO-WH', ownerCode: 'DEMO-SUPPLIER', productCode: 'ACR-032',
      batchId: null, grade: '合格品', pieceWeightGrams: 300000, piecesDelta: 1, expectedPieces: 1, reason: '无批次带等级',
    }).expect(422);
    // 盘点窗口内调整 409。
    const take = await createBucketTake(c);
    await c.send('post', '/stock/bucket-adjustments', {
      warehouseCode: 'DEMO-WH', ownerCode: 'DEMO-SUPPLIER', productCode: 'ACR-032',
      batchId: null, grade: null, pieceWeightGrams: 300000, piecesDelta: 1, expectedPieces: 1, reason: '窗口内调整',
    }).expect(409);
    await voidTake(c, take.id);
  } finally {
    await c.dispose();
  }
});

test('P3-3b2b1 桶层范围：无实桶 422、指定商品只快照该商品', async () => {
  const empty = await fixture();
  try {
    const web = request.agent(empty.app);
    await web
      .post('/api/v1/auth/login')
      .send({ username: 'owner', password: 'test-only-password', channel: 'web' })
      .expect(200);
    await web
      .post('/api/v1/stocktakes')
      .set('Origin', origin)
      .set('Idempotency-Key', randomUUID())
      .send({ warehouseCode: 'DEMO-WH', inventoryLayer: 'bucket' })
      .expect(422);
  } finally {
    await empty.dispose();
  }
  const c = await bucketApi();
  try {
    await c
      .send('post', '/stocktakes', { warehouseCode: 'DEMO-WH', inventoryLayer: 'bucket', productCodes: ['NOPE'] })
      .expect(409);
    const take = await createBucketTake(c, ['ACR-032']);
    assert.equal(take.lineCount, 2);
    assert.equal(take.snapshotPackages, 4);
    await voidTake(c, take.id);
  } finally {
    await c.dispose();
  }
});
