import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import request from 'supertest';
import {
  detailSchema,
  miniappDocsInboundListSchema,
  miniappDocsOutboundListSchema,
  miniappStockSchema,
  miniappStockSnapshotSchema,
  miniappStockWarehousesSchema,
  shanghaiToday,
  stockBucketListSchema,
  type MiniappDocOutboundLine,
  type MiniappStockSnapshot,
} from '@wms/contracts';
import { actor, fixture } from './fixture.ts';
import { createInbound } from '../src/features/inbound/create.ts';
import { confirmInbound } from '../src/features/inbound/confirm.ts';
import { createBatch } from '../src/features/batches/service.ts';
import { correctionFixture } from './correction-fixture.ts';

const origin = 'http://127.0.0.1:5173';
type Ctx = Awaited<ReturnType<typeof fixture>>;
type Web = Awaited<ReturnType<typeof webAgent>>;

async function tokens(c: Ctx) {
  const login = async (channel: 'web' | 'pda' | 'miniapp') =>
    String(
      (
        await c.api
          .post('/api/v1/auth/login')
          .send({ username: 'owner', password: 'test-only-password', channel })
          .expect(200)
      ).body.data.token,
    );
  return { miniapp: await login('miniapp'), pda: await login('pda') };
}

async function webAgent(c: Ctx) {
  const web = request.agent(c.app);
  await web
    .post('/api/v1/auth/login')
    .send({ username: 'owner', password: 'test-only-password', channel: 'web' })
    .expect(200);
  return web;
}

function bearer(req: request.Test, token: string): request.Test {
  return req.set('Authorization', `Bearer ${token}`);
}

async function createOrder(web: Web, input: Record<string, unknown>) {
  const res = await web
    .post('/api/v1/outbound')
    .set('Origin', origin)
    .set('Idempotency-Key', randomUUID())
    .send(input);
  assert.equal(res.status, 200, JSON.stringify(res.body));
  return detailSchema.parse(res.body.data);
}

async function seedInbound(
  c: Ctx,
  input: {
    receiptNo: string;
    businessDate?: string;
    packages: number;
    weightGrams: number;
    batchId?: string;
    grade?: string;
  },
) {
  const receipt = await createInbound(
    c.db,
    {
      receiptNo: input.receiptNo,
      ...(input.businessDate ? { businessDate: input.businessDate } : {}),
      ownerCode: 'DEMO-SUPPLIER',
      warehouseCode: 'DEMO-WH',
      lines: [
        {
          productCode: 'ACR-032',
          packages: input.packages,
          weightGrams: input.weightGrams,
          ...(input.batchId ? { batchId: input.batchId } : {}),
          ...(input.grade ? { grade: input.grade } : {}),
        },
      ],
    },
    randomUUID(),
    actor,
  );
  return confirmInbound(c.db, receipt.id, randomUUID(), actor);
}

test('S2 单据只读查询：miniapp-only/校验 + 出库入库综合搜索/行命中/日期/筛选/facets + 旧接口不变', async () => {
  const c = await fixture();
  try {
    const { miniapp, pda } = await tokens(c);
    const web = await webAgent(c);

    // 渠道守卫：仅 miniapp；匿名 401、web/pda 403。
    for (const path of ['/api/v1/miniapp/docs/outbound', '/api/v1/miniapp/docs/inbound']) {
      await c.api.get(path).expect(401);
      await web.get(path).expect(403);
      await bearer(c.api.get(path), pda).expect(403);
    }
    // 非法日期范围 / 非法日期 / 超页上限 → 422。
    await bearer(
      c.api.get('/api/v1/miniapp/docs/outbound').query({ dateFrom: '2026-12-07', dateTo: '2026-12-05' }),
      miniapp,
    ).expect(422);
    await bearer(c.api.get('/api/v1/miniapp/docs/inbound').query({ dateFrom: '2026-02-31' }), miniapp).expect(422);
    await bearer(c.api.get('/api/v1/miniapp/docs/outbound').query({ pageSize: 51 }), miniapp).expect(422);

    // 造数：两条入库（第二条带批号/等级），两张出库（A 带合同号/等级，B 不带）。
    const product = (await c.db.get("SELECT id,owner_code AS ownerCode FROM master_products WHERE code='ACR-032'"))!;
    const batch = await createBatch(
      c.db,
      { ownerCode: 'DEMO-SUPPLIER', productId: String(product.id), batchNo: 'S2-BATCH-X' },
      actor,
    );
    const inboundA = await seedInbound(c, {
      receiptNo: 'S2-RK-001',
      businessDate: '2026-12-05',
      packages: 3,
      weightGrams: 900_000,
    });
    const inboundB = await seedInbound(c, {
      receiptNo: 'S2-RK-002',
      businessDate: '2026-12-06',
      packages: 2,
      weightGrams: 600_000,
      batchId: batch.id,
      grade: 'S2等级甲',
    });
    const orderA = await createOrder(web, {
      orderNo: 'S2-OUT-A',
      businessDate: '2026-12-05',
      customerCode: 'DEMO-CUST-1',
      ownerCode: 'DEMO-SUPPLIER',
      warehouseCode: 'DEMO-WH',
      vehicleNo: '苏A-S2001',
      lines: [
        {
          productCode: 'ACR-032',
          plannedPackages: 2,
          plannedWeightGrams: 600_000,
          contractNo: 'ZX-01',
          grade: 'S2优级',
        },
      ],
    });
    const orderB = await createOrder(web, {
      orderNo: 'S2-OUT-B',
      businessDate: '2026-12-06',
      customerCode: 'DEMO-CUST-2',
      ownerCode: 'DEMO-SUPPLIER',
      warehouseCode: 'DEMO-WH',
      vehicleNo: '苏B-S2002',
      lines: [{ productCode: 'ACR-032', plannedPackages: 1, plannedWeightGrams: 300_000 }],
    });

    const readOut = async (query: Record<string, string | number>) => {
      const res = await bearer(c.api.get('/api/v1/miniapp/docs/outbound').query(query), miniapp).expect(200);
      return miniappDocsOutboundListSchema.parse(res.body.data);
    };
    const readIn = async (query: Record<string, string | number>) => {
      const res = await bearer(c.api.get('/api/v1/miniapp/docs/inbound').query(query), miniapp).expect(200);
      return miniappDocsInboundListSchema.parse(res.body.data);
    };

    // 出库：小写行级关键词命中合同号，只返回 A 且 matchedLines 精确到原行。
    const outHit = await readOut({ keyword: 'zx-01' });
    assert.equal(outHit.total, 1);
    assert.equal(outHit.items[0]!.orderNo, 'S2-OUT-A');
    assert.equal(outHit.items[0]!.lineCount, 1);
    assert.equal(outHit.items[0]!.matchedLines.length, 1);
    assert.equal(outHit.items[0]!.matchedLines[0]!.lineNo, 1);
    assert.equal(outHit.items[0]!.matchedLines[0]!.contractNo, 'ZX-01');
    // S2FS：列表不再返回全部 lines；摘要 lineCount + 命中行 matchedLines 仍在。
    assert.equal('lines' in outHit.items[0]!, false, '列表不返回全部 lines（完整行由 /outbound/:id 提供）');
    assert.equal(outHit.items[0]!.matchedLines[0]!.actualPackages, orderA.actualPackages);
    assert.equal(outHit.items[0]!.effectiveBusinessDate, '2026-12-05');
    assert.equal(outHit.items[0]!.businessDate, '2026-12-05');
    assert.equal('planDate' in outHit.items[0]!, false, '出库无计划日期字段，不造 planDate');
    assert.equal(outHit.facets.owners.some((row) => row.ownerCode === 'DEMO-SUPPLIER' && row.ownerName === '合成货主'), true);
    assert.equal(outHit.facets.warehouses.some((row) => row.warehouseCode === 'DEMO-WH' && row.warehouseName === '合成仓库'), true);
    assert.ok(outHit.facets.statuses.includes(orderA.status));

    // 出库：等级行命中；仅命中单头时 matchedLines 为空。
    assert.equal((await readOut({ keyword: 's2优级' })).items[0]!.matchedLines[0]!.grade, 'S2优级');
    const outHead = await readOut({ keyword: 's2-out-b' });
    assert.equal(outHead.total, 1);
    assert.equal(outHead.items[0]!.id, orderB.id);
    assert.deepEqual(outHead.items[0]!.matchedLines, []);
    assert.equal((await readOut({ keyword: 'zx-nothing' })).total, 0);
    assert.ok((await readOut({ keyword: 'zx-nothing' })).facets.owners.length > 0, 'facets 是稳定候选，不受关键词影响');
    // 完整行仍由详情接口提供（与列表摘要同口径）。
    const detailA = detailSchema.parse(
      (await bearer(c.api.get(`/api/v1/outbound/${orderA.id}`), miniapp).expect(200)).body.data,
    );
    assert.equal(detailA.lines.length, outHit.items[0]!.lineCount);
    assert.equal(detailA.plannedPackages, outHit.items[0]!.plannedPackages);
    assert.equal(detailA.actualPackages, outHit.items[0]!.actualPackages);
    assert.equal(detailA.actualWeightGrams, outHit.items[0]!.actualWeightGrams);
    assert.equal('lines' in outHead.items[0]!, false);
    assert.equal(outHead.items[0]!.lineCount, 1);

    // 出库：业务日期闭区间/owner/warehouse/status（AND）；缺业务日期的种子单不落入日期筛选。
    const outDate = await readOut({ dateField: 'business', dateFrom: '2026-12-05', dateTo: '2026-12-05' });
    assert.deepEqual(outDate.items.map((item) => item.orderNo), ['S2-OUT-A']);
    const outOwner = await readOut({ owner: 'DEMO-SUPPLIER', warehouse: '合成仓库', status: orderA.status });
    assert.ok(outOwner.items.some((item) => item.orderNo === 'S2-OUT-A'));
    assert.equal((await readOut({ status: 'confirmed' })).total, 0);
    const today = shanghaiToday();
    const outCreated = await readOut({ dateField: 'created', dateFrom: today, dateTo: today });
    assert.ok(outCreated.items.some((item) => item.id === orderA.id));
    assert.ok(outCreated.items.some((item) => item.id === orderB.id));
    assert.equal(outCreated.items.some((item) => item.id === 'DEMO-001'), false);
    // 分页：每页 1 条，total 为筛选后全量。
    const outPage = await readOut({ keyword: 'S2-OUT-', page: 2, pageSize: 1 });
    assert.equal(outPage.items.length, 1);
    assert.ok(outPage.total >= 2);

    // 入库：按行批号/等级命中第二条（小写），matchedLines 含原行；只命中单头时为空。
    const inHit = await readIn({ keyword: 's2-batch-x' });
    assert.equal(inHit.total, 1);
    assert.equal(inHit.items[0]!.receiptNo, 'S2-RK-002');
    assert.equal(inHit.items[0]!.matchedLines.length, 1);
    assert.equal(inHit.items[0]!.matchedLines[0]!.lineNo, 1);
    assert.equal(inHit.items[0]!.matchedLines[0]!.grade, 'S2等级甲');
    assert.equal(inHit.items[0]!.packages, 2);
    assert.equal(inHit.items[0]!.weightGrams, 600_000);
    assert.equal('lines' in inHit.items[0]!, false, '入库列表不返回全部 lines');
    assert.equal(inHit.items[0]!.lineCount, 1);
    // 入库完整行继续由 /inbound/:id 提供（与列表摘要同口径）。
    const detailInB = (await bearer(c.api.get(`/api/v1/inbound/${inboundB.id}`), miniapp).expect(200)).body.data;
    assert.equal(detailInB.lines.length, inHit.items[0]!.lineCount);
    assert.equal(detailInB.packages, inHit.items[0]!.packages);
    assert.equal(detailInB.weightGrams, inHit.items[0]!.weightGrams);
    assert.equal(detailInB.lines[0].batchNo, inHit.items[0]!.matchedLines[0]!.batchNo);
    assert.equal(detailInB.lines[0].grade, inHit.items[0]!.matchedLines[0]!.grade);
    const inHead = await readIn({ keyword: 's2-rk-001' });
    assert.equal(inHead.total, 1);
    assert.equal(inHead.items[0]!.id, inboundA.id);
    assert.deepEqual(inHead.items[0]!.matchedLines, []);
    // 入库：按商品名命中行（两条都含）；业务日期/owner/status；facets。
    const inLine = await readIn({ keyword: '合成样本' });
    assert.equal(inLine.total, 2);
    assert.ok(inLine.items.every((item) => item.matchedLines.length === 1));
    assert.ok(inLine.items.some((item) => item.id === inboundB.id));
    const inDate = await readIn({ dateField: 'business', dateFrom: '2026-12-05', dateTo: '2026-12-05' });
    assert.deepEqual(inDate.items.map((item) => item.id), [inboundA.id]);
    const inOwner = await readIn({ owner: 'DEMO-SUPPLIER', warehouse: '合成仓库', status: inboundB.status ?? '' });
    assert.ok(inOwner.items.some((item) => item.id === inboundB.id));
    assert.equal(inOwner.facets.owners.some((row) => row.ownerCode === 'DEMO-SUPPLIER' && row.ownerName === '合成货主'), true);
    assert.ok(inOwner.facets.statuses.includes(inboundB.status!));

    // 旧接口语义保持：`GET /inbound` 的 keyword 仍是单号前缀（不搜商品行）；`GET /outbound?search=` 仍不搜行合同号。
    const legacyInbound = await bearer(c.api.get('/api/v1/inbound').query({ keyword: '合成样本' }), miniapp).expect(200);
    assert.equal(legacyInbound.body.data.total, 0);
    const legacyPrefix = await bearer(c.api.get('/api/v1/inbound').query({ keyword: 'S2-RK' }), miniapp).expect(200);
    assert.equal(legacyPrefix.body.data.total, 2);
    const legacyOutbound = await bearer(c.api.get('/api/v1/outbound').query({ search: 'zx-01' }), miniapp).expect(200);
    assert.equal(legacyOutbound.body.data.total, 0);
  } finally {
    await c.dispose();
  }
});

test('S2 库存按仓双层只读汇总 + /stock/buckets hasStock/label 兼容加性参数', async () => {
  const c = await fixture();
  try {
    const { miniapp, pda } = await tokens(c);
    const web = await webAgent(c);
    for (const path of ['/api/v1/miniapp/stock/warehouses']) {
      await c.api.get(path).expect(401);
      await web.get(path).expect(403);
      await bearer(c.api.get(path), pda).expect(403);
    }

    // 种子：DEMO-WH / DEMO-SUPPLIER / ACR-032 聚合层 6 包 1.8 吨；再造一个件重桶 305kg×2（优等品）。
    const product = (await c.db.get("SELECT id,owner_code AS ownerCode FROM master_products WHERE code='ACR-032'"))!;
    const batch = await createBatch(
      c.db,
      { ownerCode: 'DEMO-SUPPLIER', productId: String(product.id), batchNo: 'S2B-批' },
      actor,
    );
    const receipt = await createInbound(
      c.db,
      {
        receiptNo: `S2-BKT-${randomUUID().slice(0, 8)}`,
        ownerCode: 'DEMO-SUPPLIER',
        warehouseCode: 'DEMO-WH',
        lines: [
          {
            productCode: 'ACR-032',
            packages: 2,
            weightGrams: 610_000,
            measureMode: 'piece_weight',
            batchId: batch.id,
            grade: '优等品',
            pieceWeightsGrams: [305_000, 305_000],
          },
        ],
      },
      randomUUID(),
      actor,
    );
    await confirmInbound(c.db, receipt.id, randomUUID(), actor);

    // 按仓双层汇总：两层分别给数，绝不相加；顶层为服务端总计；不含零库存仓库。
    const warehousesRes = await bearer(c.api.get('/api/v1/miniapp/stock/warehouses'), miniapp).expect(200);
    const warehouses = miniappStockWarehousesSchema.parse(warehousesRes.body.data);
    assert.deepEqual(warehouses.aggregate, { packages: 6, weightGrams: 1_800_000, productCount: 1 });
    assert.deepEqual(warehouses.buckets, { pieces: 2, weightGrams: 610_000, productCount: 1 });
    assert.equal(warehouses.warehouses.length, 1);
    assert.equal(warehouses.warehouses[0]!.warehouseCode, 'DEMO-WH');
    assert.equal(warehouses.warehouses[0]!.warehouseName, '合成仓库');
    assert.deepEqual(warehouses.warehouses[0]!.aggregate, warehouses.aggregate);
    assert.deepEqual(warehouses.warehouses[0]!.buckets, warehouses.buckets);
    assert.equal('total' in warehouses, false, '不提供跨层合计');

    // /miniapp/stock 原契约不变（仍两层分列）；与按仓汇总同口径。
    const stock = miniappStockSchema.parse(
      (await bearer(c.api.get('/api/v1/miniapp/stock'), miniapp).expect(200)).body.data,
    );
    assert.deepEqual(stock.aggregate.summary, warehouses.aggregate);
    assert.deepEqual(stock.buckets.summary, warehouses.buckets);

    // 件重桶：miniapp 会话可用；hasStock=1 仅正库存；label 批号或等级包含；旧参数/旧调用行为不变。
    const bucket = async (query: Record<string, string | number>, token = miniapp) =>
      stockBucketListSchema.parse(
        (await bearer(c.api.get('/api/v1/stock/buckets').query(query), token).expect(200)).body.data,
      );
    const byBatch = await bucket({ hasStock: '1', label: 's2b' });
    assert.equal(byBatch.total, 1);
    assert.deepEqual(byBatch.summary, { pieces: 2, weightGrams: 610_000 });
    assert.equal(byBatch.items[0]!.batchNo, 'S2B-批');
    assert.equal(byBatch.items[0]!.grade, '优等品');
    const byGrade = await bucket({ hasStock: '1', label: '优等' });
    assert.equal(byGrade.total, 1);
    assert.equal(byGrade.summary.pieces, 2);
    const byWeight = await bucket({ hasStock: '1', label: 's2b', pieceWeightGrams: 305_000 });
    assert.equal(byWeight.total, 1);
    assert.deepEqual(byWeight.summary, { pieces: 2, weightGrams: 610_000 });
    const noMatch = await bucket({ hasStock: '1', label: '不存在的标签' });
    assert.equal(noMatch.total, 0);
    assert.deepEqual(noMatch.summary, { pieces: 0, weightGrams: 0 });
    // 旧调用（不带新参数）仍工作；Web 原调用不因新可选参数变化。
    const legacy = await bucket({ product: 'ACR-032' });
    assert.equal(legacy.total, 1);
    const webLegacy = stockBucketListSchema.parse(
      (await web.get('/api/v1/stock/buckets').query({ product: 'ACR-032' }).expect(200)).body.data,
    );
    assert.equal(webLegacy.summary.pieces, 2);
    // 非法 hasStock 值被严格 schema 拒绝。
    await bearer(c.api.get('/api/v1/stock/buckets').query({ hasStock: '0' }), miniapp).expect(422);
  } finally {
    await c.dispose();
  }
});

/** 独立实现的「递归键排序 JSON」——用于验证 snapshotVersion 规范哈希，不复用服务端函数。 */
function stableJson(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map((item) => stableJson(item)).join(',')}]`;
  const record = value as Record<string, unknown>;
  return `{${Object.keys(record)
    .sort()
    .map((key) => `${JSON.stringify(key)}:${stableJson(record[key])}`)
    .join(',')}}`;
}

function expectedSnapshotVersion(snapshot: MiniappStockSnapshot): string {
  const { asOf: _asOf, snapshotVersion: _version, ...payload } = snapshot;
  return `sha256:${createHash('sha256').update(stableJson(payload), 'utf8').digest('hex')}`;
}

async function seedPieceWeightBucket(
  c: Ctx,
  input: { receiptNo: string; batchId: string; grade: string; pieceWeightsGrams: number[] },
) {
  const receipt = await createInbound(
    c.db,
    {
      receiptNo: input.receiptNo,
      ownerCode: 'DEMO-SUPPLIER',
      warehouseCode: 'DEMO-WH',
      lines: [
        {
          productCode: 'ACR-032',
          packages: input.pieceWeightsGrams.length,
          weightGrams: input.pieceWeightsGrams.reduce((sum, grams) => sum + grams, 0),
          measureMode: 'piece_weight',
          batchId: input.batchId,
          grade: input.grade,
          pieceWeightsGrams: input.pieceWeightsGrams,
        },
      ],
    },
    randomUUID(),
    actor,
  );
  return confirmInbound(c.db, receipt.id, randomUUID(), actor);
}

test('S2FS 库存一致快照：单快照两层/标签匹配/窄查询/规范 snapshotVersion/数据变化/旧接口回归', async () => {
  const c = await fixture();
  try {
    const { miniapp, pda } = await tokens(c);
    const web = await webAgent(c);
    const path = '/api/v1/miniapp/stock/snapshot';
    // 渠道守卫：仅 miniapp；匿名 401、web/pda 403。
    await c.api.get(path).expect(401);
    await web.get(path).expect(403);
    await bearer(c.api.get(path), pda).expect(403);
    // 严格校验：未知参数 / label 超长 / 件重越界或非数字 → 422。
    await bearer(c.api.get(path).query({ page: 1 }), miniapp).expect(422);
    await bearer(c.api.get(path).query({ label: 'x'.repeat(65) }), miniapp).expect(422);
    await bearer(c.api.get(path).query({ pieceWeightGrams: 50 }), miniapp).expect(422);
    await bearer(c.api.get(path).query({ pieceWeightGrams: 'abc' }), miniapp).expect(422);

    // 造数：两批件重实桶（同商品/货主/仓库，不同批号/等级/件重）。
    const product = (await c.db.get("SELECT id,owner_code AS ownerCode FROM master_products WHERE code='ACR-032'"))!;
    const batchB = await createBatch(
      c.db,
      { ownerCode: 'DEMO-SUPPLIER', productId: String(product.id), batchNo: 'S2B-批' },
      actor,
    );
    const batchC = await createBatch(
      c.db,
      { ownerCode: 'DEMO-SUPPLIER', productId: String(product.id), batchNo: 'S2C-批' },
      actor,
    );
    await seedPieceWeightBucket(c, {
      receiptNo: 'S2FS-RK-001',
      batchId: batchB.id,
      grade: '优等品',
      pieceWeightsGrams: [305_000, 305_000],
    });
    await seedPieceWeightBucket(c, {
      receiptNo: 'S2FS-RK-002',
      batchId: batchC.id,
      grade: '合格品',
      pieceWeightsGrams: [500_000],
    });

    const snap = async (query: Record<string, string | number> = {}) =>
      miniappStockSnapshotSchema.parse(
        (await bearer(c.api.get(path).query(query), miniapp).expect(200)).body.data,
      );

    // 基础快照：完整、无标签条件 labelMatch=null、固定上限、规范版本。
    const base = await snap();
    assert.equal(base.complete, true);
    assert.equal(base.labelMatch, null);
    assert.deepEqual(base.limits, { aggregateRows: 200, bucketRows: 200, labelRows: 200 });
    assert.match(base.snapshotVersion, /^sha256:[0-9a-f]{64}$/);
    assert.equal(base.snapshotVersion, expectedSnapshotVersion(base), 'snapshotVersion 必须等于规范哈希');
    assert.equal(base.aggregate.complete, true);
    assert.equal(base.buckets.complete, true);
    assert.equal(base.aggregate.total, base.aggregate.items.length);
    assert.equal(base.buckets.total, base.buckets.items.length);
    assert.ok(base.aggregate.total >= 1);
    assert.equal(base.buckets.total, 2);

    // 同一快照内行与 summary/total 一致（两层分别核对，绝不相加）。
    const aggregateSums = base.aggregate.items.reduce(
      (sum, row) => ({ packages: sum.packages + row.packages, weightGrams: sum.weightGrams + row.weightGrams }),
      { packages: 0, weightGrams: 0 },
    );
    assert.equal(aggregateSums.packages, base.aggregate.summary.packages);
    assert.equal(aggregateSums.weightGrams, base.aggregate.summary.weightGrams);
    assert.equal(
      new Set(base.aggregate.items.map((row) => row.productCode)).size,
      base.aggregate.summary.productCount,
    );
    const bucketSums = base.buckets.items.reduce(
      (sum, row) => ({ pieces: sum.pieces + row.pieces, weightGrams: sum.weightGrams + row.weightGrams }),
      { pieces: 0, weightGrams: 0 },
    );
    assert.equal(bucketSums.pieces, base.buckets.summary.pieces);
    assert.equal(bucketSums.weightGrams, base.buckets.summary.weightGrams);
    assert.equal(new Set(base.buckets.items.map((row) => row.productCode)).size, base.buckets.summary.productCount);
    assert.equal(
      base.buckets.items.every((row) => row.pieces * row.pieceWeightGrams === row.weightGrams),
      true,
    );

    // 同数据再次请求：snapshotVersion 复用（稳定）；asOf 可不同不影响版本。
    const again = await snap();
    assert.equal(again.snapshotVersion, base.snapshotVersion);
    assert.deepEqual(again.aggregate, base.aggregate);
    assert.deepEqual(again.buckets, base.buckets);

    // 旧 /miniapp/stock 语义不变，且与快照同源同口径（同筛选下逐行/汇总一致）。
    const legacy = miniappStockSchema.parse(
      (await bearer(c.api.get('/api/v1/miniapp/stock').query({ pageSize: 100 }), miniapp).expect(200)).body.data,
    );
    assert.deepEqual(base.aggregate.items, legacy.aggregate.items);
    assert.deepEqual(base.aggregate.summary, legacy.aggregate.summary);
    assert.equal(base.aggregate.total, legacy.aggregate.total);
    assert.deepEqual(base.buckets.items, legacy.buckets.items);
    assert.deepEqual(base.buckets.summary, legacy.buckets.summary);
    assert.equal(base.buckets.total, legacy.buckets.total);
    // 带筛选（owner/warehouse/product/keyword）：快照与旧接口同口径。
    const filter = { owner: 'DEMO-SUPPLIER', warehouse: '合成仓库', product: 'ACR-032', keyword: 'acr' };
    const filtered = await snap(filter);
    const legacyFiltered = miniappStockSchema.parse(
      (await bearer(c.api.get('/api/v1/miniapp/stock').query({ ...filter, pageSize: 100 }), miniapp).expect(200))
        .body.data,
    );
    assert.deepEqual(filtered.aggregate.items, legacyFiltered.aggregate.items);
    assert.deepEqual(filtered.buckets.items, legacyFiltered.buckets.items);
    assert.deepEqual(filtered.buckets.summary, legacyFiltered.buckets.summary);
    assert.notEqual(filtered.snapshotVersion, base.snapshotVersion, '筛选范围不同 → snapshotVersion 不同');

    // 明细窄查询：ownerCode/productCode/warehouseCode 精确 AND。
    const narrow = await snap({ ownerCode: 'DEMO-SUPPLIER', productCode: 'ACR-032', warehouseCode: 'DEMO-WH' });
    assert.equal(narrow.complete, true);
    assert.equal(narrow.aggregate.total, 1);
    assert.equal(narrow.buckets.total, 2);
    assert.ok(
      narrow.buckets.items.every(
        (row) => row.ownerCode === 'DEMO-SUPPLIER' && row.productCode === 'ACR-032' && row.warehouseCode === 'DEMO-WH',
      ),
    );
    const narrowEmpty = await snap({ ownerCode: 'DEMO-SUPPLIER', productCode: 'NO-SUCH-PRODUCT' });
    assert.equal(narrowEmpty.complete, true);
    assert.equal(narrowEmpty.aggregate.total, 0);
    assert.equal(narrowEmpty.buckets.total, 0);
    assert.deepEqual(narrowEmpty.aggregate.items, []);
    assert.deepEqual(narrowEmpty.buckets.items, []);
    assert.equal(narrowEmpty.buckets.summary.pieces, 0);

    // 标签匹配：同快照桶层 + 批号/等级忽略大小写包含 OR + 件重精确 AND。
    const byBatch = await snap({ label: 's2b' });
    assert.ok(byBatch.labelMatch);
    assert.equal(byBatch.complete, true);
    assert.equal(byBatch.labelMatch!.complete, true);
    assert.equal(byBatch.labelMatch!.label, 's2b');
    assert.equal(byBatch.labelMatch!.pieceWeightGrams, null);
    assert.equal(byBatch.labelMatch!.total, 1);
    assert.equal(byBatch.labelMatch!.items.length, 1);
    assert.equal(byBatch.labelMatch!.items[0]!.batchNo, 'S2B-批');
    assert.equal(byBatch.labelMatch!.items[0]!.grade, '优等品');
    assert.equal(byBatch.labelMatch!.items[0]!.pieceWeightGrams, 305_000);
    assert.equal(byBatch.labelMatch!.items[0]!.pieces, 2);
    assert.deepEqual(byBatch.labelMatch!.summary, { pieces: 2, weightGrams: 610_000, productCount: 1 });
    assert.deepEqual(
      (await snap({ label: '优等' })).labelMatch!.items,
      byBatch.labelMatch!.items,
      '等级命中与批号命中同一已知匹配行',
    );
    assert.deepEqual(
      (await snap({ label: 'S2B' })).labelMatch!.items,
      byBatch.labelMatch!.items,
      '标签匹配忽略大小写',
    );
    // 与旧 /stock/buckets?hasStock=1&label= 同口径（同一匹配行/汇总）。
    const legacyLabel = stockBucketListSchema.parse(
      (
        await bearer(
          c.api.get('/api/v1/stock/buckets').query({ hasStock: '1', label: 's2b', owner: 'DEMO-SUPPLIER' }),
          miniapp,
        ).expect(200)
      ).body.data,
    );
    assert.equal(legacyLabel.total, byBatch.labelMatch!.total);
    assert.equal(legacyLabel.items[0]!.batchNo, byBatch.labelMatch!.items[0]!.batchNo);
    assert.equal(legacyLabel.items[0]!.grade, byBatch.labelMatch!.items[0]!.grade);
    assert.equal(legacyLabel.items[0]!.pieces, byBatch.labelMatch!.items[0]!.pieces);
    assert.equal(legacyLabel.summary.pieces, byBatch.labelMatch!.summary.pieces);
    assert.equal(legacyLabel.summary.weightGrams, byBatch.labelMatch!.summary.weightGrams);
    // 标签 + 件重 AND：命中 / 不命中；仅件重也可查（label=null）。
    const labelWeightHit = await snap({ label: 's2b', pieceWeightGrams: 305_000 });
    assert.equal(labelWeightHit.labelMatch!.total, 1);
    assert.equal(labelWeightHit.labelMatch!.pieceWeightGrams, 305_000);
    const labelWeightMiss = await snap({ label: 's2b', pieceWeightGrams: 500_000 });
    assert.equal(labelWeightMiss.labelMatch!.total, 0);
    assert.equal(labelWeightMiss.complete, true);
    assert.deepEqual(labelWeightMiss.labelMatch!.items, []);
    assert.deepEqual(labelWeightMiss.labelMatch!.summary, { pieces: 0, weightGrams: 0, productCount: 0 });
    const weightOnly = await snap({ pieceWeightGrams: 500_000 });
    assert.equal(weightOnly.labelMatch!.label, null);
    assert.equal(weightOnly.labelMatch!.pieceWeightGrams, 500_000);
    assert.equal(weightOnly.labelMatch!.total, 1);
    assert.equal(weightOnly.labelMatch!.items[0]!.batchNo, 'S2C-批');
    assert.equal(weightOnly.labelMatch!.items[0]!.grade, '合格品');
    assert.deepEqual(weightOnly.labelMatch!.summary, { pieces: 1, weightGrams: 500_000, productCount: 1 });
    const labelMiss = await snap({ label: '不存在的标签' });
    assert.equal(labelMiss.complete, true);
    assert.equal(labelMiss.labelMatch!.total, 0);
    assert.deepEqual(labelMiss.labelMatch!.items, []);
    // labelMatch 与同一响应 buckets 行可互证：匹配行必在 buckets 行集合内。
    const bucketKeys = new Set(byBatch.buckets.items.map((row) => row.key));
    assert.equal(byBatch.labelMatch!.items.every((row) => bucketKeys.has(row.key)), true);

    // 数据变化（再确认一件重桶入库）→ snapshotVersion 变化、汇总/匹配行同步变化。
    await seedPieceWeightBucket(c, {
      receiptNo: 'S2FS-RK-003',
      batchId: batchB.id,
      grade: '优等品',
      pieceWeightsGrams: [700_000],
    });
    const changed = await snap();
    assert.notEqual(changed.snapshotVersion, base.snapshotVersion);
    assert.equal(changed.snapshotVersion, expectedSnapshotVersion(changed));
    assert.equal(changed.buckets.total, base.buckets.total + 1);
    assert.equal(changed.buckets.summary.pieces, base.buckets.summary.pieces + 1);
    const changedLabel = await snap({ label: 's2b' });
    assert.equal(changedLabel.labelMatch!.total, 2);
    assert.deepEqual(changedLabel.labelMatch!.summary, { pieces: 3, weightGrams: 1_310_000, productCount: 1 });
    // 旧 /miniapp/stock 与 /stock/buckets 仍兼容分页/汇总。
    const legacyChanged = miniappStockSchema.parse(
      (await bearer(c.api.get('/api/v1/miniapp/stock').query({ pageSize: 1 }), miniapp).expect(200)).body.data,
    );
    assert.equal(legacyChanged.buckets.items.length, 1);
    assert.equal(legacyChanged.buckets.total, changed.buckets.total);
    assert.deepEqual(legacyChanged.buckets.summary, changed.buckets.summary);
  } finally {
    await c.dispose();
  }
});

test('S2FS 库存一致快照固定上限：超限 complete=false 且不返回部分行；total/summary 仍全量；窄查询/旧接口可用', async () => {
  // A) 聚合层超上限（201 synthetic + 种子 1 = 202 > 200）：桶层为空。
  const c = await fixture();
  try {
    const { miniapp } = await tokens(c);
    const product = (await c.db.get("SELECT id FROM master_products WHERE code='ACR-032'"))!;
    const placeholders: string[] = [];
    const values: (string | number)[] = [];
    for (let i = 1; i <= 201; i += 1) {
      placeholders.push('(?,?,?,?,?,?,?)');
      values.push(`OVF-WH-${String(i).padStart(3, '0')}`, 'DEMO-SUPPLIER', 'ACR-032', String(product.id), 1, '0.0100', 0);
    }
    await c.db.run(
      `INSERT INTO stock_aggregate(warehouse_code,owner_code,product_code,product_id,packages,weight_tonnes,source_del_flag)
       VALUES ${placeholders.join(',')}`,
      values,
    );
    const snap = async (query: Record<string, string | number> = {}) =>
      miniappStockSnapshotSchema.parse(
        (await bearer(c.api.get('/api/v1/miniapp/stock/snapshot').query(query), miniapp).expect(200)).body.data,
      );
    const over = await snap();
    assert.equal(over.complete, false);
    assert.equal(over.aggregate.complete, false);
    assert.equal(over.aggregate.total, 202);
    assert.deepEqual(over.aggregate.items, [], '超限时绝不返回截断的部分行');
    assert.deepEqual(over.buckets.items, [], '顶层不完整时所有层 items 一律为空');
    assert.equal(over.buckets.complete, true);
    assert.equal(over.buckets.total, 0);
    // total/summary 仍是全量真实值（不是部分行之和，也不是 0）。
    assert.deepEqual(over.aggregate.summary, {
      packages: 6 + 201,
      weightGrams: 1_800_000 + 201 * 10_000,
      productCount: 1,
    });
    assert.deepEqual(over.buckets.summary, { pieces: 0, weightGrams: 0, productCount: 0 });
    assert.equal(over.labelMatch, null);
    assert.equal(over.snapshotVersion, expectedSnapshotVersion(over));
    // 带标签条件但桶层为空：labelMatch complete，但顶层仍因聚合层超限而拒绝、items 全空。
    const overLabel = await snap({ label: '任意' });
    assert.equal(overLabel.complete, false);
    assert.equal(overLabel.labelMatch!.complete, true);
    assert.equal(overLabel.labelMatch!.total, 0);
    assert.deepEqual(overLabel.labelMatch!.items, []);
    // 窄查询（精确货主+仓库+商品）把范围缩到 1 行 → 可完整返回。
    const narrowed = await snap({ ownerCode: 'DEMO-SUPPLIER', warehouseCode: 'DEMO-WH', productCode: 'ACR-032' });
    assert.equal(narrowed.complete, true);
    assert.equal(narrowed.aggregate.total, 1);
    assert.equal(narrowed.aggregate.items.length, 1);
    assert.equal(narrowed.aggregate.items[0]!.warehouseCode, 'DEMO-WH');
    // 旧 /miniapp/stock 分页语义保持（仍可翻页读 202 行）。
    const legacyPage = miniappStockSchema.parse(
      (await bearer(c.api.get('/api/v1/miniapp/stock').query({ pageSize: 100, page: 1 }), miniapp).expect(200)).body.data,
    );
    assert.equal(legacyPage.aggregate.total, 202);
    assert.equal(legacyPage.aggregate.items.length, 100);
    const legacyLast = miniappStockSchema.parse(
      (await bearer(c.api.get('/api/v1/miniapp/stock').query({ pageSize: 100, page: 3 }), miniapp).expect(200)).body.data,
    );
    assert.equal(legacyLast.aggregate.items.length, 2);
  } finally {
    await c.dispose();
  }

  // B) 实桶层超上限（201 行 > 200）：聚合层本身完整，但顶层不完整 → 所有 items 为空。
  const b = await fixture();
  try {
    const { miniapp } = await tokens(b);
    const product = (await b.db.get("SELECT id FROM master_products WHERE code='ACR-032'"))!;
    const placeholders: string[] = [];
    const values: (string | number | null)[] = [];
    for (let i = 1; i <= 201; i += 1) {
      placeholders.push('(?,?,?,?,?,?,?,?)');
      values.push('DEMO-WH', 'DEMO-SUPPLIER', String(product.id), null, null, i * 100, 1, 0);
    }
    await b.db.run(
      `INSERT INTO stock_buckets(warehouse_code,owner_code,product_id,batch_id,grade,piece_weight_grams,pieces,is_shadow,created_at,updated_at)
       VALUES ${placeholders.map((p) => p.replace(')', ',UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))')).join(',')}`,
      values,
    );
    const snap = async (query: Record<string, string | number> = {}) =>
      miniappStockSnapshotSchema.parse(
        (await bearer(b.api.get('/api/v1/miniapp/stock/snapshot').query(query), miniapp).expect(200)).body.data,
      );
    const over = await snap();
    assert.equal(over.complete, false);
    assert.equal(over.buckets.complete, false);
    assert.equal(over.buckets.total, 201);
    assert.deepEqual(over.buckets.items, [], '桶层超限不返回截断行');
    assert.equal(over.aggregate.complete, true);
    assert.equal(over.aggregate.total, 1);
    assert.deepEqual(over.aggregate.items, [], '任一必需层不完整 → 整包拒绝，不显示部分层');
    const expectedGrams = (201 * 202 * 100) / 2;
    assert.deepEqual(over.buckets.summary, { pieces: 201, weightGrams: expectedGrams, productCount: 1 });
    assert.equal(over.snapshotVersion, expectedSnapshotVersion(over));
    const withLabel = await snap({ label: '任意' });
    assert.equal(withLabel.complete, false);
    assert.equal(withLabel.labelMatch!.complete, true);
    assert.equal(withLabel.labelMatch!.total, 0);
    // 旧 /stock/buckets 仍兼容分页（含零库存旧行为/新 hasStock 过滤均不变）。
    const legacyBuckets = stockBucketListSchema.parse(
      (await bearer(b.api.get('/api/v1/stock/buckets').query({ hasStock: '1', pageSize: 200 }), miniapp).expect(200))
        .body.data,
    );
    assert.equal(legacyBuckets.total, 201);
    assert.equal(legacyBuckets.items.length, 200);
    assert.equal(legacyBuckets.summary.pieces, 201);
  } finally {
    await b.dispose();
  }
});

test('S2FS 单据列表批量读模型：关键词命中行与详情 lines 同口径（含数量更正后有效实发）', async () => {
  const c = await correctionFixture('outbound');
  try {
    const miniapp = String(
      (
        await c.api
          .post('/api/v1/auth/login')
          .send({ username: 'owner', password: 'test-only-password', channel: 'miniapp' })
          .expect(200)
      ).body.data.token,
    );
    const read = async () => {
      const list = miniappDocsOutboundListSchema.parse(
        (
          await bearer(
            c.api.get('/api/v1/miniapp/docs/outbound').query({ keyword: 'acr-032', pageSize: 50 }),
            miniapp,
          ).expect(200)
        ).body.data,
      );
      const item = list.items.find((row) => row.id === c.target.id);
      assert.ok(item, '目标出库单应出现在关键词命中列表页内');
      assert.equal('lines' in item!, false, '列表不返回全部行');
      const detail = detailSchema.parse((await c.web.get(`/api/v1/outbound/${c.target.id}`).expect(200)).body.data);
      assert.equal(item!.lineCount, detail.lines.length);
      assert.equal(item!.plannedPackages, detail.plannedPackages);
      assert.equal(item!.plannedWeightGrams, detail.plannedWeightGrams);
      assert.equal(item!.scanPackages, detail.scanPackages ?? null);
      assert.equal(item!.scanWeightGrams, detail.scanWeightGrams ?? null);
      assert.equal(item!.actualPackages, detail.actualPackages);
      assert.equal(item!.actualWeightGrams, detail.actualWeightGrams);
      const expected: MiniappDocOutboundLine[] = detail.lines.map((line, index) => ({
        lineId: line.id,
        lineNo: index + 1,
        productCode: line.productCode,
        productName: line.productName,
        productModel: line.productModel ?? null,
        contractNo: line.contractNo ?? null,
        measureMode: line.measureMode,
        batchNo: line.batchNo ?? null,
        grade: line.grade ?? null,
        packageType: line.packageType ?? null,
        plannedPackages: line.plannedPackages,
        plannedWeightGrams: line.plannedWeightGrams,
        scanPackages: line.scanPackages ?? null,
        scanWeightGrams: line.scanWeightGrams ?? null,
        actualPackages: line.actualPackages,
        actualWeightGrams: line.actualWeightGrams,
        remainingPackages: line.remainingPackages,
        remainingWeightGrams: line.remainingWeightGrams,
        cancelledPackages: line.cancelledPackages,
        cancelledWeightGrams: line.cancelledWeightGrams,
        customFields: {},
        customFieldsByObject: {},
        customFieldOrderByObject: { product: [] },
        matchedFields: [],
      }));
      const matched = expected.filter((line) =>
        [line.productCode, line.productName, line.productModel, line.contractNo, line.batchNo, line.grade, line.packageType].some(
          (value) => value != null && value.toLowerCase().includes('acr-032'),
        ),
      );
      assert.ok(matched.length > 0, '关键词应命中行（用于验证 matchedLines 与详情同口径）');
      assert.deepEqual(item!.matchedLines, matched);
      return item!;
    };
    const before = await read();
    assert.ok(before.matchedLines.every((line, index) => index === 0 || line.lineNo > before.matchedLines[index - 1]!.lineNo));
    // 应用一次数量更正（有效实发 -1 包）：列表命中的行摘要须与详情 lines[] 同口径变化——
    // actual* 保持原确认实发，remaining* 按更正后有效实发重算（与 getOrder 返回的 lines[] 一致）。
    await c.post(await c.input({ packages: -1, weightGrams: 0 })).expect(200);
    const after = await read();
    assert.equal(after.matchedLines[0]!.actualPackages, before.matchedLines[0]!.actualPackages);
    assert.equal(after.matchedLines[0]!.actualWeightGrams, before.matchedLines[0]!.actualWeightGrams);
    assert.equal(after.matchedLines[0]!.remainingPackages, before.matchedLines[0]!.remainingPackages + 1);
    const detailAfter = detailSchema.parse((await c.web.get(`/api/v1/outbound/${c.target.id}`).expect(200)).body.data);
    assert.ok(detailAfter.corrections);
    assert.equal(detailAfter.corrections.lines[0]!.effective.packages, before.matchedLines[0]!.actualPackages - 1);
  } finally {
    await c.dispose();
  }
});
