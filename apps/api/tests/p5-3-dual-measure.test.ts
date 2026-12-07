import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { fixture, actor } from './fixture.ts';
import { createMasterItem } from '../src/features/master-data/service.ts';
import { createInbound } from '../src/features/inbound/create.ts';
import { confirmInbound } from '../src/features/inbound/confirm.ts';
import { createApp } from '../src/app.ts';

const owner = 'DEMO-SUPPLIER';
const origin = 'http://127.0.0.1:5173';

test('P5-3 同货主同商品双计量：包吨写聚合层、件重写桶层，layer=all 合计且不互折', async () => {
  const { db, dispose } = await fixture();
  try {
    const product = await createMasterItem(
      db,
      'products',
      { name: '双计量分层样本', model: 'P5-3-DUAL', ownerCode: owner },
      actor,
    );
    const productId = product.id!;
    // 第一批：20 包 / 6.1000 吨（包吨）。
    const first = await createInbound(
      db,
      {
        ownerCode: owner,
        warehouseCode: 'DEMO-WH',
        billType: 'purchase',
        lines: [{ productCode: product.code, packages: 20, weightGrams: 6_100_000, measureMode: 'package_tonne' }],
      } as never,
      randomUUID(),
      actor,
    );
    await confirmInbound(db, first.id, randomUUID(), actor);
    const aggregateAfterFirst = await db.get(
      `SELECT packages,weight_tonnes FROM stock_aggregate WHERE owner_code=? AND product_code=?`,
      [owner, product.code],
    );
    assert.equal(Number(aggregateAfterFirst?.packages), 20);
    assert.equal(String(aggregateAfterFirst?.weight_tonnes), '6.1000');
    assert.equal(
      Number(
        (await db.get('SELECT COUNT(*) AS n FROM stock_buckets WHERE owner_code=? AND product_id=?', [
          owner,
          productId,
        ]))?.n,
      ),
      0,
    );

    // 第二批：305.5×2 + 306.0×1（件重）→ 桶层 3 件 / 0.9170 吨。
    const second = await createInbound(
      db,
      {
        ownerCode: owner,
        warehouseCode: 'DEMO-WH',
        billType: 'purchase',
        lines: [
          {
            productCode: product.code,
            packages: 3,
            weightGrams: 917_000,
            measureMode: 'piece_weight',
            pieceWeightsGrams: [305500, 305500, 306000],
          },
        ],
      } as never,
      randomUUID(),
      actor,
    );
    await confirmInbound(db, second.id, randomUUID(), actor);

    const aggregate = await db.get(
      `SELECT packages,weight_tonnes FROM stock_aggregate WHERE owner_code=? AND product_code=?`,
      [owner, product.code],
    );
    assert.equal(Number(aggregate?.packages), 20);
    assert.equal(String(aggregate?.weight_tonnes), '6.1000');
    const buckets = await db.all(
      `SELECT piece_weight_grams,pieces FROM stock_buckets WHERE owner_code=? AND product_id=?
      ORDER BY piece_weight_grams`,
      [owner, productId],
    );
    assert.equal(buckets.length, 2);
    assert.deepEqual(
      buckets.map((row) => [Number(row.piece_weight_grams), Number(row.pieces)]),
      [
        [305500, 2],
        [306000, 1],
      ],
    );
    // 045 口径：聚合流水的 product_id 为空（按 product_code 定位），桶流水的 product_id 非空。
    assert.ok(
      await db.get(
        "SELECT 1 AS hit FROM stock_journal WHERE owner_code=? AND product_code=? AND inventory_layer='aggregate' LIMIT 1",
        [owner, product.code],
      ),
    );
    assert.ok(
      await db.get(
        "SELECT 1 AS hit FROM stock_journal WHERE owner_code=? AND product_id=? AND inventory_layer='bucket' LIMIT 1",
        [owner, productId],
      ),
    );

    const app = createApp(db, [origin], true);
    const web = request.agent(app);
    await web
      .post('/api/v1/auth/login')
      .send({ username: 'owner', password: 'test-only-password', channel: 'web' })
      .expect(200);
    const all = await web
      .get('/api/v1/web/lists/stock')
      .query({ scope: 'inventory', owner, product: product.code, layer: 'all' })
      .expect(200);
    const row = all.body.data.items.find((item: { productCode: string }) => item.productCode === product.code);
    assert.ok(row, '库存列表应包含该商品');
    assert.deepEqual(row.layers.aggregate.onHand, { packages: 20, weightGrams: 6_100_000 });
    assert.deepEqual(row.layers.bucket.onHand, { pieces: 3, weightGrams: 917_000 });
    assert.deepEqual(row.total, { packages: 23, weightGrams: 7_017_000 });
    const aggregateOnly = await web
      .get('/api/v1/web/lists/stock')
      .query({ scope: 'inventory', owner, product: product.code, layer: 'aggregate' })
      .expect(200);
    const aggregateRow = aggregateOnly.body.data.items.find(
      (item: { productCode: string }) => item.productCode === product.code,
    );
    assert.deepEqual(aggregateRow.layers.aggregate.onHand, { packages: 20, weightGrams: 6_100_000 });
    assert.deepEqual(aggregateRow.bucket, { pieces: 0, weightGrams: 0 });
    assert.deepEqual(aggregateRow.packages, 20);
    const bucketOnly = await web
      .get('/api/v1/web/lists/stock')
      .query({ scope: 'inventory', owner, product: product.code, layer: 'bucket' })
      .expect(200);
    const bucketRow = bucketOnly.body.data.items.find(
      (item: { productCode: string }) => item.productCode === product.code,
    );
    assert.deepEqual(bucketRow.layers.aggregate.onHand, { packages: 0, weightGrams: 0 });
    assert.deepEqual(bucketRow.layers.bucket.onHand, { pieces: 3, weightGrams: 917_000 });
    assert.deepEqual(bucketRow.total, { packages: 3, weightGrams: 917_000 });
    assert.deepEqual(bucketOnly.body.data.subtotal, { packages: 0, weightGrams: 0 });
    // 仅聚合层的商品不出现在桶层列表。
    const aggregateOnlyProduct = await web
      .get('/api/v1/web/lists/stock')
      .query({ scope: 'inventory', owner, product: 'ACR-032', layer: 'bucket' })
      .expect(200);
    assert.equal(aggregateOnlyProduct.body.data.items.length, 0);
    console.log(
      `P53_DUAL_MEASURE aggregate=20/6.1000 bucket=3/0.9170 total=23/7.0170 product=${productId}`,
    );
  } finally {
    await dispose();
  }
});
