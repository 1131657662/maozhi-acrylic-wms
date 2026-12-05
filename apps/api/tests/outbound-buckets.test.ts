import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { detailSchema, shipmentListSchema, type CorrectionSummary, type Detail } from '@wms/contracts';
import { actor, fixture } from './fixture.ts';
import { businessFingerprint } from './lifecycle-fixture.ts';
import { createInbound } from '../src/features/inbound/create.ts';
import { confirmInbound } from '../src/features/inbound/confirm.ts';
import { createBatch } from '../src/features/batches/service.ts';
import type { Database } from '../src/db/mysql.ts';
import { assertPriorCorrectionEvidence } from '../src/features/corrections/evidence.ts';

const origin = 'http://127.0.0.1:5173';
const version = (order: Detail) => ({ revision: order.revision, digest: order.digest });

async function seedBuckets(db: Database) {
  const receipt = await createInbound(
    db,
    {
      receiptNo: `IN-B2A-${randomUUID().slice(0, 8)}`,
      supplierCode: 'DEMO-SUPPLIER',
      warehouseCode: 'DEMO-WH',
      lines: [
        {
          productCode: 'ACR-032',
          packages: 4,
          weightGrams: 1205000,
          measureMode: 'piece_weight',
          pieceWeightsGrams: [300000, 300000, 302500, 302500],
        },
      ],
    },
    randomUUID(),
    actor,
  );
  await confirmInbound(db, receipt.id, randomUUID(), actor);
}

async function bucketFixture(through?: string) {
  const c = await fixture(through);
  await seedBuckets(c.db);
  const web = request.agent(c.app);
  await web
    .post('/api/v1/auth/login')
    .send({ username: 'owner', password: 'test-only-password', channel: 'web' })
    .expect(200);
  const send = (path: string, input: object, key = randomUUID()) =>
    web.post(`/api/v1${path}`).set('Origin', origin).set('Idempotency-Key', key).send(input);
  const create = async (lines: object[]) =>
    detailSchema.parse(
      (
        await send('/outbound', {
          customerCode: 'DEMO-CUST-1',
          ownerCode: 'DEMO-SUPPLIER',
          warehouseCode: 'DEMO-WH',
          vehicleNo: '桶实发验收',
          lines,
        }).expect(200)
      ).body.data,
    );
  const current = async (id: string) =>
    detailSchema.parse((await web.get(`/api/v1/outbound/${id}`).expect(200)).body.data);
  const records = async (id: string) =>
    shipmentListSchema.parse((await web.get(`/api/v1/outbound/${id}/shipments`).expect(200)).body.data);
  const ship = (id: string, body: object) => send(`/outbound/${id}/shipments`, body);
  return { ...c, web, send, create, current, records, ship };
}

const pieceLine = {
  productCode: 'ACR-032',
  plannedPackages: 2,
  plannedWeightGrams: 602500,
  measureMode: 'piece_weight' as const,
};

async function bucketPieces(db: Database) {
  return (
    await db.all(
      `SELECT piece_weight_grams AS grams,pieces FROM stock_buckets
      WHERE product_id=(SELECT id FROM master_products WHERE code='ACR-032') AND is_shadow=0
      ORDER BY piece_weight_grams`,
    )
  ).map((row) => [Number(row.grams), Number(row.pieces)]);
}

function bucketBody(order: Detail, buckets: Array<{ grams: number; pieces: number }>, overageReason?: string) {
  return {
    ...version(order),
    lines: order.lines.map((line) => ({
      lineId: line.id,
      actualPackages: buckets.reduce((sum, bucket) => sum + bucket.pieces, 0),
      actualWeightGrams: buckets.reduce((sum, bucket) => sum + bucket.pieces * bucket.grams, 0),
      ...(overageReason ? { overageReason } : {}),
      buckets: buckets.map((bucket) => ({
        batchId: null,
        grade: null,
        pieceWeightGrams: bucket.grams,
        pieces: bucket.pieces,
      })),
    })),
  };
}

async function preview(c: Awaited<ReturnType<typeof bucketFixture>>, id: string) {
  return c.web.get(`/api/v1/outbound/${id}/lifecycle`).set('Origin', origin).expect(200);
}

test('P3-3b2a 确认按桶扣减：桶流水/发货桶明细/聚合层不变', async () => {
  const c = await bucketFixture();
  try {
    const order = await c.create([pieceLine]);
    const aggregateBefore = await c.db.get("SELECT packages,weight_tonnes FROM stock_aggregate WHERE product_code='ACR-032'");
    const confirmed = detailSchema.parse(
      (
        await c
          .ship(
            order.id,
            bucketBody(order, [
              { grams: 300000, pieces: 1 },
              { grams: 302500, pieces: 1 },
            ]),
          )
          .expect(200)
      ).body.data,
    );
    assert.equal(confirmed.status, 'confirmed');
    assert.deepEqual(await bucketPieces(c.db), [
      [300000, 1],
      [302500, 1],
    ]);
    const journal = await c.db.all(
      `SELECT inventory_layer,product_id,piece_weight_grams,pieces_delta,pieces_before,pieces_after,
        packages_delta,tonnes_delta,order_id,source_line_id
      FROM stock_journal WHERE order_id=? ORDER BY piece_weight_grams`,
      [order.id],
    );
    assert.equal(journal.length, 2);
    assert.ok(journal.every((row) => row.inventory_layer === 'bucket' && row.product_id != null));
    assert.ok(journal.every((row) => row.source_line_id === order.lines[0]!.id));
    assert.ok(journal.every((row) => Number(row.packages_delta) === 0 && String(row.tonnes_delta) === '0.0000'));
    assert.deepEqual(
      journal.map((row) => [Number(row.piece_weight_grams), Number(row.pieces_delta), Number(row.pieces_after)]),
      [
        [300000, -1, 1],
        [302500, -1, 1],
      ],
    );
    assert.deepEqual(
      await c.db.get("SELECT packages,weight_tonnes FROM stock_aggregate WHERE product_code='ACR-032'"),
      aggregateBefore,
    );
    const line = (await c.records(order.id)).items[0]!.lines[0]!;
    assert.equal(line.measureMode, 'piece_weight');
    assert.deepEqual(
      line.buckets.map((bucket) => [bucket.pieceWeightGrams, bucket.pieces, bucket.effectivePieces]),
      [
        [300000, 1, 1],
        [302500, 1, 1],
      ],
    );
    console.log('P3B2A_CONFIRM buckets=2 journal=bucket aggregate=unchanged shipment.buckets=2');
  } finally {
    await c.dispose();
  }
});

test('P3-3b2a 确认校验：缺桶/数量不符/件数不足/缺桶行 422/409 且零写入', async () => {
  const c = await bucketFixture();
  try {
    const order = await c.create([pieceLine]);
    const before = await businessFingerprint(c.db);
    const missing = await c.ship(order.id, {
      ...version(order),
      lines: [{ lineId: order.lines[0]!.id, actualPackages: 2, actualWeightGrams: 602500 }],
    });
    assert.equal(missing.status, 422);
    assert.equal(missing.body.code, 'BUCKET_REQUIRED');
    const mismatch = await c.ship(order.id, {
      ...version(order),
      lines: [
        {
          lineId: order.lines[0]!.id,
          actualPackages: 2,
          actualWeightGrams: 602500,
          buckets: [{ batchId: null, grade: null, pieceWeightGrams: 300000, pieces: 1 }],
        },
      ],
    });
    assert.equal(mismatch.status, 422);
    assert.equal(mismatch.body.code, 'BUCKET_QUANTITY_MISMATCH');
    const insufficient = await c.ship(
      order.id,
      bucketBody(order, [{ grams: 300000, pieces: 3 }], '超发验收：桶件数不足'),
    );
    assert.equal(insufficient.status, 409);
    assert.equal(insufficient.body.code, 'INSUFFICIENT_BUCKET_STOCK');
    const missingBucket = await c.ship(order.id, bucketBody(order, [{ grams: 305000, pieces: 1 }]));
    assert.equal(missingBucket.status, 409);
    assert.equal(missingBucket.body.code, 'BUCKET_ROW_MISSING');
    assert.deepEqual(await businessFingerprint(c.db), before);
    assert.deepEqual(await bucketPieces(c.db), [
      [300000, 2],
      [302500, 2],
    ]);
    console.log('P3B2A_CONFIRM_GUARDS missing=422 mismatch=422 insufficient=409 missing_bucket=409 zero_write=true');
  } finally {
    await c.dispose();
  }
});

test('P3-3b2a 按包/吨行不接受桶；可用量只读实桶', async () => {
  const c = await bucketFixture();
  try {
    const order = await c.create([
      { productCode: 'ACR-032', plannedPackages: 1, plannedWeightGrams: 300000 },
      pieceLine,
    ]);
    const options = await c.web.get(`/api/v1/outbound/${order.id}/bucket-options`).set('Origin', origin).expect(200);
    assert.equal(options.body.data.lines[0]!.buckets.length, 0);
    assert.deepEqual(
      options.body.data.lines[1]!.buckets.map((bucket: { pieceWeightGrams: number; pieces: number }) => [
        bucket.pieceWeightGrams,
        bucket.pieces,
      ]),
      [
        [300000, 2],
        [302500, 2],
      ],
    );
    assert.ok(
      options.body.data.lines[1]!.buckets.every(
        (bucket: { id?: unknown }) => typeof bucket.id === 'string' && bucket.id.length > 0,
      ),
      'F5: 每个候选桶必须返回稳定的 id',
    );
    const before = await businessFingerprint(c.db);
    const invalid = await c.ship(order.id, {
      ...version(order),
      lines: order.lines.map((line, index) => ({
        lineId: line.id,
        actualPackages: index === 0 ? 1 : 0,
        actualWeightGrams: index === 0 ? 300000 : 0,
        ...(index === 0 ? { buckets: [{ batchId: null, grade: null, pieceWeightGrams: 300000, pieces: 1 }] } : {}),
      })),
    });
    assert.equal(invalid.status, 422);
    assert.equal(invalid.body.code, 'BUCKET_NOT_ALLOWED');
    assert.deepEqual(await businessFingerprint(c.db), before);
    console.log('P3B2A_OPTIONS aggregate_line=0 piece_line=2 package_with_buckets=422');
  } finally {
    await c.dispose();
  }
});

test('P3-3b2a 撤销按原桶键回补，聚合层不变', async () => {
  const c = await bucketFixture();
  try {
    const order = await c.create([pieceLine]);
    await c
      .ship(
        order.id,
        bucketBody(order, [
          { grams: 300000, pieces: 1 },
          { grams: 302500, pieces: 1 },
        ]),
      )
      .expect(200);
    const aggregateBefore = await c.db.get("SELECT packages,weight_tonnes FROM stock_aggregate WHERE product_code='ACR-032'");
    const p = await preview(c, order.id);
    assert.equal(p.body.data.allowed, true);
    assert.deepEqual(
      p.body.data.lines.map((line: { layer: string; piecesDelta: number; pieceWeightGrams: number }) => [
        line.layer,
        line.piecesDelta,
        line.pieceWeightGrams,
      ]),
      [
        ['bucket', 1, 300000],
        ['bucket', 1, 302500],
      ],
    );
    await c
      .send(`/outbound/${order.id}/reverse`, { reason: '桶实发回退验收', expectedToken: p.body.data.token })
      .expect(200);
    assert.deepEqual(await bucketPieces(c.db), [
      [300000, 2],
      [302500, 2],
    ]);
    const reverse = await c.db.all(
      `SELECT piece_weight_grams AS grams,pieces_delta,pieces_before,pieces_after
      FROM stock_journal WHERE order_id=? AND inventory_layer='bucket' AND operation_id IN
        (SELECT id FROM inventory_operations WHERE operation_type='outbound.reverse' AND target_id=?)
      ORDER BY piece_weight_grams`,
      [order.id, order.id],
    );
    assert.deepEqual(
      reverse.map((row) => [
        Number(row.grams),
        Number(row.pieces_delta),
        Number(row.pieces_before),
        Number(row.pieces_after),
      ]),
      [
        [300000, 1, 1, 2],
        [302500, 1, 1, 2],
      ],
    );
    assert.deepEqual(
      await c.db.get("SELECT packages,weight_tonnes FROM stock_aggregate WHERE product_code='ACR-032'"),
      aggregateBefore,
    );
    assert.equal((await c.current(order.id)).status, 'cancelled');
    console.log('P3B2A_REVERSE bucket_keys=original back=2/2 aggregate=unchanged status=cancelled');
  } finally {
    await c.dispose();
  }
});

test('P3-3b2a 更正按原桶键调整件数并写 046 证据', async () => {
  const c = await bucketFixture();
  try {
    const order = await c.create([pieceLine]);
    await c
      .ship(
        order.id,
        bucketBody(order, [
          { grams: 300000, pieces: 1 },
          { grams: 302500, pieces: 1 },
        ]),
      )
      .expect(200);
    const current = await c.current(order.id);
    const line = (await c.records(order.id)).items[0]!.lines[0]!;
    const before = await businessFingerprint(c.db);
    const invalid = await c.send(`/outbound/${order.id}/corrections`, {
      expectedCorrectionRevision: current.corrections!.revision,
      previousCorrectionId: current.corrections!.latest?.id ?? null,
      reason: '换桶应拒绝',
      lines: [
        {
          originalLineId: line.lineId,
          shipmentLineId: line.shipmentLineId,
          packages: 1,
          weightGrams: 305000,
          buckets: [{ batchId: null, grade: null, pieceWeightGrams: 305000, pieces: 1 }],
        },
      ],
    });
    assert.equal(invalid.status, 422);
    assert.equal(invalid.body.code, 'CORRECTION_BUCKET_INVALID');
    assert.deepEqual(await businessFingerprint(c.db), before);
    const corrected = await c.send(`/outbound/${order.id}/corrections`, {
      expectedCorrectionRevision: current.corrections!.revision,
      previousCorrectionId: current.corrections!.latest?.id ?? null,
      reason: '发错一件，按原桶键更正',
      lines: [
        {
          originalLineId: line.lineId,
          shipmentLineId: line.shipmentLineId,
          packages: 1,
          weightGrams: 300000,
          buckets: [
            { batchId: null, grade: null, pieceWeightGrams: 300000, pieces: 1 },
            { batchId: null, grade: null, pieceWeightGrams: 302500, pieces: 0 },
          ],
        },
      ],
    });
    assert.equal(corrected.status, 200);
    assert.equal(corrected.body.data.lines[0]!.measureMode, 'piece_weight');
    assert.deepEqual(
      corrected.body.data.lines[0]!.buckets.map((bucket: { pieceWeightGrams: number; delta: { packages: number } }) => [
        bucket.pieceWeightGrams,
        bucket.delta.packages,
      ]),
      [[302500, -1]],
    );
    assert.deepEqual(await bucketPieces(c.db), [
      [300000, 1],
      [302500, 2],
    ]);
    const evidence = await c.db.all(
      `SELECT piece_weight_grams AS grams,pieces_before,pieces_after,pieces_delta
      FROM document_correction_bucket_lines ORDER BY piece_weight_grams`,
    );
    assert.deepEqual(
      evidence.map((row) => [
        Number(row.grams),
        Number(row.pieces_before),
        Number(row.pieces_after),
        Number(row.pieces_delta),
      ]),
      [[302500, 1, 0, -1]],
    );
    const journal = await c.db.all(
      `SELECT pieces_delta,packages_delta,order_id,correction_id
      FROM stock_journal WHERE correction_id IS NOT NULL AND inventory_layer='bucket'`,
    );
    assert.equal(journal.length, 1);
    assert.equal(Number(journal[0]!.pieces_delta), 1);
    assert.equal(Number(journal[0]!.packages_delta), 0);
    assert.equal(journal[0]!.order_id, null);
    const updated = await c.current(order.id);
    assert.equal(updated.corrections!.effective.packages, 1);
    assert.equal(updated.corrections!.effective.weightGrams, 300000);
    const records = await c.records(order.id);
    assert.equal(records.items[0]!.lines[0]!.effectivePackages, 1);
    assert.equal(records.remainingPackages, 1);
    console.log('P3B2A_CORRECTION bucket=302500 1->0 evidence=1 journal=+1 aggregate_delta=0 effective=1');
  } finally {
    await c.dispose();
  }
});

test('P3-3b2a 混合层单据：聚合行与桶行同时反向，聚合层不串层', async () => {
  const c = await bucketFixture();
  try {
    const order = await c.create([
      { productCode: 'ACR-032', plannedPackages: 1, plannedWeightGrams: 300000 },
      pieceLine,
    ]);
    const aggregateBefore = await c.db.get("SELECT packages,weight_tonnes FROM stock_aggregate WHERE product_code='ACR-032'");
    await c
      .ship(order.id, {
        ...version(order),
        lines: [
          { lineId: order.lines[0]!.id, actualPackages: 1, actualWeightGrams: 300000 },
          {
            lineId: order.lines[1]!.id,
            actualPackages: 2,
            actualWeightGrams: 602500,
            buckets: [
              { batchId: null, grade: null, pieceWeightGrams: 300000, pieces: 1 },
              { batchId: null, grade: null, pieceWeightGrams: 302500, pieces: 1 },
            ],
          },
        ],
      })
      .expect(200);
    assert.deepEqual(await c.db.get("SELECT packages,weight_tonnes FROM stock_aggregate WHERE product_code='ACR-032'"), {
      packages: Number(aggregateBefore!.packages) - 1,
      weight_tonnes: '1.5000',
    });
    const p = await preview(c, order.id);
    assert.equal(p.body.data.allowed, true);
    assert.deepEqual(p.body.data.lines.map((line: { layer: string }) => line.layer).sort(), [
      'aggregate',
      'bucket',
      'bucket',
    ]);
    await c
      .send(`/outbound/${order.id}/reverse`, { reason: '混合层回退验收', expectedToken: p.body.data.token })
      .expect(200);
    assert.deepEqual(
      await c.db.get("SELECT packages,weight_tonnes FROM stock_aggregate WHERE product_code='ACR-032'"),
      aggregateBefore,
    );
    assert.deepEqual(await bucketPieces(c.db), [
      [300000, 2],
      [302500, 2],
    ]);
    console.log('P3B2A_MIXED aggregate=-1 bucket=-1/-1 reverse=both restored=true');
  } finally {
    await c.dispose();
  }
});

test('P3-3b2a 连续更正链 + 撤销：净额回到原桶件数', async () => {
  const c = await bucketFixture();
  try {
    const order = await c.create([pieceLine]);
    await c
      .ship(
        order.id,
        bucketBody(order, [
          { grams: 300000, pieces: 1 },
          { grams: 302500, pieces: 1 },
        ]),
      )
      .expect(200);
    const first = await c.current(order.id);
    const shipmentLine = (await c.records(order.id)).items[0]!.lines[0]!;
    const correct = (
      revision: number,
      latest: string | null,
      buckets: Array<{ grams: number; pieces: number }>,
      packages: number,
      grams: number,
    ) =>
      c.send(`/outbound/${order.id}/corrections`, {
        expectedCorrectionRevision: revision,
        previousCorrectionId: latest,
        reason: '连续更正验收',
        lines: [
          {
            originalLineId: shipmentLine.lineId,
            shipmentLineId: shipmentLine.shipmentLineId,
            packages,
            weightGrams: grams,
            buckets: buckets.map((bucket) => ({
              batchId: null,
              grade: null,
              pieceWeightGrams: bucket.grams,
              pieces: bucket.pieces,
            })),
          },
        ],
      });
    const one = await correct(
      first.corrections!.revision,
      first.corrections!.latest?.id ?? null,
      [
        { grams: 300000, pieces: 0 },
        { grams: 302500, pieces: 1 },
      ],
      1,
      302500,
    );
    assert.equal(one.status, 200);
    const second = await correct(
      one.body.data.revision,
      one.body.data.id,
      [
        { grams: 300000, pieces: 1 },
        { grams: 302500, pieces: 1 },
      ],
      2,
      602500,
    );
    assert.equal(second.status, 200);
    assert.equal(second.body.data.revision, 2);
    assert.deepEqual(await bucketPieces(c.db), [
      [300000, 1],
      [302500, 1],
    ]);
    const current = await c.current(order.id);
    assert.equal(current.corrections!.revision, 2);
    assert.equal(current.corrections!.effective.packages, 2);
    assert.equal((await c.records(order.id)).remainingPackages, 0);
    const p = await preview(c, order.id);
    assert.equal(p.body.data.allowed, true);
    assert.deepEqual(
      p.body.data.lines.map((line: { layer: string; piecesDelta: number; pieceWeightGrams: number }) => [
        line.layer,
        line.piecesDelta,
        line.pieceWeightGrams,
      ]),
      [
        ['bucket', 1, 300000],
        ['bucket', 1, 302500],
      ],
    );
    await c
      .send(`/outbound/${order.id}/reverse`, { reason: '连续更正后回退验收', expectedToken: p.body.data.token })
      .expect(200);
    assert.deepEqual(await bucketPieces(c.db), [
      [300000, 2],
      [302500, 2],
    ]);
    console.log('P3B2A_CHAIN revisions=2 effective=2 reverse=net-zero buckets=2/2');
  } finally {
    await c.dispose();
  }
});

test('P3-3b2a 批次/等级桶：候选按行过滤，跨批次/等级 422', async () => {
  const c = await bucketFixture();
  try {
    const product = (await c.db.get("SELECT id,owner_code FROM master_products WHERE code='ACR-032'"))!;
    const batch = await createBatch(
      c.db,
      { ownerCode: String(product.owner_code), productId: String(product.id), batchNo: 'B-B2A-1' },
      actor,
    );
    const receipt = await createInbound(
      c.db,
      {
        receiptNo: `IN-B2A-BATCH-${randomUUID().slice(0, 8)}`,
        supplierCode: 'DEMO-SUPPLIER',
        warehouseCode: 'DEMO-WH',
        lines: [
          {
            productCode: 'ACR-032',
            packages: 2,
            weightGrams: 600000,
            measureMode: 'piece_weight',
            batchId: batch.id,
            grade: '合格品',
            pieceWeightsGrams: [300000, 300000],
          },
        ],
      },
      randomUUID(),
      actor,
    );
    await confirmInbound(c.db, receipt.id, randomUUID(), actor);
    const order = await c.create([
      {
        productCode: 'ACR-032',
        plannedPackages: 1,
        plannedWeightGrams: 300000,
        measureMode: 'piece_weight',
        batchId: batch.id,
        grade: '合格品',
      },
    ]);
    const options = await c.web.get(`/api/v1/outbound/${order.id}/bucket-options`).set('Origin', origin).expect(200);
    assert.equal(options.body.data.lines[0]!.batchId, batch.id);
    assert.equal(options.body.data.lines[0]!.grade, '合格品');
    assert.deepEqual(
      options.body.data.lines[0]!.buckets.map((bucket: { batchId: string; grade: string; pieces: number }) => [
        bucket.batchId,
        bucket.grade,
        bucket.pieces,
      ]),
      [[batch.id, '合格品', 2]],
    );
    const wrong = await c.ship(order.id, {
      ...version(order),
      lines: [
        {
          lineId: order.lines[0]!.id,
          actualPackages: 1,
          actualWeightGrams: 300000,
          buckets: [{ batchId: null, grade: null, pieceWeightGrams: 300000, pieces: 1 }],
        },
      ],
    });
    assert.equal(wrong.status, 422);
    assert.equal(wrong.body.code, 'BUCKET_SCOPE_MISMATCH');
    await c
      .ship(order.id, {
        ...version(order),
        lines: [
          {
            lineId: order.lines[0]!.id,
            actualPackages: 1,
            actualWeightGrams: 300000,
            buckets: [{ batchId: batch.id, grade: '合格品', pieceWeightGrams: 300000, pieces: 1 }],
          },
        ],
      })
      .expect(200);
    assert.deepEqual(
      (
        await c.db.all(
          `SELECT batch_id,grade,pieces FROM stock_buckets WHERE batch_id=? AND piece_weight_grams=300000`,
          [batch.id],
        )
      ).map((row) => [row.batch_id, row.grade, Number(row.pieces)]),
      [[batch.id, '合格品', 1]],
    );
    const reversePreview = await preview(c, order.id);
    assert.equal(reversePreview.body.data.allowed, true);
    const bucketLine = reversePreview.body.data.lines.find((line: { layer: string }) => line.layer === 'bucket');
    assert.equal(bucketLine.batchId, batch.id, 'F3: 撤销预览返回 batchId');
    assert.equal(bucketLine.batchNo, 'B-B2A-1', 'F3: 撤销预览返回 batchNo');
    assert.equal(bucketLine.grade, '合格品', 'F3: 撤销预览返回 grade');
    console.log('P3B2A_BATCH options=1 wrong_scope=422 confirm=1');
  } finally {
    await c.dispose();
  }
});

test('P3-3b2a 多批发货：更正只归所选发货行，增加件数受桶库存限制', async () => {
  const c = await bucketFixture();
  try {
    const order = await c.create([pieceLine]);
    await c.ship(order.id, bucketBody(order, [{ grams: 300000, pieces: 1 }])).expect(200);
    const secondOrder = await c.current(order.id);
    await c.ship(secondOrder.id, bucketBody(secondOrder, [{ grams: 302500, pieces: 1 }])).expect(200);
    const records = await c.records(order.id);
    assert.equal(records.items.length, 2);
    const current = await c.current(order.id);
    const secondLine = records.items[1]!.lines[0]!;
    const before = await businessFingerprint(c.db);
    const over = await c.send(`/outbound/${order.id}/corrections`, {
      expectedCorrectionRevision: current.corrections!.revision,
      previousCorrectionId: current.corrections!.latest?.id ?? null,
      reason: '增加件数应受桶库存限制',
      lines: [
        {
          originalLineId: secondLine.lineId,
          shipmentLineId: secondLine.shipmentLineId,
          packages: 3,
          weightGrams: 907500,
          buckets: [{ batchId: null, grade: null, pieceWeightGrams: 302500, pieces: 3 }],
        },
      ],
    });
    assert.equal(over.status, 409);
    assert.equal(over.body.code, 'INSUFFICIENT_BUCKET_STOCK');
    assert.deepEqual(await businessFingerprint(c.db), before);
    const corrected = await c.send(`/outbound/${order.id}/corrections`, {
      expectedCorrectionRevision: current.corrections!.revision,
      previousCorrectionId: current.corrections!.latest?.id ?? null,
      reason: '第二批发错一件，按原桶键清零',
      lines: [
        {
          originalLineId: secondLine.lineId,
          shipmentLineId: secondLine.shipmentLineId,
          packages: 0,
          weightGrams: 0,
          buckets: [{ batchId: null, grade: null, pieceWeightGrams: 302500, pieces: 0 }],
        },
      ],
    });
    assert.equal(corrected.status, 200);
    const updated = await c.records(order.id);
    assert.deepEqual(
      updated.items.map((item) => item.lines[0]!.effectivePackages),
      [1, 0],
    );
    assert.deepEqual(await bucketPieces(c.db), [
      [300000, 1],
      [302500, 2],
    ]);
    const evidence = await c.db.all('SELECT shipment_line_id,pieces_delta FROM document_correction_bucket_lines');
    assert.deepEqual(
      evidence.map((row) => [String(row.shipment_line_id), Number(row.pieces_delta)]),
      [[secondLine.shipmentLineId, -1]],
    );
    console.log('P3B2A_MULTI_SHIPMENT correction=second only increase_blocked=409 buckets=1/2');
  } finally {
    await c.dispose();
  }
});

test('P3-3b2a 撤销阻断：同桶键后续库存动作不得自动撤销', async () => {
  const c = await bucketFixture();
  try {
    const first = await c.create([pieceLine]);
    await c.ship(first.id, bucketBody(first, [{ grams: 300000, pieces: 1 }])).expect(200);
    const second = await c.create([pieceLine]);
    await c.ship(second.id, bucketBody(second, [{ grams: 300000, pieces: 1 }])).expect(200);
    const p = await preview(c, first.id);
    assert.equal(p.body.data.allowed, false);
    assert.deepEqual(
      p.body.data.blockers.map((blocker: { code: string }) => blocker.code),
      ['DOWNSTREAM_DEPENDENCY'],
    );
    console.log('P3B2A_REVERSE_GUARD later_bucket_row=blocked');
  } finally {
    await c.dispose();
  }
});

const onePieceLine = (grams: number) => ({
  productCode: 'ACR-032',
  plannedPackages: 1,
  plannedWeightGrams: grams,
  measureMode: 'piece_weight' as const,
});

async function shipTwoPieceLines(c: Awaited<ReturnType<typeof bucketFixture>>, order: Detail) {
  await c
    .ship(order.id, {
      ...version(order),
      lines: [
        {
          lineId: order.lines[0]!.id,
          actualPackages: 1,
          actualWeightGrams: 300000,
          buckets: [{ batchId: null, grade: null, pieceWeightGrams: 300000, pieces: 1 }],
        },
        {
          lineId: order.lines[1]!.id,
          actualPackages: 1,
          actualWeightGrams: 302500,
          buckets: [{ batchId: null, grade: null, pieceWeightGrams: 302500, pieces: 1 }],
        },
      ],
    })
    .expect(200);
}

test('P3-3b2a F1：多条件重行只改一行时，未变化的件重行返回零差额并允许提交', async () => {
  const c = await bucketFixture();
  try {
    const order = await c.create([onePieceLine(300000), onePieceLine(302500)]);
    await shipTwoPieceLines(c, order);
    const current = await c.current(order.id);
    const [first, second] = (await c.records(order.id)).items[0]!.lines;
    const corrected = await c.send(`/outbound/${order.id}/corrections`, {
      expectedCorrectionRevision: current.corrections!.revision,
      previousCorrectionId: current.corrections!.latest?.id ?? null,
      reason: 'F1 只改第一行，第二行原样提交',
      lines: [
        {
          originalLineId: first!.lineId,
          shipmentLineId: first!.shipmentLineId,
          packages: 0,
          weightGrams: 0,
          buckets: first!.buckets.map((bucket) => ({
            batchId: bucket.batchId,
            grade: bucket.grade,
            pieceWeightGrams: bucket.pieceWeightGrams,
            pieces: 0,
          })),
        },
        {
          originalLineId: second!.lineId,
          shipmentLineId: second!.shipmentLineId,
          packages: second!.effectivePackages,
          weightGrams: second!.effectiveWeightGrams,
          buckets: second!.buckets.map((bucket) => ({
            batchId: bucket.batchId,
            grade: bucket.grade,
            pieceWeightGrams: bucket.pieceWeightGrams,
            pieces: bucket.effectivePieces,
          })),
        },
      ],
    });
    assert.equal(corrected.status, 200);
    const updated = await c.current(order.id);
    const lines = updated.corrections!.lines;
    assert.equal(lines.find((line) => line.originalLineId === first!.lineId)!.effective.packages, 0);
    assert.equal(lines.find((line) => line.originalLineId === second!.lineId)!.effective.packages, 1);
    assert.equal(
      Number((await c.db.get('SELECT COUNT(*) AS n FROM document_correction_bucket_lines'))?.n),
      1,
      '未变化的件重行不写 046',
    );
    const noChange = await c.send(`/outbound/${order.id}/corrections`, {
      expectedCorrectionRevision: updated.corrections!.revision,
      previousCorrectionId: updated.corrections!.latest?.id ?? null,
      reason: 'F1 整笔无变化才 422',
      lines: [
        {
          originalLineId: first!.lineId,
          shipmentLineId: first!.shipmentLineId,
          packages: 0,
          weightGrams: 0,
          buckets: first!.buckets.map((bucket) => ({
            batchId: bucket.batchId,
            grade: bucket.grade,
            pieceWeightGrams: bucket.pieceWeightGrams,
            pieces: 0,
          })),
        },
        {
          originalLineId: second!.lineId,
          shipmentLineId: second!.shipmentLineId,
          packages: second!.effectivePackages,
          weightGrams: second!.effectiveWeightGrams,
          buckets: second!.buckets.map((bucket) => ({
            batchId: bucket.batchId,
            grade: bucket.grade,
            pieceWeightGrams: bucket.pieceWeightGrams,
            pieces: bucket.effectivePieces,
          })),
        },
      ],
    });
    assert.equal(noChange.status, 422);
    assert.equal(noChange.body.code, 'CORRECTION_NO_CHANGE');
    console.log('P3B2A_F1 unchanged_bucket_line=zero_delta submit=200');
  } finally {
    await c.dispose();
  }
});

test('P3-3b2a F2：同一次更正两条件重行按 (correction_id,outbound_line_id) 归属，后续不再误 409', async () => {
  const c = await bucketFixture();
  try {
    const order = await c.create([onePieceLine(300000), onePieceLine(302500)]);
    await shipTwoPieceLines(c, order);
    const current = await c.current(order.id);
    const records = await c.records(order.id);
    const corrected = await c.send(`/outbound/${order.id}/corrections`, {
      expectedCorrectionRevision: current.corrections!.revision,
      previousCorrectionId: current.corrections!.latest?.id ?? null,
      reason: 'F2 两行同次更正为 0',
      lines: records.items[0]!.lines.map((line) => ({
        originalLineId: line.lineId,
        shipmentLineId: line.shipmentLineId,
        packages: 0,
        weightGrams: 0,
        buckets: line.buckets.map((bucket) => ({
          batchId: bucket.batchId,
          grade: bucket.grade,
          pieceWeightGrams: bucket.pieceWeightGrams,
          pieces: 0,
        })),
      })),
    });
    assert.equal(corrected.status, 200);
    const updated = await c.current(order.id);
    const byLine = new Map(updated.corrections!.lines.map((line) => [line.originalLineId, line]));
    for (const line of records.items[0]!.lines) assert.equal(byLine.get(line.lineId)!.effective.packages, 0);
    const afterShipments = await c.records(order.id);
    for (const line of afterShipments.items[0]!.lines) {
      assert.equal(line.effectivePieces, 0);
      assert.ok(line.buckets.every((bucket) => bucket.effectivePieces === 0));
    }
    const evidence = await c.db.all(
      'SELECT outbound_line_id,shipment_line_id FROM document_correction_bucket_lines WHERE correction_id=?',
      [corrected.body.data.id],
    );
    assert.equal(evidence.length, 2);
    assert.equal(new Set(evidence.map((row) => String(row.shipment_line_id))).size, 2);
    const first = records.items[0]!.lines[0]!;
    const later = await c.send(`/outbound/${order.id}/corrections`, {
      expectedCorrectionRevision: updated.corrections!.revision,
      previousCorrectionId: updated.corrections!.latest?.id ?? null,
      reason: 'F2 后续单独更正第一行恢复一件',
      lines: [
        {
          originalLineId: first.lineId,
          shipmentLineId: first.shipmentLineId,
          packages: 1,
          weightGrams: 300000,
          buckets: [{ batchId: null, grade: null, pieceWeightGrams: 300000, pieces: 1 }],
        },
      ],
    });
    assert.equal(later.status, 200, '后续更正不应再误 409');
    const final = await c.current(order.id);
    assert.equal(final.corrections!.lines.find((line) => line.originalLineId === first.lineId)!.effective.packages, 1);
    assert.equal(final.corrections!.lines.find((line) => line.originalLineId !== first.lineId)!.effective.packages, 0);
    console.log('P3B2A_F2 two_lines=one_correction effective=0/0 later=200');
  } finally {
    await c.dispose();
  }
});

test('P3-3b2a F6：桶全部更正为 0 后撤销预览/执行不 500', async () => {
  const c = await bucketFixture();
  try {
    const order = await c.create([onePieceLine(300000), onePieceLine(302500)]);
    await shipTwoPieceLines(c, order);
    const current = await c.current(order.id);
    const records = await c.records(order.id);
    const corrected = await c.send(`/outbound/${order.id}/corrections`, {
      expectedCorrectionRevision: current.corrections!.revision,
      previousCorrectionId: current.corrections!.latest?.id ?? null,
      reason: 'F6 两行全部更正为 0',
      lines: records.items[0]!.lines.map((line) => ({
        originalLineId: line.lineId,
        shipmentLineId: line.shipmentLineId,
        packages: 0,
        weightGrams: 0,
        buckets: line.buckets.map((bucket) => ({
          batchId: bucket.batchId,
          grade: bucket.grade,
          pieceWeightGrams: bucket.pieceWeightGrams,
          pieces: 0,
        })),
      })),
    });
    assert.equal(corrected.status, 200);
    const p = await preview(c, order.id);
    assert.equal(p.body.data.allowed, true);
    assert.deepEqual(p.body.data.lines, []);
    const reversed = await c.send(`/outbound/${order.id}/reverse`, {
      reason: 'F6 净额为零撤销',
      expectedToken: p.body.data.token,
    });
    assert.equal(reversed.status, 200);
    assert.equal((await c.current(order.id)).status, 'cancelled');
    assert.deepEqual(await bucketPieces(c.db), [
      [300000, 2],
      [302500, 2],
    ]);
    console.log('P3B2A_F6 zero_net preview=empty execute=200');
  } finally {
    await c.dispose();
  }
});

test('P3-3b2a F4：046 未就绪时聚合更正/详情可用，桶更正明确 409', async () => {
  // 050 之后代码要求 stock_aggregate（最新 schema）；046 是否就绪仍由结构探测决定，
  // 因此用最新库 + 删除 046 证据表模拟「旧库未应用 046」，保持同一 fail-closed 覆盖。
  const c = await bucketFixture();
  await c.db.run('DROP TABLE document_correction_bucket_lines');
  try {
    const pieceOrder = await c.create([pieceLine]);
    await c.ship(pieceOrder.id, bucketBody(pieceOrder, [{ grams: 300000, pieces: 1 }])).expect(200);
    const pieceCurrent = await c.current(pieceOrder.id);
    const pieceShipment = (await c.records(pieceOrder.id)).items[0]!.lines[0]!;
    const blocked = await c.send(`/outbound/${pieceOrder.id}/corrections`, {
      expectedCorrectionRevision: pieceCurrent.corrections!.revision,
      previousCorrectionId: pieceCurrent.corrections!.latest?.id ?? null,
      reason: 'F4 旧库桶更正应拒绝',
      lines: [
        {
          originalLineId: pieceShipment.lineId,
          shipmentLineId: pieceShipment.shipmentLineId,
          packages: 0,
          weightGrams: 0,
          buckets: [{ batchId: null, grade: null, pieceWeightGrams: 300000, pieces: 0 }],
        },
      ],
    });
    assert.equal(blocked.status, 409);
    assert.equal(blocked.body.code, 'BUCKET_LAYER_UNSUPPORTED');
    assert.equal((await c.current(pieceOrder.id)).status, 'partially_shipped');
    const aggregateOrder = await c.create([{ productCode: 'ACR-032', plannedPackages: 1, plannedWeightGrams: 300000 }]);
    await c
      .ship(aggregateOrder.id, {
        ...version(aggregateOrder),
        lines: [{ lineId: aggregateOrder.lines[0]!.id, actualPackages: 1, actualWeightGrams: 300000 }],
      })
      .expect(200);
    const aggregateCurrent = await c.current(aggregateOrder.id);
    const corrected = await c.send(`/outbound/${aggregateOrder.id}/corrections`, {
      expectedCorrectionRevision: aggregateCurrent.corrections!.revision,
      previousCorrectionId: aggregateCurrent.corrections!.latest?.id ?? null,
      reason: 'F4 旧库聚合更正仍可用',
      lines: [{ originalLineId: aggregateOrder.lines[0]!.id, packages: 0, weightGrams: 0 }],
    });
    assert.equal(corrected.status, 200);
    const detail = await c.web.get(`/api/v1/outbound/${aggregateOrder.id}`).set('Origin', origin);
    assert.equal(detail.status, 200);
    console.log('P3B2A_F4 no046 aggregate_correction=200 detail=200 bucket_correction=409');
  } finally {
    await c.dispose();
  }
});

test('P3-3b2a O2：046 未就绪时历史件重桶更正证据不查 046 表、明确 409', async () => {
  const c = await fixture('045_bucket_switch');
  try {
    const summary = {
      records: [
        {
          id: randomUUID(),
          operationId: randomUUID(),
          lines: [
            {
              originalLineId: 'line-1',
              measureMode: 'piece_weight',
              buckets: [
                {
                  batchId: null,
                  grade: null,
                  pieceWeightGrams: 300000,
                  before: { packages: 1, weightGrams: 300000 },
                  after: { packages: 0, weightGrams: 0 },
                  delta: { packages: -1, weightGrams: -300000 },
                },
              ],
            },
          ],
        },
      ],
    } as unknown as CorrectionSummary;
    await assert.rejects(
      assertPriorCorrectionEvidence(
        c.db,
        { kind: 'outbound', id: 'order-1' },
        {
          warehouse: 'DEMO-WH',
          summary,
        },
      ),
      (error: unknown) =>
        typeof error === 'object' &&
        error !== null &&
        (error as { code?: string; status?: number }).code === 'BUCKET_LAYER_UNSUPPORTED' &&
        (error as { status?: number }).status === 409,
    );
    console.log('P3B2A_O2 old_046 bucket_evidence=409 not_500');
  } finally {
    await c.dispose();
  }
});
