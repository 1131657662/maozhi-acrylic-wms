import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import {
  detailSchema,
  miniappDocsInboundListSchema,
  miniappDocsOutboundListSchema,
  miniappStockSchema,
  miniappStockWarehousesSchema,
  shanghaiToday,
  stockBucketListSchema,
} from '@wms/contracts';
import { actor, fixture } from './fixture.ts';
import { createInbound } from '../src/features/inbound/create.ts';
import { confirmInbound } from '../src/features/inbound/confirm.ts';
import { createBatch } from '../src/features/batches/service.ts';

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
    assert.equal(outHit.items[0]!.lines[0]!.actualPackages, orderA.actualPackages);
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
