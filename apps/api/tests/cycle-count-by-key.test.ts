import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { actor, fixture } from './fixture.ts';
import { numberingFixture } from './numbering-fixture.ts';
import { createCycleCount } from '../src/features/cycle-count/create.ts';
import { cycleCountLineByKey, cycleCountLines } from '../src/features/cycle-count/read-model.ts';
import { saveCycleBucketReading, saveCycleReading } from '../src/features/cycle-count/readings.ts';

const today = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Shanghai',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
}).format(new Date());

test('P6-4 by-key：聚合层按货主+商品完整行身份取行，刷新版本且不改保存语义', async () => {
  const context = await numberingFixture();
  try {
    await context.db.run("UPDATE stock_aggregate SET rough_area='A区' WHERE product_code='ACR-032' AND source_del_flag=0");
    const created = await createCycleCount(
      context.db,
      { warehouseCode: 'DEMO-WH', cycleType: 'monthly', scopeKind: 'area', scopeArea: 'A区', businessDate: today },
      randomUUID(),
      actor,
    );
    const line = (await cycleCountLines(context.db, created.id, { page: 1, pageSize: 20, keyword: '' })).items[0]!;
    const byKey = await cycleCountLineByKey(context.db, created.id, {
      ownerCode: line.ownerCode,
      productCode: line.productCode,
    });
    assert.deepEqual(byKey.snapshot, line.snapshot);
    assert.equal(byKey.actual, null);
    assert.equal(byKey.revision, 0);
    assert.equal(byKey.bucket, undefined, '聚合层行不返回桶键');

    const http = await context.web
      .get(`/api/v1/cycle-counts/${created.id}/lines/by-key`)
      .query({ ownerCode: line.ownerCode, productCode: line.productCode })
      .expect(200);
    assert.deepEqual(http.body.data, byKey);

    const mismatch = await context.web
      .get(`/api/v1/cycle-counts/${created.id}/lines/by-key`)
      .query({ ownerCode: line.ownerCode, productCode: line.productCode, pieceWeightGrams: 302500 })
      .expect(422);
    assert.equal(mismatch.body.code, 'CYCLE_COUNT_LAYER_MISMATCH');

    const missing = await context.web
      .get(`/api/v1/cycle-counts/${created.id}/lines/by-key`)
      .query({ ownerCode: line.ownerCode, productCode: 'ACR-NOT-IN-SCOPE' })
      .expect(422);
    assert.equal(missing.body.code, 'CYCLE_COUNT_LINE_MISSING');
    assert.match(missing.body.message, /不在本次抽盘范围/);

    const notFound = await context.web
      .get(`/api/v1/cycle-counts/${randomUUID()}/lines/by-key`)
      .query({ ownerCode: line.ownerCode, productCode: line.productCode })
      .expect(404);
    assert.equal(notFound.body.code, 'CYCLE_COUNT_NOT_FOUND');

    await context.web
      .get(`/api/v1/cycle-counts/${created.id}/lines/by-key`)
      .query({ ownerCode: line.ownerCode, productCode: line.productCode, unknown: '1' })
      .expect(422);

    await saveCycleReading(context.db, {
      id: created.id,
      input: {
        ownerCode: line.ownerCode,
        productCode: line.productCode,
        actual: { packages: 5, weightGrams: 1_500_000 },
        expectedRevision: 0,
      },
      key: randomUUID(),
      actor,
    });
    const refreshed = await cycleCountLineByKey(context.db, created.id, {
      ownerCode: line.ownerCode,
      productCode: line.productCode,
    });
    assert.equal(refreshed.revision, 1, '刷新后拿到最新版本');
    assert.deepEqual(refreshed.actual, { packages: 5, weightGrams: 1_500_000 });
    assert.equal(refreshed.packagesDelta, -1);
    console.log('P64_BY_KEY aggregate: identity=pass revision=pass layer_mismatch=422 missing=422 not_found=404');
  } finally {
    await context.dispose();
  }
});

test('P6-4 by-key：件重桶层按完整桶键取行；缺件重 422；不在快照 422', async () => {
  const { db, dispose } = await fixture();
  try {
    const product = (await db.get("SELECT id FROM master_products WHERE code='ACR-032'"))!;
    await db.run(
      `INSERT INTO stock_buckets(warehouse_code,owner_code,product_id,batch_id,grade,piece_weight_grams,pieces,is_shadow,
        rough_area,created_at,updated_at)
       VALUES('DEMO-WH','DEMO-SUPPLIER',?,NULL,NULL,305500,2,0,NULL,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`,
      [String(product.id)],
    );
    const created = await createCycleCount(
      db,
      {
        warehouseCode: 'DEMO-WH',
        inventoryLayer: 'bucket',
        cycleType: 'monthly',
        scopeKind: 'products',
        productCodes: ['ACR-032'],
        businessDate: today,
      },
      randomUUID(),
      actor,
    );
    const byKey = await cycleCountLineByKey(db, created.id, {
      ownerCode: 'DEMO-SUPPLIER',
      productCode: 'ACR-032',
      pieceWeightGrams: 305500,
    });
    assert.equal(byKey.bucket?.pieceWeightGrams, 305500);
    assert.equal(byKey.bucket?.batchId, null);
    assert.equal(byKey.bucket?.grade, null);
    assert.deepEqual(byKey.snapshot, { packages: 2, weightGrams: 611_000 });
    assert.equal(byKey.revision, 0);

    await assert.rejects(
      cycleCountLineByKey(db, created.id, { ownerCode: 'DEMO-SUPPLIER', productCode: 'ACR-032' }),
    /请在这张循环盘点单中选中要清点的商品，核对批号、等级和单件重量/,
    );
    await assert.rejects(
      cycleCountLineByKey(db, created.id, {
        ownerCode: 'DEMO-SUPPLIER',
        productCode: 'ACR-032',
        pieceWeightGrams: 999900,
      }),
      /不在本次抽盘范围/,
    );

    await saveCycleBucketReading(db, {
      id: created.id,
      input: {
        ownerCode: 'DEMO-SUPPLIER',
        productCode: 'ACR-032',
        batchId: null,
        grade: null,
        pieceWeightGrams: 305500,
        pieces: 3,
        expectedRevision: 0,
      },
      key: randomUUID(),
      actor,
    });
    const refreshed = await cycleCountLineByKey(db, created.id, {
      ownerCode: 'DEMO-SUPPLIER',
      productCode: 'ACR-032',
      pieceWeightGrams: 305500,
    });
    assert.equal(refreshed.revision, 1);
    assert.deepEqual(refreshed.actual, { packages: 3, weightGrams: 916_500 });
    console.log('P64_BY_KEY bucket: identity=pass revision=pass missing_key=422 line_missing=422');
  } finally {
    await dispose();
  }
});

test('P6-4 by-key：048 旧库 409 SCHEMA_NOT_MIGRATED，不 500', async () => {
  const context = await fixture('048_master_import_jobs');
  try {
    await assert.rejects(
      cycleCountLineByKey(context.db, randomUUID(), { ownerCode: 'DEMO-SUPPLIER', productCode: 'ACR-032' }),
    /当前系统还需完成升级后才能使用循环盘点功能/,
    );
    console.log('P64_BY_KEY old_db=409 fail_closed');
  } finally {
    await context.dispose();
  }
});
