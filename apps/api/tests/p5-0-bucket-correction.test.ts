import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { detailSchema, shipmentListSchema, type Detail } from '@wms/contracts';
import { actor, fixture } from './fixture.ts';
import { createInbound } from '../src/features/inbound/create.ts';
import { confirmInbound } from '../src/features/inbound/confirm.ts';
import type { Database } from '../src/db/mysql.ts';

const origin = 'http://127.0.0.1:5173';
const version = (order: Detail) => ({ revision: order.revision, digest: order.digest });

async function bucketFixture() {
  const c = await fixture();
  const receipt = await createInbound(
    c.db,
    {
      receiptNo: `IN-P50-${randomUUID().slice(0, 8)}`,
      supplierCode: 'DEMO-SUPPLIER',
      warehouseCode: 'DEMO-WH',
      lines: [
        {
          productCode: 'ACR-032',
          packages: 8,
          weightGrams: 2400000,
          measureMode: 'piece_weight',
          pieceWeightsGrams: [299000, 299000, 300000, 300000, 300000, 300000, 301000, 301000],
        },
      ],
    },
    randomUUID(),
    actor,
  );
  await confirmInbound(c.db, receipt.id, randomUUID(), actor);
  const web = request.agent(c.app);
  await web
    .post('/api/v1/auth/login')
    .send({ username: 'owner', password: 'test-only-password', channel: 'web' })
    .expect(200);
  const send = (path: string, input: object, key = randomUUID()) =>
    web.post(`/api/v1${path}`).set('Origin', origin).set('Idempotency-Key', key).send(input);
  return { ...c, web, send };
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

test('P5-0 逐桶更正：299/300/301 各 1 包改 300×3，逐桶证据不因合计相同跳过', async () => {
  const c = await bucketFixture();
  try {
    const order = detailSchema.parse(
      (
        await c.send('/outbound', {
          customerCode: 'DEMO-CUST-1',
          ownerCode: 'DEMO-SUPPLIER',
          warehouseCode: 'DEMO-WH',
          vehicleNo: 'P50-A6',
          lines: [
            {
              productCode: 'ACR-032',
              plannedPackages: 3,
              plannedWeightGrams: 900000,
              measureMode: 'piece_weight',
            },
          ],
        }).expect(200)
      ).body.data,
    );
    const aggregateBefore = await c.db.get(
      "SELECT packages,weight_tonnes FROM stock_aggregate WHERE product_code='ACR-032'",
    );
    assert.deepEqual(await bucketPieces(c.db), [
      [299000, 2],
      [300000, 4],
      [301000, 2],
    ]);
    await c
      .send(`/outbound/${order.id}/shipments`, {
        ...version(order),
        lines: order.lines.map((line) => ({
          lineId: line.id,
          actualPackages: 3,
          actualWeightGrams: 900000,
          buckets: [
            { batchId: null, grade: null, pieceWeightGrams: 299000, pieces: 1 },
            { batchId: null, grade: null, pieceWeightGrams: 300000, pieces: 1 },
            { batchId: null, grade: null, pieceWeightGrams: 301000, pieces: 1 },
          ],
        })),
      })
      .expect(200);
    assert.deepEqual(await bucketPieces(c.db), [
      [299000, 1],
      [300000, 3],
      [301000, 1],
    ]);
    const current = detailSchema.parse((await c.web.get(`/api/v1/outbound/${order.id}`).expect(200)).body.data);
    const records = shipmentListSchema.parse(
      (await c.web.get(`/api/v1/outbound/${order.id}/shipments`).expect(200)).body.data,
    );
    const shipmentLine = records.items[0]!.lines[0]!;
    const corrected = await c.send(`/outbound/${order.id}/corrections`, {
      expectedCorrectionRevision: current.corrections!.revision,
      previousCorrectionId: current.corrections!.latest?.id ?? null,
      reason: '299/300/301 各一件改为 300×3',
      lines: [
        {
          originalLineId: shipmentLine.lineId,
          shipmentLineId: shipmentLine.shipmentLineId,
          packages: 3,
          weightGrams: 900000,
          buckets: [
            { batchId: null, grade: null, pieceWeightGrams: 299000, pieces: 0 },
            { batchId: null, grade: null, pieceWeightGrams: 300000, pieces: 3 },
            { batchId: null, grade: null, pieceWeightGrams: 301000, pieces: 0 },
          ],
        },
      ],
    });
    assert.equal(corrected.status, 200, JSON.stringify(corrected.body));
    const correction = corrected.body.data as {
      lines: Array<{
        measureMode: string;
        delta: { packages: number; weightGrams: number };
        buckets: Array<{ pieceWeightGrams: number; delta: { packages: number } }>;
      }>;
    };
    assert.equal(correction.lines.length, 1);
    assert.equal(correction.lines[0]!.measureMode, 'piece_weight');
    assert.deepEqual(correction.lines[0]!.delta, { packages: 0, weightGrams: 0 });
    assert.deepEqual(
      correction.lines[0]!.buckets.map((bucket) => [bucket.pieceWeightGrams, bucket.delta.packages]),
      [
        [299000, -1],
        [300000, 2],
        [301000, -1],
      ],
    );
    assert.deepEqual(await bucketPieces(c.db), [
      [299000, 2],
      [300000, 1],
      [301000, 2],
    ]);
    assert.deepEqual(
      await c.db.get("SELECT packages,weight_tonnes FROM stock_aggregate WHERE product_code='ACR-032'"),
      aggregateBefore,
    );
    const evidence = await c.db.all(
      `SELECT b.outbound_line_id,b.shipment_line_id FROM document_correction_bucket_lines b
       WHERE b.correction_id=? ORDER BY b.piece_weight_grams`,
      [corrected.body.data.id],
    );
    assert.equal(evidence.length, 3);
    assert.equal(new Set(evidence.map((row) => String(row.shipment_line_id))).size, 1);
    const journal = await c.db.all(
      `SELECT piece_weight_grams AS grams,pieces_delta AS delta FROM stock_journal
       WHERE correction_id=? AND inventory_layer='bucket' ORDER BY piece_weight_grams`,
      [corrected.body.data.id],
    );
    assert.deepEqual(
      journal.map((row) => [Number(row.grams), Number(row.delta)]),
      [
        [299000, 1],
        [300000, -2],
        [301000, 1],
      ],
    );
    const after = shipmentListSchema.parse(
      (await c.web.get(`/api/v1/outbound/${order.id}/shipments`).expect(200)).body.data,
    );
    assert.deepEqual(
      after.items[0]!.lines[0]!.buckets.map((bucket) => [bucket.pieceWeightGrams, bucket.effectivePieces]),
      [
        [299000, 0],
        [300000, 3],
        [301000, 0],
      ],
    );
    console.log('P50_A6 buckets=299:1/300:1/301:1 -> 300x3 per_bucket=+1/-2/+1 evidence=3 net=0');
  } finally {
    await c.dispose();
  }
});
