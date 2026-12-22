import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import {
  BucketGroupInputError,
  JSON_BODY_BYTES,
  PAYLOAD_TOO_LARGE_MESSAGE,
  actualQuantitySchema,
  bucketGroupsSchema,
  customFieldsInputSchema,
  jsonBodyLimitBytes,
  jsonBodyLimitClass,
  normalizeBucketGroups,
  payloadTooLargeMessage,
  shipmentListSchema,
  type BucketGroup,
  type Detail,
} from '@wms/contracts';
import { actor, fixture } from './fixture.ts';
import { createInbound } from '../src/features/inbound/create.ts';
import { confirmInbound } from '../src/features/inbound/confirm.ts';
import { createBatch } from '../src/features/batches/service.ts';
import {
  bucketChangesFor,
  bucketMatchesPlanLimit,
  validateBucketActuals,
  type OutboundBucketLineMeta,
} from '../src/features/outbound/bucket-actuals.ts';
import { resolveLineBuckets } from '../src/features/outbound/actuals.ts';

const origin = 'http://127.0.0.1:5173';
const MAX_BUCKETS = 10_000;

function expectBucketError(fn: () => void, code: string): void {
  assert.throws(fn, (error: unknown) => error instanceof BucketGroupInputError && error.code === code);
}

test('R1 F16 端点上限单一事实源：按方法与路径白名单分类，未知/不匹配一律 normal 不放大', () => {
  const expected: Array<[string, string, keyof typeof JSON_BODY_BYTES]> = [
    ['POST', '/api/v1/inbound', 'inboundCreate'],
    ['POST', '/outbound', 'plan'],
    ['PATCH', '/api/v1/outbound/o1', 'plan'],
    ['PATCH', '/outbound/o1/plan', 'plan'],
    ['POST', '/outbound/o1/plan-changes', 'plan'],
    ['POST', '/outbound/o1/confirm', 'bucketCommand'],
    ['POST', '/outbound/o1/shipments', 'bucketCommand'],
    ['POST', '/inbound/r1/corrections', 'bucketCommand'],
    ['POST', '/outbound/o1/corrections', 'bucketCommand'],
    ['POST', '/outbound/o1/work-sessions', 'workList'],
    ['POST', '/outbound/o1/work-sessions/s1/items', 'workList'],
    ['POST', '/outbound/o1/work-sessions/s1/items/i1/replace', 'workList'],
    ['POST', '/outbound/o1/work-sessions/s1/save', 'workList'],
    ['POST', '/outbound/o1/scan-records/batch', 'bulk'],
    ['POST', '/master/options/legacy/preview', 'bulk'],
    ['POST', '/master/options/legacy/apply', 'bulk'],
    ['POST', '/master-data/options/legacy/preview', 'bulk'],
    ['POST', '/master-data/options/legacy/apply', 'bulk'],
    ['POST', '/api/v1/web/exports', 'exports'],
    ['POST', '/stock/peek', 'stockPeek'],
    ['POST', '/outbound/o1/complete', 'normal'],
    ['POST', '/outbound/o1/short-close', 'normal'],
    ['POST', '/unknown-route', 'normal'],
    ['GET', '/outbound/o1/confirm', 'normal'],
    ['POST', '/outbound/o1/confirm/extra', 'normal'],
    ['POST', '/inbound/r1/confirm', 'normal'],
    ['POST', '/outbound/', 'plan'],
    ['POST', '/outbound/o1/plan?x=1', 'plan'],
  ];
  for (const [method, path, limitClass] of expected) {
    assert.equal(jsonBodyLimitClass(method, path), limitClass, `${method} ${path}`);
    assert.equal(jsonBodyLimitBytes(method, path), JSON_BODY_BYTES[limitClass], `${method} ${path}`);
  }
  assert.equal(JSON_BODY_BYTES.normal, 10 * 1024);
  assert.equal(JSON_BODY_BYTES.plan, 8 * 1024 * 1024);
  assert.equal(JSON_BODY_BYTES.inboundCreate, 8 * 1024 * 1024);
  assert.equal(JSON_BODY_BYTES.bucketCommand, 192 * 1024 * 1024);
  assert.equal(JSON_BODY_BYTES.workList, 1 * 1024 * 1024);
  assert.equal(JSON_BODY_BYTES.bulk, 256 * 1024);
  assert.equal(JSON_BODY_BYTES.exports, 6 * 1024 * 1024);
  assert.equal(JSON_BODY_BYTES.stockPeek, 256 * 1024);
  assert.equal(
    PAYLOAD_TOO_LARGE_MESSAGE,
    '本次提交内容过大，未提交；已填写的内容仍在，请适当精简后重试。',
  );
  assert.ok(!PAYLOAD_TOO_LARGE_MESSAGE.includes('分批'));
  assert.equal(payloadTooLargeMessage('bucketCommand', 999, 888), PAYLOAD_TOO_LARGE_MESSAGE);
  // 业务数量上限不因请求上限改变。
  assert.equal(MAX_BUCKETS, 10_000);
});

test('R1 F16 自定义字段请求侧定界：≤200 键、每个对象序列化 ≤64KiB、键/值受契约约束', () => {
  const ok200 = Object.fromEntries(Array.from({ length: 200 }, (_, i) => [`a${String(i).padStart(3, '0')}`, '值']));
  assert.equal(customFieldsInputSchema.safeParse(ok200).success, true);
  const tooMany = { ...ok200, zlast: '多一项' };
  assert.equal(customFieldsInputSchema.safeParse(tooMany).success, false);
  assert.equal(customFieldsInputSchema.safeParse({ BadKey: 'x' }).success, false);
  assert.equal(customFieldsInputSchema.safeParse({ ok: '长'.repeat(501) }).success, false);
  const oversized = Object.fromEntries(
    Array.from({ length: 22 }, (_, i) => [`c${String(i).padStart(2, '0')}`, '\u0001'.repeat(500)]),
  );
  assert.ok(Buffer.byteLength(JSON.stringify(oversized), 'utf8') > 64 * 1024);
  assert.equal(customFieldsInputSchema.safeParse(oversized).success, false);
  assert.equal(customFieldsInputSchema.safeParse(null).success, true);
  assert.equal(customFieldsInputSchema.safeParse(undefined).success, true);
});

test('R1 F17 契约：bucketGroups 10,000 桶/行、10,001 拒绝、旧 buckets 200 兼容且完整身份不丢失', () => {
  const amounts = Array.from({ length: MAX_BUCKETS }, (_, i) => [100 + i * 100, 1] as [number, number]);
  assert.ok(amounts[MAX_BUCKETS - 1]![0] <= 2_000_000);
  const tenK: BucketGroup[] = [
    { batchId: '11111111-1111-4111-8111-111111111111', grade: '优等品', amounts },
  ];
  assert.equal(bucketGroupsSchema.safeParse(tenK).success, true);
  const over = [...tenK, { batchId: null, grade: null, amounts: [[300000, 1] as [number, number]] }];
  assert.equal(bucketGroupsSchema.safeParse(over).success, false);
  const oneMore = [{ ...tenK[0]!, amounts: [...amounts, [2_000_000, 1] as [number, number]] }];
  assert.equal(bucketGroupsSchema.safeParse(oneMore).success, false);
  // 两组各自在组上限内，但扁平总数超过 10,000：共享 refine 拒绝。
  const split = [
    { batchId: null, grade: null, amounts: Array.from({ length: 5001 }, (_, i) => [100 + i * 100, 1]) },
    { batchId: '11111111-1111-4111-8111-111111111111', grade: null, amounts: Array.from({ length: 5001 }, (_, i) => [100 + i * 100, 1]) },
  ];
  assert.equal(bucketGroupsSchema.safeParse(split).success, false);
  const legacy = Array.from({ length: 200 }, (_, i) => ({
    batchId: null,
    grade: null,
    pieceWeightGrams: 100 + i * 100,
    pieces: 1,
  }));
  const base = {
    lineId: 'L1',
    lineDisposition: 'shipped',
    actualPackages: 1,
    actualWeightGrams: 300000,
  };
  assert.equal(actualQuantitySchema.safeParse({ ...base, buckets: legacy }).success, true);
  assert.equal(actualQuantitySchema.safeParse({ ...base, buckets: [...legacy, legacy[0]!] }).success, false);
  assert.equal(actualQuantitySchema.safeParse({ ...base, bucketGroups: tenK }).success, true);
});

test('R1 F17 共享规范化：完整 (batchId,grade,grams) 唯一、同批级不拆组、确认正整数/更正允许 0', () => {
  const A = '11111111-1111-4111-8111-111111111111';
  const B = '22222222-2222-4222-8222-222222222222';
  const normalized = normalizeBucketGroups(
    [
      { batchId: A, grade: ' 优等品 ', amounts: [[300000, 1], [302500, 2]] },
      { batchId: A, grade: '合格品', amounts: [[300000, 1]] },
      { batchId: B, grade: '优等品', amounts: [[300000, 1]] },
      { batchId: null, grade: null, amounts: [[300000, 1]] },
    ],
    { positive: true },
  );
  assert.deepEqual(
    normalized.map((bucket) => [bucket.batchId, bucket.grade, bucket.pieceWeightGrams, bucket.pieces]),
    [
      [A, '优等品', 300000, 1],
      [A, '优等品', 302500, 2],
      [A, '合格品', 300000, 1],
      [B, '优等品', 300000, 1],
      [null, null, 300000, 1],
    ],
  );
  assert.equal(
    normalizeBucketGroups([{ batchId: null, grade: '  ', amounts: [[300000, 0]] }], { positive: false })[0]!.grade,
    null,
  );
  expectBucketError(
    () => normalizeBucketGroups([{ batchId: A, grade: '优等品', amounts: [[300000, 0]] }], { positive: true }),
    'BUCKET_KEY_INVALID',
  );
  expectBucketError(
    () =>
      normalizeBucketGroups(
        [
          { batchId: A, grade: '优等品', amounts: [[300000, 1]] },
          { batchId: A, grade: '优等品', amounts: [[302500, 1]] },
        ],
        { positive: true },
      ),
    'BUCKET_KEY_INVALID',
  );
  expectBucketError(
    () =>
      normalizeBucketGroups(
        [{ batchId: A, grade: '优等品', amounts: [[300000, 1], [300000, 2]] }],
        { positive: true },
      ),
    'BUCKET_KEY_INVALID',
  );
  expectBucketError(
    () => normalizeBucketGroups([{ batchId: null, grade: '合格品', amounts: [[300000, 1]] }], { positive: true }),
    'BUCKET_SCOPE_MISMATCH',
  );
  const tooMany = [{ batchId: null, grade: null, amounts: Array.from({ length: 10_001 }, () => [300000, 1] as [number, number]) }];
  expectBucketError(() => normalizeBucketGroups(tooMany, { positive: true }), 'BUCKET_KEY_INVALID');
  // 确认同键二选一：同时带旧/新形状在归一入口直接拒绝。
  assert.throws(
    () =>
      resolveLineBuckets({
        buckets: [{ batchId: null, grade: null, pieceWeightGrams: 300000, pieces: 1 }],
        bucketGroups: [{ batchId: A, grade: '优等品', amounts: [[300000, 1]] }],
      }),
    (error: unknown) => (error as { code?: string }).code === 'BUCKET_KEY_INVALID',
  );
});

test('R1 F17 D3 规则纯函数：未指定维度通配、明确维度精确、仅指定等级（065 合并后）按等级精确且批次不限', () => {
  const A = '11111111-1111-4111-8111-111111111111';
  const B = '22222222-2222-4222-8222-222222222222';
  const wildcardPlan = { batchId: null, grade: null };
  for (const actual of [
    { batchId: A, grade: '优等品' },
    { batchId: A, grade: null },
    { batchId: B, grade: '一等品' },
    { batchId: null, grade: null },
  ])
    assert.equal(bucketMatchesPlanLimit(actual, wildcardPlan), true, JSON.stringify(actual));
  // 实际桶“无批号有等级”永远非法，即使计划未限制。
  assert.equal(bucketMatchesPlanLimit({ batchId: null, grade: '优等品' }, wildcardPlan), false);
  // 仅指定批号：等级通配；不得串到其他批号或未分批。
  const batchPlan = { batchId: A, grade: null };
  assert.equal(bucketMatchesPlanLimit({ batchId: A, grade: '优等品' }, batchPlan), true);
  assert.equal(bucketMatchesPlanLimit({ batchId: A, grade: null }, batchPlan), true);
  assert.equal(bucketMatchesPlanLimit({ batchId: B, grade: '优等品' }, batchPlan), false);
  assert.equal(bucketMatchesPlanLimit({ batchId: null, grade: null }, batchPlan), false);
  // 批号+等级都指定：精确匹配。
  const bothPlan = { batchId: A, grade: '合格品' };
  assert.equal(bucketMatchesPlanLimit({ batchId: A, grade: '合格品' }, bothPlan), true);
  assert.equal(bucketMatchesPlanLimit({ batchId: A, grade: '优等品' }, bothPlan), false);
  assert.equal(bucketMatchesPlanLimit({ batchId: B, grade: '合格品' }, bothPlan), false);
  assert.equal(bucketMatchesPlanLimit({ batchId: A, grade: null }, bothPlan), false);
  // 仅指定等级（R1 独立库无 065，不能创建真实计划行；纯函数/注入行元数据覆盖）：等级精确、批次不限。
  const gradeOnlyPlan = { batchId: null, grade: '合格品' };
  assert.equal(bucketMatchesPlanLimit({ batchId: A, grade: '合格品' }, gradeOnlyPlan), true);
  assert.equal(bucketMatchesPlanLimit({ batchId: B, grade: '合格品' }, gradeOnlyPlan), true);
  assert.equal(bucketMatchesPlanLimit({ batchId: null, grade: null }, gradeOnlyPlan), false);
  assert.equal(bucketMatchesPlanLimit({ batchId: A, grade: '优等品' }, gradeOnlyPlan), false);
  assert.equal(bucketMatchesPlanLimit({ batchId: null, grade: '合格品' }, gradeOnlyPlan), false);

  // 注入 line meta（planBatchId=null, planGrade='合格品'）验证确认校验与扣减键仍为实际桶自身身份。
  const row: OutboundBucketLineMeta = {
    lineId: 'line-1',
    measureMode: 'piece_weight',
    productCode: 'ACR-032',
    productId: '33333333-3333-4333-8333-333333333333',
    ownerCode: 'DEMO-SUPPLIER',
    batchId: null,
    grade: '合格品',
  };
  const order = { id: 'order-1', ownerCode: 'DEMO-SUPPLIER' } as unknown as Detail;
  const meta = new Map([[row.lineId, row]]);
  const lineFor = (batchId: string | null, grade: string | null) => ({
    lineId: 'line-1',
    lineNo: 1,
    disposition: 'shipped' as const,
    actualPackages: 1,
    actualWeightGrams: 300000,
    notShippedReason: null,
    buckets: [{ batchId, grade, pieceWeightGrams: 300000, pieces: 1 }],
  });
  validateBucketActuals(order, [lineFor(A, '合格品')], meta);
  validateBucketActuals(order, [lineFor(B, '合格品')], meta);
  assert.throws(
    () => validateBucketActuals(order, [lineFor(A, '优等品')], meta),
    (error: unknown) => (error as { code?: string }).code === 'BUCKET_SCOPE_MISMATCH',
  );
  assert.throws(
    () => validateBucketActuals(order, [lineFor(null, null)], meta),
    (error: unknown) => (error as { code?: string }).code === 'BUCKET_SCOPE_MISMATCH',
  );
  const changes = bucketChangesFor(order, [lineFor(B, '合格品')], meta);
  assert.deepEqual(
    changes.map((change) => [change.batchId, change.grade, change.pieceWeightGrams, change.piecesDelta]),
    [[B, '合格品', 300000, -1]],
  );
});

test('R1 F17 真实链路：未限制/仅批/批+级 D3 候选、同重跨批级确认、bucketGroups 更正与撤销、批号回读', async () => {
  const c = await fixture();
  const web = request.agent(c.app);
  try {
    await web
      .post('/api/v1/auth/login')
      .send({ username: 'owner', password: 'test-only-password', channel: 'web' })
      .expect(200);
    const product = (await c.db.get("SELECT id,owner_code FROM master_products WHERE code='ACR-032'"))!;
    const batchA = await createBatch(
      c.db,
      { ownerCode: String(product.owner_code), productId: String(product.id), batchNo: 'R1-B-A' },
      actor,
    );
    const batchB = await createBatch(
      c.db,
      { ownerCode: String(product.owner_code), productId: String(product.id), batchNo: 'R1-B-B' },
      actor,
    );
    const seed = async (batchId: string | null, grade: string | null, weights: number[]) => {
      const receipt = await createInbound(
        c.db,
        {
          receiptNo: `R1-F17-${randomUUID().slice(0, 8)}`,
          supplierCode: 'DEMO-SUPPLIER',
          warehouseCode: 'DEMO-WH',
          lines: [
            {
              productCode: 'ACR-032',
              packages: weights.length,
              weightGrams: weights.reduce((sum, value) => sum + value, 0),
              measureMode: 'piece_weight',
              ...(batchId ? { batchId } : {}),
              ...(grade ? { grade } : {}),
              pieceWeightsGrams: weights,
            },
          ],
        },
        randomUUID(),
        actor,
      );
      await confirmInbound(c.db, receipt.id, randomUUID(), actor);
    };
    await seed(batchA.id, '优等品', [300000, 300000]);
    await seed(batchA.id, '合格品', [300000, 300000, 302500]);
    await seed(batchB.id, '一等品', [300000, 302500]);
    await seed(null, null, [300000, 300000]);

    const post = (path: string, input: object, key = randomUUID()) =>
      web.post(`/api/v1${path}`).set('Origin', origin).set('Idempotency-Key', key).send(input);
    const create = async (lines: object[]) =>
      (await post('/outbound', {
        customerCode: 'DEMO-CUST-1',
        ownerCode: 'DEMO-SUPPLIER',
        warehouseCode: 'DEMO-WH',
        vehicleNo: 'R1-D3',
        lines,
      }).expect(200)).body.data as Detail;
    const options = async (id: string) =>
      (await web.get(`/api/v1/outbound/${id}/bucket-options`).set('Origin', origin).expect(200)).body.data;
    const stockRows = async () =>
      (
        await c.db.all(
          `SELECT batch_id AS batchId,grade,piece_weight_grams AS grams,pieces FROM stock_buckets
           WHERE product_id=? AND is_shadow=0 AND pieces>0
           ORDER BY batch_key,grade_key,piece_weight_grams`,
          [String(product.id)],
        )
      ).map((row) => [row.batchId ?? null, row.grade ?? null, Number(row.grams), Number(row.pieces)]);
    const stockKey = (rows: unknown[][], batchId: string | null, grade: string | null, grams: number) =>
      rows.find((row) => row[0] === batchId && row[1] === grade && row[2] === grams)?.[3] ?? 0;

    const wild = await create([
      { productCode: 'ACR-032', plannedPackages: 4, plannedWeightGrams: 1200000, measureMode: 'piece_weight' },
    ]);
    const batchOnly = await create([
      {
        productCode: 'ACR-032',
        plannedPackages: 2,
        plannedWeightGrams: 602500,
        measureMode: 'piece_weight',
        batchId: batchA.id,
      },
    ]);
    const exact = await create([
      {
        productCode: 'ACR-032',
        plannedPackages: 1,
        plannedWeightGrams: 302500,
        measureMode: 'piece_weight',
        batchId: batchA.id,
        grade: '合格品',
      },
    ]);

    // 未限制：候选为全部实际桶，每桶携带自身实际 batchId/batchNo/grade；同重不同批/级不碰撞。
    const wildOptions = await options(wild.id);
    const wildBuckets = wildOptions.lines[0].buckets as Array<{
      id: string;
      batchId: string | null;
      batchNo: string | null;
      grade: string | null;
      pieceWeightGrams: number;
      pieces: number;
    }>;
    assert.equal(wildOptions.lines[0].batchId, null);
    assert.equal(wildOptions.lines[0].grade, null);
    assert.equal(new Set(wildBuckets.map((bucket) => bucket.id)).size, wildBuckets.length, '稳定 id 唯一');
    assert.equal(wildBuckets.length, 6);
    const sameWeight = wildBuckets.filter((bucket) => bucket.pieceWeightGrams === 300000);
    assert.equal(sameWeight.length, 4);
    assert.deepEqual(
      sameWeight
        .map((bucket) => [bucket.batchId, bucket.batchNo, bucket.grade, bucket.pieces])
        .sort((left, right) => JSON.stringify(left).localeCompare(JSON.stringify(right))),
      [
        [null, null, null, 2],
        [batchA.id, 'R1-B-A', '优等品', 2],
        [batchA.id, 'R1-B-A', '合格品', 2],
        [batchB.id, 'R1-B-B', '一等品', 1],
      ].sort((left, right) => JSON.stringify(left).localeCompare(JSON.stringify(right))),
    );
    // 仅指定批号：该批全部等级可选，其他批/未分批不得出现。
    const batchOptions = await options(batchOnly.id);
    assert.equal(batchOptions.lines[0].batchId, batchA.id);
    assert.ok(
      (batchOptions.lines[0].buckets as Array<{ batchId: string | null }>).every(
        (bucket) => bucket.batchId === batchA.id,
      ),
    );
    assert.deepEqual(
      (batchOptions.lines[0].buckets as Array<{ grade: string | null; pieceWeightGrams: number }>)
        .map((bucket) => [bucket.grade, bucket.pieceWeightGrams])
        .sort(),
      [
        ['优等品', 300000],
        ['合格品', 300000],
        ['合格品', 302500],
      ].sort(),
    );
    // 批号+等级：只含该批该级。
    const exactOptions = await options(exact.id);
    assert.deepEqual(
      (exactOptions.lines[0].buckets as Array<{ batchId: string | null; grade: string | null; pieceWeightGrams: number }>).map(
        (bucket) => [bucket.batchId, bucket.grade, bucket.pieceWeightGrams],
      ),
      [
        [batchA.id, '合格品', 300000],
        [batchA.id, '合格品', 302500],
      ],
    );

    const beforeInvalid = await stockRows();
    // 计划仅指定批号 A：选批号 B 的实际桶 → 422 零写入。
    const wrongBatch = await post(`/outbound/${batchOnly.id}/confirm`, {
      revision: batchOnly.revision,
      digest: batchOnly.digest,
      lines: [
        {
          lineId: batchOnly.lines[0]!.id,
          actualPackages: 1,
          actualWeightGrams: 300000,
          bucketGroups: [{ batchId: batchB.id, grade: '一等品', amounts: [[300000, 1]] }],
        },
      ],
    });
    assert.equal(wrongBatch.status, 422);
    assert.equal(wrongBatch.body.code, 'BUCKET_SCOPE_MISMATCH');
    // 计划精确 A+合格品：选同批其他等级 → 422 零写入。
    const wrongGrade = await post(`/outbound/${exact.id}/confirm`, {
      revision: exact.revision,
      digest: exact.digest,
      lines: [
        {
          lineId: exact.lines[0]!.id,
          actualPackages: 1,
          actualWeightGrams: 300000,
          bucketGroups: [{ batchId: batchA.id, grade: '优等品', amounts: [[300000, 1]] }],
        },
      ],
    });
    assert.equal(wrongGrade.status, 422);
    assert.equal(wrongGrade.body.code, 'BUCKET_SCOPE_MISMATCH');
    // 同一行旧/新形状同时出现 → 422；确认 0 件桶 → 422；均零写入。
    const bothShapes = await post(`/outbound/${exact.id}/confirm`, {
      revision: exact.revision,
      digest: exact.digest,
      lines: [
        {
          lineId: exact.lines[0]!.id,
          actualPackages: 1,
          actualWeightGrams: 300000,
          buckets: [{ batchId: batchA.id, grade: '合格品', pieceWeightGrams: 300000, pieces: 1 }],
          bucketGroups: [{ batchId: batchA.id, grade: '合格品', amounts: [[300000, 1]] }],
        },
      ],
    });
    assert.equal(bothShapes.status, 422);
    assert.equal(bothShapes.body.code, 'BUCKET_KEY_INVALID');
    const zeroPiece = await post(`/outbound/${exact.id}/confirm`, {
      revision: exact.revision,
      digest: exact.digest,
      lines: [
        {
          lineId: exact.lines[0]!.id,
          actualPackages: 1,
          actualWeightGrams: 300000,
          bucketGroups: [{ batchId: batchA.id, grade: '合格品', amounts: [[300000, 0]] }],
        },
      ],
    });
    assert.equal(zeroPiece.status, 422);
    assert.equal(zeroPiece.body.code, 'BUCKET_KEY_INVALID');
    assert.deepEqual(await stockRows(), beforeInvalid);

    // 未限制行：同件重 300000 跨批号/等级四个实际桶独立提交并各自扣减。
    const wildBody = {
      revision: wild.revision,
      digest: wild.digest,
      lines: [
        {
          lineId: wild.lines[0]!.id,
          actualPackages: 4,
          actualWeightGrams: 1200000,
          bucketGroups: [
            { batchId: batchA.id, grade: '优等品', amounts: [[300000, 1]] },
            { batchId: batchA.id, grade: '合格品', amounts: [[300000, 1]] },
            { batchId: batchB.id, grade: '一等品', amounts: [[300000, 1]] },
            { batchId: null, grade: null, amounts: [[300000, 1]] },
          ],
        },
      ],
    };
    const wildKey = randomUUID();
    await post(`/outbound/${wild.id}/confirm`, wildBody, wildKey).expect(200);
    // 同键同正文重放返回原结果，不重复扣桶。
    await post(`/outbound/${wild.id}/confirm`, wildBody, wildKey).expect(200);
    const afterWild = await stockRows();
    assert.equal(stockKey(afterWild, batchA.id, '优等品', 300000), 1);
    assert.equal(stockKey(afterWild, batchA.id, '合格品', 300000), 1);
    assert.equal(stockKey(afterWild, batchB.id, '一等品', 300000), 0);
    assert.equal(stockKey(afterWild, null, null, 300000), 1);
    for (const [batchId, grade] of [
      [batchA.id, '优等品'],
      [batchA.id, '合格品'],
      [batchB.id, '一等品'],
      [null, null],
    ] as const) {
      const journal = await c.db.get(
        `SELECT COALESCE(SUM(pieces_delta),0) AS delta, COUNT(*) AS n FROM stock_journal
         WHERE order_id=? AND inventory_layer='bucket' AND batch_id <=> ? AND grade <=> ? AND piece_weight_grams=300000`,
        [wild.id, batchId, grade],
      );
      assert.equal(Number(journal?.delta), -1, `${String(batchId)}/${String(grade)}`);
      assert.equal(Number(journal?.n), 1);
    }
    // 发货记录返回实际桶身份与业务批号 batchNo。
    const shipments = shipmentListSchema.parse(
      (await web.get(`/api/v1/outbound/${wild.id}/shipments`).set('Origin', origin).expect(200)).body.data,
    );
    const shippedBuckets = shipments.items[0]!.lines[0]!.buckets;
    assert.deepEqual(
      shippedBuckets
        .map((bucket) => [bucket.batchId, bucket.batchNo, bucket.grade, bucket.pieces])
        .sort((left, right) => JSON.stringify(left).localeCompare(JSON.stringify(right))),
      [
        [null, null, null, 1],
        [batchA.id, 'R1-B-A', '优等品', 1],
        [batchA.id, 'R1-B-A', '合格品', 1],
        [batchB.id, 'R1-B-B', '一等品', 1],
      ].sort((left, right) => JSON.stringify(left).localeCompare(JSON.stringify(right))),
    );

    // 计划仅指定批号 A：同身份组两个不同件重一次提交（A 批合格品的两个实际桶）。
    const batchBody = {
      revision: batchOnly.revision,
      digest: batchOnly.digest,
      lines: [
        {
          lineId: batchOnly.lines[0]!.id,
          actualPackages: 2,
          actualWeightGrams: 602500,
          bucketGroups: [{ batchId: batchA.id, grade: '合格品', amounts: [[300000, 1], [302500, 1]] }],
        },
      ],
    };
    await post(`/outbound/${batchOnly.id}/confirm`, batchBody).expect(200);
    const afterBatch = await stockRows();
    assert.equal(stockKey(afterBatch, batchA.id, '合格品', 300000), 0);
    assert.equal(stockKey(afterBatch, batchA.id, '合格品', 302500), 0);
    assert.equal(stockKey(afterBatch, batchB.id, '一等品', 302500), 1, '未选实际桶不受影响');

    // 更正：bucketGroups 全量绝对件数（未列出原桶=0）；只动目标桶，并以完整实际身份回写流水与证据。
    const wildCurrent = (await web.get(`/api/v1/outbound/${wild.id}`).set('Origin', origin).expect(200)).body
      .data as Detail;
    const wildShipmentId = shipments.items[0]!.lines[0]!.shipmentLineId;
    const corrected = await post(`/outbound/${wild.id}/corrections`, {
      expectedCorrectionRevision: wildCurrent.corrections!.revision,
      previousCorrectionId: wildCurrent.corrections!.latest?.id ?? null,
      reason: 'R1 F17 更正目标桶，未列出原桶按零',
      lines: [
        {
          originalLineId: wild.lines[0]!.id,
          shipmentLineId: wildShipmentId,
          packages: 2,
          weightGrams: 600000,
          bucketGroups: [{ batchId: batchA.id, grade: '优等品', amounts: [[300000, 2]] }],
        },
      ],
    }).expect(200);
    assert.equal(corrected.body.data.lines[0].buckets.length, 4);
    assert.ok(
      corrected.body.data.lines[0].buckets.every(
        (bucket: { batchNo: string | null; batchId: string | null }) =>
          bucket.batchId == null ? bucket.batchNo === null : typeof bucket.batchNo === 'string' && bucket.batchNo.length > 0,
      ),
      '更正记录桶返回业务批号，不依赖计划行',
    );
    const afterCorrection = await stockRows();
    assert.equal(stockKey(afterCorrection, batchA.id, '优等品', 300000), 0);
    assert.equal(stockKey(afterCorrection, batchA.id, '合格品', 300000), 1);
    assert.equal(stockKey(afterCorrection, batchB.id, '一等品', 300000), 1);
    assert.equal(stockKey(afterCorrection, null, null, 300000), 2);
    const correctedDetail = (await web.get(`/api/v1/outbound/${wild.id}`).set('Origin', origin).expect(200)).body
      .data as Detail;
    const summaryBuckets = correctedDetail.corrections!.lines[0]!.buckets;
    assert.ok(summaryBuckets.every((bucket) => bucket.batchNo !== null || bucket.batchId === null));
    assert.equal(
      summaryBuckets.find((bucket) => bucket.batchId === batchB.id && bucket.pieceWeightGrams === 300000)?.batchNo,
      'R1-B-B',
    );

    // 撤销：按有效实际桶键回补（不依赖客户端桶列表）。
    const revokeOrder = await create([
      { productCode: 'ACR-032', plannedPackages: 1, plannedWeightGrams: 300000, measureMode: 'piece_weight' },
    ]);
    await post(`/outbound/${revokeOrder.id}/confirm`, {
      revision: revokeOrder.revision,
      digest: revokeOrder.digest,
      lines: [
        {
          lineId: revokeOrder.lines[0]!.id,
          actualPackages: 1,
          actualWeightGrams: 300000,
          bucketGroups: [{ batchId: null, grade: null, amounts: [[300000, 1]] }],
        },
      ],
    }).expect(200);
    assert.equal(stockKey(await stockRows(), null, null, 300000), 1);
    const lifecycle = await web
      .get(`/api/v1/outbound/${revokeOrder.id}/lifecycle`)
      .set('Origin', origin)
      .expect(200);
    await post(`/outbound/${revokeOrder.id}/reverse`, {
      reason: 'R1 F17 撤销按实际桶回补',
      expectedToken: lifecycle.body.data.token,
    }).expect(200);
    assert.equal(stockKey(await stockRows(), null, null, 300000), 2);

    // F16 真实 HTTP：bucketCommand 端点接受超过旧 8MiB 暂定值的 JSON（未登录只到鉴权，不是 413）；
    // 同一大 body 发到未列入白名单的写路由仍按 normal 10KiB 拒绝。
    const anonymous = request(c.app);
    const overOldTentative = { payload: 'x'.repeat(9 * 1024 * 1024) };
    const acceptedByCommand = await anonymous
      .post(`/api/v1/outbound/${wild.id}/confirm`)
      .set('Origin', origin)
      .send(overOldTentative);
    assert.notEqual(acceptedByCommand.status, 413);
    assert.ok([401, 403].includes(acceptedByCommand.status), String(acceptedByCommand.status));
    const normalRejected = await anonymous
      .post(`/api/v1/outbound/${wild.id}/complete`)
      .set('Origin', origin)
      .send({ payload: 'x'.repeat(JSON_BODY_BYTES.normal) });
    assert.equal(normalRejected.status, 413);
    assert.equal(normalRejected.body.code, 'PAYLOAD_TOO_LARGE');
    assert.equal(normalRejected.body.message, PAYLOAD_TOO_LARGE_MESSAGE);
  } finally {
    await c.dispose();
  }
});
