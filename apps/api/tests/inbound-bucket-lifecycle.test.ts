import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import type { CreateInbound } from '@wms/contracts';
import { actor, fixture } from './fixture.ts';
import { businessFingerprint } from './lifecycle-fixture.ts';
import { createInbound } from '../src/features/inbound/create.ts';
import { confirmInbound } from '../src/features/inbound/confirm.ts';
import { createBatch } from '../src/features/batches/service.ts';
import type { Database } from '../src/db/mysql.ts';

const origin = 'http://127.0.0.1:5173';

async function inboundBucketFixture() {
  const c = await fixture();
  const web = request.agent(c.app);
  await web
    .post('/api/v1/auth/login')
    .send({ username: 'owner', password: 'test-only-password', channel: 'web' })
    .expect(200);
  const send = (path: string, input: object, key = randomUUID()) =>
    web.post(`/api/v1${path}`).set('Origin', origin).set('Idempotency-Key', key).send(input);
  const preview = (id: string) => web.get(`/api/v1/inbound/${id}/lifecycle`).set('Origin', origin);
  const detail = (id: string) => web.get(`/api/v1/inbound/${id}`).set('Origin', origin);
  const record = async (lines: CreateInbound['lines'], receiptNo: string) => {
    const receipt = await createInbound(
      c.db,
      { receiptNo, supplierCode: 'DEMO-SUPPLIER', warehouseCode: 'DEMO-WH', lines },
      randomUUID(),
      actor,
    );
    await confirmInbound(c.db, receipt.id, randomUUID(), actor);
    return receipt;
  };
  return { ...c, web, send, preview, detail, record };
}

function pieceLine(input: {
  packages: number;
  weightGrams: number;
  weights: number[];
  batchId?: string;
  grade?: string;
  productCode?: string;
}): CreateInbound['lines'][number] {
  return {
    productCode: input.productCode ?? 'ACR-032',
    packages: input.packages,
    weightGrams: input.weightGrams,
    measureMode: 'piece_weight',
    ...(input.batchId ? { batchId: input.batchId } : {}),
    ...(input.grade ? { grade: input.grade } : {}),
    pieceWeightsGrams: input.weights,
  };
}

function aggregateLine(packages: number, weightGrams: number, productCode = 'ACR-032'): CreateInbound['lines'][number] {
  return { productCode, packages, weightGrams };
}

function bucketBody(input: {
  packages: number;
  weightGrams: number;
  buckets: Array<{ grams: number; pieces: number; batchId?: string | null; grade?: string | null }>;
}) {
  return {
    packages: input.packages,
    weightGrams: input.weightGrams,
    buckets: input.buckets.map((bucket) => ({
      batchId: bucket.batchId ?? null,
      grade: bucket.grade ?? null,
      pieceWeightGrams: bucket.grams,
      pieces: bucket.pieces,
    })),
  };
}

async function bucketPieces(db: Database, productCode = 'ACR-032') {
  return (
    await db.all(
      `SELECT piece_weight_grams AS grams,pieces FROM stock_buckets
      WHERE product_id=(SELECT id FROM master_products WHERE code=?) AND is_shadow=0
      ORDER BY piece_weight_grams`,
      [productCode],
    )
  ).map((row) => [Number(row.grams), Number(row.pieces)]);
}

async function aggregateStock(db: Database, productCode = 'ACR-032') {
  return db.get('SELECT packages,weight_tonnes FROM stock_aggregate WHERE product_code=? AND source_del_flag=0', [productCode]);
}

async function bucketJournal(db: Database, receiptId: string) {
  return db.all(
    `SELECT operation_id,inventory_layer,correction_id,inbound_receipt_id,source_line_id,
      piece_weight_grams,pieces_delta,pieces_before,pieces_after,packages_delta,tonnes_delta,effective_date
    FROM stock_journal WHERE inbound_receipt_id=? AND inventory_layer='bucket' ORDER BY id`,
    [receiptId],
  );
}

function correctionBody(
  lineId: string,
  input: {
    packages: number;
    weightGrams: number;
    buckets: Array<{ grams: number; pieces: number; batchId?: string | null; grade?: string | null }>;
    revision?: number;
    previousCorrectionId?: string | null;
  },
) {
  return {
    expectedCorrectionRevision: input.revision ?? 0,
    previousCorrectionId: input.previousCorrectionId ?? null,
    reason: 'P3-3b2c 验收：按原桶键更正件数',
    lines: [{ originalLineId: lineId, ...bucketBody(input) }],
  };
}

test('P3-3b2c 纯件重单撤销：按原桶键回补、聚合零变化、状态/关闭证据/幂等', async () => {
  const c = await inboundBucketFixture();
  try {
    const receipt = await c.record(
      [pieceLine({ packages: 3, weightGrams: 902500, weights: [300000, 300000, 302500] })],
      'IN-B2C-REV',
    );
    const aggregateBefore = await aggregateStock(c.db);
    assert.deepEqual(await bucketPieces(c.db), [
      [300000, 2],
      [302500, 1],
    ]);
    const preview = await c.preview(receipt.id).expect(200);
    assert.equal(preview.body.data.allowed, true);
    assert.equal(preview.body.data.action, 'reverse');
    assert.ok(preview.body.data.lines.every((line: { layer: string }) => line.layer === 'bucket'));
    assert.deepEqual(
      preview.body.data.lines.map((line: { pieceWeightGrams: number; piecesDelta: number }) => [
        line.pieceWeightGrams,
        line.piecesDelta,
      ]),
      [
        [300000, -2],
        [302500, -1],
      ],
    );
    const key = randomUUID();
    const reversed = await c
      .send(
        `/inbound/${receipt.id}/reverse`,
        { reason: 'P3-3b2c 验收：误确认纠正', expectedToken: preview.body.data.token },
        key,
      )
      .expect(200);
    assert.equal(reversed.body.data.status, 'cancelled');
    assert.deepEqual(await bucketPieces(c.db), [
      [300000, 0],
      [302500, 0],
    ]);
    assert.deepEqual(await aggregateStock(c.db), aggregateBefore);
    const rows = await bucketJournal(c.db, receipt.id);
    assert.equal(rows.length, 4);
    const reverseRows = rows.filter((row) => row.operation_id !== rows[0]!.operation_id);
    assert.equal(reverseRows.length, 2);
    assert.ok(reverseRows.every((row) => row.correction_id == null));
    assert.ok(reverseRows.every((row) => Number(row.packages_delta) === 0 && String(row.tonnes_delta) === '0.0000'));
    assert.equal(
      Number(
        (await c.db.get('SELECT COUNT(*) AS n FROM document_closures WHERE inbound_receipt_id=?', [receipt.id]))?.n,
      ),
      1,
    );
    assert.equal(
      Number(
        (await c.db.get("SELECT COUNT(*) AS n FROM inventory_operations WHERE operation_type='inbound.reverse'"))?.n,
      ),
      1,
    );
    assert.equal(
      Number(
        (
          await c.db.get("SELECT COUNT(*) AS n FROM operation_log WHERE action='inbound.reverse' AND target_id=?", [
            receipt.id,
          ])
        )?.n,
      ),
      1,
    );
    // 同一幂等键重放不重复反向、不重复关闭证据。
    await c
      .send(
        `/inbound/${receipt.id}/reverse`,
        { reason: 'P3-3b2c 验收：误确认纠正', expectedToken: preview.body.data.token },
        key,
      )
      .expect(200);
    assert.equal((await bucketJournal(c.db, receipt.id)).length, 4);
    assert.equal(
      Number(
        (await c.db.get("SELECT COUNT(*) AS n FROM inventory_operations WHERE operation_type='inbound.reverse'"))?.n,
      ),
      1,
    );
    console.log('P3B2C_REVERSE buckets=2 aggregate=unchanged status=cancelled idempotent=1');
  } finally {
    await c.dispose();
  }
});

test('P3-3b2c 更正后撤销：有效净额反向、更正链 offset、摘要逐桶', async () => {
  const c = await inboundBucketFixture();
  try {
    const receipt = await c.record(
      [pieceLine({ packages: 3, weightGrams: 902500, weights: [300000, 300000, 302500] })],
      'IN-B2C-CORR-REV',
    );
    const aggregateBefore = await aggregateStock(c.db);
    const detail = await c.detail(receipt.id).expect(200);
    const line = detail.body.data.lines[0];
    const correction = await c
      .send(
        `/inbound/${receipt.id}/corrections`,
        correctionBody(line.id, {
          packages: 2,
          weightGrams: 602500,
          buckets: [
            { grams: 300000, pieces: 1 },
            { grams: 302500, pieces: 1 },
          ],
        }),
      )
      .expect(200);
    assert.equal(correction.body.data.kind, 'inbound');
    assert.deepEqual(
      correction.body.data.lines[0].buckets.map(
        (bucket: {
          pieceWeightGrams: number;
          before: { packages: number };
          after: { packages: number };
          delta: { packages: number };
        }) => [bucket.pieceWeightGrams, bucket.before.packages, bucket.after.packages, bucket.delta.packages],
      ),
      [[300000, 2, 1, -1]],
    );
    assert.deepEqual(await bucketPieces(c.db), [
      [300000, 1],
      [302500, 1],
    ]);
    assert.deepEqual(await aggregateStock(c.db), aggregateBefore);
    const correctedRows = await c.db.all(
      `SELECT correction_id,inbound_receipt_id,source_line_id,pieces_delta,packages_delta,tonnes_delta
      FROM stock_journal WHERE correction_id=? AND inventory_layer='bucket'`,
      [correction.body.data.id],
    );
    assert.equal(correctedRows.length, 1);
    assert.equal(correctedRows[0]!.inbound_receipt_id, null);
    assert.ok(correctedRows[0]!.correction_id != null);
    const afterCorrection = await c.detail(receipt.id).expect(200);
    assert.equal(afterCorrection.body.data.corrections.revision, 1);
    const summaryLine = afterCorrection.body.data.corrections.lines[0];
    assert.equal(summaryLine.measureMode, 'piece_weight');
    assert.deepEqual(
      summaryLine.buckets.map(
        (bucket: { pieceWeightGrams: number; original: { packages: number }; effective: { packages: number } }) => [
          bucket.pieceWeightGrams,
          bucket.original.packages,
          bucket.effective.packages,
        ],
      ),
      [
        [300000, 2, 1],
        [302500, 1, 1],
      ],
    );
    const preview = await c.preview(receipt.id).expect(200);
    assert.equal(preview.body.data.allowed, true);
    assert.deepEqual(
      preview.body.data.lines.map((item: { pieceWeightGrams: number; piecesDelta: number }) => [
        item.pieceWeightGrams,
        item.piecesDelta,
      ]),
      [
        [300000, -1],
        [302500, -1],
      ],
    );
    const reversed = await c
      .send(`/inbound/${receipt.id}/reverse`, {
        reason: 'P3-3b2c 验收：更正后撤销',
        expectedToken: preview.body.data.token,
      })
      .expect(200);
    assert.equal(reversed.body.data.status, 'cancelled');
    assert.deepEqual(await bucketPieces(c.db), [
      [300000, 0],
      [302500, 0],
    ]);
    assert.deepEqual(await aggregateStock(c.db), aggregateBefore);
    const offset = await c.db.get('SELECT offset_operation_id FROM document_corrections WHERE id=?', [
      correction.body.data.id,
    ]);
    assert.ok(offset?.offset_operation_id);
    console.log('P3B2C_CORR_THEN_REVERSE correction=-1 reverse=effective offset=set aggregate=unchanged');
  } finally {
    await c.dispose();
  }
});

test('P3-3b2c 混合单撤销：聚合层反向 + 桶层回原桶键', async () => {
  const c = await inboundBucketFixture();
  try {
    const receipt = await c.record(
      [aggregateLine(2, 600000), pieceLine({ packages: 2, weightGrams: 602500, weights: [300000, 302500] })],
      'IN-B2C-MIXED-REV',
    );
    assert.deepEqual(await aggregateStock(c.db), { packages: 8, weight_tonnes: '2.4000' });
    const preview = await c.preview(receipt.id).expect(200);
    assert.equal(preview.body.data.allowed, true);
    assert.ok(preview.body.data.lines.some((line: { layer: string }) => line.layer === 'aggregate'));
    assert.equal(preview.body.data.lines.filter((line: { layer: string }) => line.layer === 'bucket').length, 2);
    await c
      .send(`/inbound/${receipt.id}/reverse`, {
        reason: 'P3-3b2c 验收：混合单误确认',
        expectedToken: preview.body.data.token,
      })
      .expect(200);
    assert.deepEqual(await aggregateStock(c.db), { packages: 6, weight_tonnes: '1.8000' });
    assert.deepEqual(await bucketPieces(c.db), [
      [300000, 0],
      [302500, 0],
    ]);
    const rows = await c.db.all(
      `SELECT inventory_layer,COUNT(*) AS n FROM stock_journal WHERE inbound_receipt_id=? GROUP BY inventory_layer`,
      [receipt.id],
    );
    assert.deepEqual(
      rows.map((row) => ({ inventory_layer: row.inventory_layer, n: Number(row.n) })),
      [
        { inventory_layer: 'aggregate', n: 2 },
        { inventory_layer: 'bucket', n: 4 },
      ],
    );
    console.log('P3B2C_MIXED_REVERSE aggregate=restored bucket=0 layers=2');
  } finally {
    await c.dispose();
  }
});

test('P3-3b2c 更正校验：换桶/重复/数量不符/整笔无变化 422，负库存 409 零写入', async () => {
  const c = await inboundBucketFixture();
  try {
    const receipt = await c.record(
      [pieceLine({ packages: 3, weightGrams: 902500, weights: [300000, 300000, 302500] })],
      'IN-B2C-CORR-INVALID',
    );
    const line = (await c.detail(receipt.id).expect(200)).body.data.lines[0];
    const baseline = await businessFingerprint(c.db);
    const assertRejected = async (body: object, status: number, code: string) => {
      const response = await c.send(`/inbound/${receipt.id}/corrections`, body);
      assert.equal(response.status, status);
      assert.equal(response.body.code, code);
      assert.deepEqual(await businessFingerprint(c.db), baseline);
    };
    await assertRejected(
      {
        ...correctionBody(line.id, { packages: 3, weightGrams: 902500, buckets: [] }),
        lines: [{ originalLineId: line.id, packages: 3, weightGrams: 902500 }],
      },
      422,
      'BUCKET_REQUIRED',
    );
    await assertRejected(
      correctionBody(line.id, {
        packages: 3,
        weightGrams: 902500,
        buckets: [
          { grams: 300000, pieces: 2 },
          { grams: 302500, pieces: 1 },
        ],
      }),
      422,
      'CORRECTION_NO_CHANGE',
    );
    await assertRejected(
      correctionBody(line.id, {
        packages: 3,
        weightGrams: 905000,
        buckets: [
          { grams: 300000, pieces: 2 },
          { grams: 302500, pieces: 1 },
        ],
      }),
      422,
      'BUCKET_QUANTITY_MISMATCH',
    );
    await assertRejected(
      correctionBody(line.id, {
        packages: 3,
        weightGrams: 902500,
        buckets: [
          { grams: 300000, pieces: 2 },
          { grams: 300000, pieces: 1 },
        ],
      }),
      422,
      'CORRECTION_BUCKET_INVALID',
    );
    await assertRejected(
      correctionBody(line.id, {
        packages: 3,
        weightGrams: 902500,
        buckets: [{ grams: 300000, pieces: 3 }],
      }),
      422,
      'BUCKET_QUANTITY_MISMATCH',
    );
    // 单件重量本身是桶键，不能通过更正"改件重/换桶"。
    await assertRejected(
      correctionBody(line.id, {
        packages: 3,
        weightGrams: 908500,
        buckets: [
          { grams: 300000, pieces: 2 },
          { grams: 305500, pieces: 1 },
        ],
      }),
      422,
      'CORRECTION_BUCKET_INVALID',
    );
    // 直接改桶件数使当前库存低于待扣差额：负库存 409 且零写入。
    await c.db.run(
      "UPDATE stock_buckets SET pieces=0 WHERE piece_weight_grams=300000 AND product_id=(SELECT id FROM master_products WHERE code='ACR-032')",
    );
    const negativeBaseline = await businessFingerprint(c.db);
    const negative = await c.send(
      `/inbound/${receipt.id}/corrections`,
      correctionBody(line.id, {
        packages: 1,
        weightGrams: 302500,
        buckets: [{ grams: 302500, pieces: 1 }],
      }),
    );
    assert.equal(negative.status, 409);
    assert.equal(negative.body.code, 'INSUFFICIENT_BUCKET_STOCK');
    assert.deepEqual(await businessFingerprint(c.db), negativeBaseline);
    // 实桶行缺失（数据异常/已切换）时 fail closed，不得凭空建桶。
    await c.db.run(
      "DELETE FROM stock_buckets WHERE piece_weight_grams=302500 AND product_id=(SELECT id FROM master_products WHERE code='ACR-032')",
    );
    const missingBaseline = await businessFingerprint(c.db);
    const missing = await c.send(
      `/inbound/${receipt.id}/corrections`,
      correctionBody(line.id, {
        packages: 2,
        weightGrams: 600000,
        buckets: [
          { grams: 300000, pieces: 2 },
          { grams: 302500, pieces: 0 },
        ],
      }),
    );
    assert.equal(missing.status, 409);
    assert.equal(missing.body.code, 'BUCKET_ROW_MISSING');
    assert.deepEqual(await businessFingerprint(c.db), missingBaseline);
    console.log('P3B2C_CORRECTION_GUARDS 422x6 409=insufficient/missing zero_write=true');
  } finally {
    await c.dispose();
  }
});

test('P3-3b2c 更正增件/置零/连续链/日期守卫：聚合不变，审计含逐桶证据', async () => {
  const c = await inboundBucketFixture();
  try {
    const receipt = await c.record(
      [pieceLine({ packages: 3, weightGrams: 902500, weights: [300000, 300000, 302500] })],
      'IN-B2C-CORR-CHAIN',
    );
    const line = (await c.detail(receipt.id).expect(200)).body.data.lines[0];
    const aggregateBefore = await aggregateStock(c.db);
    const future = await c.send(`/inbound/${receipt.id}/corrections`, {
      ...correctionBody(line.id, {
        packages: 4,
        weightGrams: 1202500,
        buckets: [
          { grams: 300000, pieces: 3 },
          { grams: 302500, pieces: 1 },
        ],
      }),
      effectiveBusinessDate: '2999-01-01',
    });
    assert.equal(future.status, 422);
    assert.equal(future.body.code, 'EFFECTIVE_DATE_FUTURE');
    const key = randomUUID();
    const first = await c
      .send(
        `/inbound/${receipt.id}/corrections`,
        correctionBody(line.id, {
          packages: 4,
          weightGrams: 1202500,
          buckets: [
            { grams: 300000, pieces: 3 },
            { grams: 302500, pieces: 1 },
          ],
        }),
        key,
      )
      .expect(200);
    assert.deepEqual(await bucketPieces(c.db), [
      [300000, 3],
      [302500, 1],
    ]);
    // 同键重放不重复更正/不重复写桶。
    const replay = await c
      .send(
        `/inbound/${receipt.id}/corrections`,
        correctionBody(line.id, {
          packages: 4,
          weightGrams: 1202500,
          buckets: [
            { grams: 300000, pieces: 3 },
            { grams: 302500, pieces: 1 },
          ],
        }),
        key,
      )
      .expect(200);
    assert.equal(replay.body.data.id, first.body.data.id);
    assert.equal(
      Number(
        (await c.db.get('SELECT COUNT(*) AS n FROM document_corrections WHERE inbound_receipt_id=?', [receipt.id]))?.n,
      ),
      1,
    );
    const second = await c
      .send(
        `/inbound/${receipt.id}/corrections`,
        correctionBody(line.id, {
          packages: 2,
          weightGrams: 602500,
          buckets: [
            { grams: 300000, pieces: 1 },
            { grams: 302500, pieces: 1 },
          ],
          revision: 1,
          previousCorrectionId: first.body.data.id,
        }),
      )
      .expect(200);
    assert.equal(second.body.data.revision, 2);
    assert.deepEqual(await bucketPieces(c.db), [
      [300000, 1],
      [302500, 1],
    ]);
    assert.deepEqual(await aggregateStock(c.db), aggregateBefore);
    assert.equal(
      Number(
        (await c.db.get('SELECT correction_revision FROM inbound_receipts WHERE id=?', [receipt.id]))
          ?.correction_revision,
      ),
      2,
    );
    const audit = await c.db.get(
      "SELECT before_json,after_json FROM operation_log WHERE action='stock.correct' AND target_id=?",
      [first.body.data.id],
    );
    assert.ok(String(audit?.before_json).includes('pieceWeightGrams'));
    assert.ok(String(audit?.after_json).includes('pieceWeightGrams'));
    assert.ok(String(audit?.after_json).includes('"buckets"'));
    const bucketRows = await c.db.all(
      `SELECT correction_id,pieces_delta,pieces_before,pieces_after
      FROM stock_journal WHERE correction_id IN (?,?) AND inventory_layer='bucket' ORDER BY id`,
      [first.body.data.id, second.body.data.id],
    );
    assert.equal(bucketRows.length, 2);
    assert.deepEqual(
      bucketRows.map((row) => [Number(row.pieces_delta), Number(row.pieces_before), Number(row.pieces_after)]),
      [
        [1, 2, 3],
        [-2, 3, 1],
      ],
    );
    console.log('P3B2C_CORRECTION_CHAIN increase=1 zero=2 revisions=2 aggregate=unchanged audit=buckets');
  } finally {
    await c.dispose();
  }
});

test('P3-3b2c 混合单更正：聚合行只写聚合、件重行只写桶', async () => {
  const c = await inboundBucketFixture();
  try {
    const receipt = await c.record(
      [aggregateLine(2, 600000), pieceLine({ packages: 2, weightGrams: 602500, weights: [300000, 302500] })],
      'IN-B2C-MIXED-CORR',
    );
    assert.deepEqual(await aggregateStock(c.db), { packages: 8, weight_tonnes: '2.4000' });
    const lines = (await c.detail(receipt.id).expect(200)).body.data.lines;
    const aggregate = lines.find((line: { measureMode: string }) => line.measureMode !== 'piece_weight');
    const piece = lines.find((line: { measureMode: string }) => line.measureMode === 'piece_weight');
    const corrected = await c
      .send(`/inbound/${receipt.id}/corrections`, {
        expectedCorrectionRevision: 0,
        previousCorrectionId: null,
        reason: 'P3-3b2c 验收：混合单更正',
        lines: [
          { originalLineId: aggregate.id, packages: 1, weightGrams: 300000 },
          {
            originalLineId: piece.id,
            packages: 1,
            weightGrams: 302500,
            buckets: [
              { batchId: null, grade: null, pieceWeightGrams: 300000, pieces: 0 },
              { batchId: null, grade: null, pieceWeightGrams: 302500, pieces: 1 },
            ],
          },
        ],
      })
      .expect(200);
    assert.equal(corrected.body.data.lines.length, 2);
    assert.deepEqual(await aggregateStock(c.db), { packages: 7, weight_tonnes: '2.1000' });
    assert.deepEqual(await bucketPieces(c.db), [
      [300000, 0],
      [302500, 1],
    ]);
    const layers = await c.db.all(
      `SELECT inventory_layer,COUNT(*) AS n FROM stock_journal
      WHERE correction_id=? GROUP BY inventory_layer ORDER BY inventory_layer`,
      [corrected.body.data.id],
    );
    assert.deepEqual(
      layers.map((row) => ({ inventory_layer: row.inventory_layer, n: Number(row.n) })),
      [
        { inventory_layer: 'aggregate', n: 1 },
        { inventory_layer: 'bucket', n: 1 },
      ],
    );
    console.log('P3B2C_MIXED_CORRECTION aggregate=1 bucket=1 stock=7/2.1000');
  } finally {
    await c.dispose();
  }
});

test('P3-3b2c 同商品多行同桶键：按行归属更正，净额为零仍可撤销', async () => {
  const c = await inboundBucketFixture();
  try {
    const receipt = await c.record(
      [
        pieceLine({ packages: 1, weightGrams: 300000, weights: [300000] }),
        pieceLine({ packages: 1, weightGrams: 300000, weights: [300000] }),
      ],
      'IN-B2C-MULTILINE',
    );
    assert.deepEqual(await bucketPieces(c.db), [[300000, 2]]);
    const lines = (await c.detail(receipt.id).expect(200)).body.data.lines;
    assert.equal(lines.length, 2);
    const first = await c
      .send(
        `/inbound/${receipt.id}/corrections`,
        correctionBody(lines[1].id, {
          packages: 0,
          weightGrams: 0,
          buckets: [{ grams: 300000, pieces: 0 }],
        }),
      )
      .expect(200);
    assert.deepEqual(await bucketPieces(c.db), [[300000, 1]]);
    const summary = (await c.detail(receipt.id).expect(200)).body.data.corrections.lines;
    const line2 = summary.find((item: { originalLineId: string }) => item.originalLineId === lines[1].id);
    const line1 = summary.find((item: { originalLineId: string }) => item.originalLineId === lines[0].id);
    assert.deepEqual(
      line2.buckets.map((bucket: { original: { packages: number }; effective: { packages: number } }) => [
        bucket.original.packages,
        bucket.effective.packages,
      ]),
      [[1, 0]],
    );
    assert.deepEqual(
      line1.buckets.map((bucket: { original: { packages: number }; effective: { packages: number } }) => [
        bucket.original.packages,
        bucket.effective.packages,
      ]),
      [[1, 1]],
    );
    const second = await c
      .send(
        `/inbound/${receipt.id}/corrections`,
        correctionBody(lines[0].id, {
          packages: 0,
          weightGrams: 0,
          buckets: [{ grams: 300000, pieces: 0 }],
          revision: 1,
          previousCorrectionId: first.body.data.id,
        }),
      )
      .expect(200);
    assert.equal(second.body.data.revision, 2);
    assert.deepEqual(await bucketPieces(c.db), [[300000, 0]]);
    const preview = await c.preview(receipt.id).expect(200);
    assert.equal(preview.body.data.allowed, true);
    assert.deepEqual(preview.body.data.lines, []);
    await c
      .send(`/inbound/${receipt.id}/reverse`, {
        reason: 'P3-3b2c 验收：净额为零撤销',
        expectedToken: preview.body.data.token,
      })
      .expect(200);
    assert.equal(
      Number(
        (
          await c.db.get(
            `SELECT COUNT(*) AS n FROM stock_journal j
            WHERE j.inventory_layer='bucket'
              AND (j.inbound_receipt_id=? OR j.correction_id IN (SELECT id FROM document_corrections WHERE inbound_receipt_id=?))`,
            [receipt.id, receipt.id],
          )
        )?.n,
      ),
      4,
    );
    assert.equal(
      Number(
        (await c.db.get("SELECT COUNT(*) AS n FROM inventory_operations WHERE operation_type='inbound.reverse'"))?.n,
      ),
      1,
    );
    console.log('P3B2C_MULTILINE line_attribution=2 zero_net_reverse=200 no_stock_rows=true');
  } finally {
    await c.dispose();
  }
});

test('P3-3b2c 撤销阻断：后续桶动作/当前件数不一致，零写入', async () => {
  const c = await inboundBucketFixture();
  try {
    const downstreamDoc = await c.record(
      [pieceLine({ packages: 1, weightGrams: 300000, weights: [300000] })],
      'IN-B2C-BLOCK-DOWNSTREAM',
    );
    const operationId = randomUUID();
    await c.db.run(
      `INSERT INTO inventory_operations(id,operation_type,target_id,reason,actor,created_at)
      VALUES(?,?,?,?,?,UTC_TIMESTAMP(3))`,
      [operationId, 'stock.adjust', 'bucket-adjust-test', 'P3-3b2c 后续动作', actor.username],
    );
    await c.db.run(
      `INSERT INTO stock_journal(operation_id,inbound_receipt_id,warehouse_code,owner_code,product_code,product_id,
        inventory_layer,pieces_delta,piece_weight_grams,pieces_before,pieces_after,
        packages_delta,tonnes_delta,packages_before,packages_after,tonnes_before,tonnes_after,
        effective_date,effective_date_source,created_at)
      SELECT ?,NULL,b.warehouse_code,b.owner_code,p.code,b.product_id,'bucket',1,b.piece_weight_grams,b.pieces,b.pieces+1,
        0,0,0,0,0,0,UTC_DATE(),'operation',UTC_TIMESTAMP(3)
      FROM stock_buckets b JOIN master_products p ON p.id=b.product_id
      WHERE b.piece_weight_grams=300000
        AND b.product_id=(SELECT id FROM master_products WHERE code='ACR-032') AND b.is_shadow=0`,
      [operationId],
    );
    const downstreamPreview = await c.preview(downstreamDoc.id).expect(200);
    assert.equal(downstreamPreview.body.data.allowed, false);
    assert.ok(
      downstreamPreview.body.data.blockers.some(
        (blocker: { code: string }) => blocker.code === 'DOWNSTREAM_DEPENDENCY',
      ),
    );
    const blocked = await c.send(`/inbound/${downstreamDoc.id}/reverse`, {
      reason: 'P3-3b2c 验收：有后续动作',
      expectedToken: downstreamPreview.body.data.token,
    });
    assert.equal(blocked.status, 409);
    assert.equal(
      (await c.db.get('SELECT status,posting_state FROM inbound_receipts WHERE id=?', [downstreamDoc.id]))?.status,
      'confirmed',
    );
    const mismatchDoc = await c.record(
      [pieceLine({ packages: 1, weightGrams: 302500, weights: [302500] })],
      'IN-B2C-BLOCK-MISMATCH',
    );
    await c.db.run(
      "UPDATE stock_buckets SET pieces=9 WHERE piece_weight_grams=302500 AND product_id=(SELECT id FROM master_products WHERE code='ACR-032') AND is_shadow=0",
    );
    const mismatchPreview = await c.preview(mismatchDoc.id).expect(200);
    assert.equal(mismatchPreview.body.data.allowed, false);
    assert.ok(
      mismatchPreview.body.data.blockers.some(
        (blocker: { code: string }) => blocker.code === 'STOCK_EVIDENCE_MISMATCH',
      ),
    );
    console.log('P3B2C_REVERSE_BLOCK downstream=blocked mismatch=blocked status=confirmed');
  } finally {
    await c.dispose();
  }
});

test('P3-3b2c 有批次/等级的原桶键撤销与更正保持完整桶键', async () => {
  const c = await inboundBucketFixture();
  try {
    const product = (await c.db.get("SELECT id,owner_code FROM master_products WHERE code='ACR-032'"))!;
    const batch = await createBatch(
      c.db,
      { ownerCode: String(product.owner_code), productId: String(product.id), batchNo: 'B-B2C-001' },
      actor,
    );
    const receipt = await c.record(
      [
        pieceLine({
          packages: 2,
          weightGrams: 611000,
          weights: [305500, 305500],
          batchId: batch.id,
          grade: '合格品',
        }),
      ],
      'IN-B2C-BATCH',
    );
    const line = (await c.detail(receipt.id).expect(200)).body.data.lines[0];
    const correction = await c
      .send(
        `/inbound/${receipt.id}/corrections`,
        correctionBody(line.id, {
          packages: 1,
          weightGrams: 305500,
          buckets: [{ grams: 305500, pieces: 1, batchId: batch.id, grade: '合格品' }],
        }),
      )
      .expect(200);
    assert.deepEqual(
      correction.body.data.lines[0].buckets.map(
        (bucket: { batchId: string; grade: string; pieceWeightGrams: number }) => [
          bucket.batchId,
          bucket.grade,
          bucket.pieceWeightGrams,
        ],
      ),
      [[batch.id, '合格品', 305500]],
    );
    const preview = await c.preview(receipt.id).expect(200);
    const bucketLine = preview.body.data.lines.find((item: { layer: string }) => item.layer === 'bucket');
    assert.equal(bucketLine.batchId, batch.id);
    assert.equal(bucketLine.batchNo, 'B-B2C-001');
    assert.equal(bucketLine.grade, '合格品');
    assert.equal(bucketLine.pieceWeightGrams, 305500);
    assert.equal(bucketLine.piecesDelta, -1);
    console.log('P3B2C_BATCH_KEY batch/grade/grams=preserved correction=1 reverse=-1');
  } finally {
    await c.dispose();
  }
});
