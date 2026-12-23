import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import {
  detailSchema,
  listQuerySchema,
  listSchema,
  workListSchema,
  workListWriteResultSchema,
  type Detail,
  type OutboundListCounts,
  type OutboundTaskState,
} from '@wms/contracts';
import { actor, fixture } from './fixture.ts';
import { createInbound } from '../src/features/inbound/create.ts';
import { confirmInbound } from '../src/features/inbound/confirm.ts';
import { openApiDocument } from '../src/openapi.ts';

const origin = 'http://127.0.0.1:5173';
type Ctx = Awaited<ReturnType<typeof fixture>>;
type Web = Awaited<ReturnType<typeof webAgent>>;
type Query = Record<string, string | number>;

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

async function webSend(web: Web, method: 'post' | 'patch', path: string, body: unknown, key = randomUUID()) {
  return web[method](`/api/v1${path}`).set('Origin', origin).set('Idempotency-Key', key).send(body as object);
}

async function createOrder(web: Web, input: Record<string, unknown>): Promise<Detail> {
  const res = await webSend(web, 'post', '/outbound', input);
  assert.equal(res.status, 200, JSON.stringify(res.body));
  return detailSchema.parse(res.body.data);
}

function planInput(orderNo: string, overrides: { vehicleNo?: string; ownerCode?: string; customerCode?: string; productCode?: string } = {}) {
  return {
    orderNo,
    customerCode: overrides.customerCode ?? 'DEMO-CUST-1',
    ownerCode: overrides.ownerCode ?? 'S9R5A',
    warehouseCode: 'DEMO-WH',
    vehicleNo: overrides.vehicleNo ?? '苏F-R5历史车',
    lines: [{ productCode: overrides.productCode ?? 'R5-A', plannedPackages: 2, plannedWeightGrams: 600_000 }],
  };
}

async function startSession(c: Ctx, token: string, orderId: string) {
  const res = await bearer(
    c.api.post(`/api/v1/outbound/${orderId}/work-sessions`).set('Idempotency-Key', randomUUID()).send({}),
    token,
  ).expect(200);
  return workListWriteResultSchema.parse(res.body.data).list.session!;
}

async function addManualItem(c: Ctx, token: string, orderId: string, sessionId: string, lineId: string) {
  const clientKey = randomUUID();
  const res = await bearer(
    c.api
      .post(`/api/v1/outbound/${orderId}/work-sessions/${sessionId}/items`)
      .set('Idempotency-Key', randomUUID())
      .send({
        lineId,
        barcode: null,
        unitWeightGrams: 300_000,
        pieceCount: 1,
        entryMethod: 'manual',
        scanFactId: null,
        clientKey,
      }),
    token,
  ).expect(200);
  return workListWriteResultSchema.parse(res.body.data).list.items.find((item) => item.clientKey === clientKey)!;
}

async function workListOf(c: Ctx, token: string, orderId: string) {
  return workListSchema.parse(
    (await bearer(c.api.get(`/api/v1/outbound/${orderId}/work-list`), token).expect(200)).body.data,
  );
}

async function listAs(c: Ctx, token: string, query: Query = {}) {
  const res = await bearer(c.api.get('/api/v1/outbound').query(query), token).expect(200);
  const raw = res.body.data as Record<string, unknown>;
  return { raw, data: listSchema.parse(res.body.data) };
}

async function confirmOrder(
  web: Web,
  orderId: string,
  lineId: string,
  actualPackages: number,
  actualWeightGrams: number,
): Promise<Detail> {
  const fresh = detailSchema.parse((await web.get(`/api/v1/outbound/${orderId}`).expect(200)).body.data);
  const res = await webSend(web, 'post', `/outbound/${orderId}/confirm`, {
    revision: fresh.revision,
    digest: fresh.digest,
    lines: [{ lineId, actualPackages, actualWeightGrams }],
  });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  return detailSchema.parse(res.body.data);
}

function idsOf(data: ReturnType<typeof listSchema.parse>): string[] {
  return data.items.map((item) => item.id).sort();
}

function sameVehicleOf(data: ReturnType<typeof listSchema.parse>, id: string): number | undefined {
  return data.items.find((item) => item.id === id)?.sameVehicleCount;
}

const FULL_COUNTS: OutboundListCounts = { all: 17, pending: 7, working: 3, confirmed: 1, other: 6 };

// ---------------------------------------------------------------------------
// 1) 契约/OpenAPI：旧参数保留、新参数与响应字段只在 withFacets=1 时出现
// ---------------------------------------------------------------------------
test('P13-WX R5 列表契约：search/taskState/withFacets 加性 schema 与 OpenAPI 生成物（旧参数与字段保留）', () => {
  const defaults = listQuerySchema.parse({});
  assert.equal(defaults.keyword, '');
  assert.equal(defaults.search, '');
  assert.equal(defaults.taskState, 'all');
  assert.equal(defaults.withFacets, undefined);
  assert.equal(listQuerySchema.parse({ search: '  苏F-R5同车  ' }).search, '苏F-R5同车');
  assert.equal(listQuerySchema.parse({ search: 'a'.repeat(80) }).search.length, 80);
  assert.equal(listQuerySchema.safeParse({ search: 'a'.repeat(81) }).success, false);
  for (const taskState of ['all', 'pending', 'working', 'confirmed'])
    assert.equal(listQuerySchema.safeParse({ taskState }).success, true);
  // other 仅作为响应分类存在，不能作为第五类 taskState 查询。
  assert.equal(listQuerySchema.safeParse({ taskState: 'other' }).success, false);
  assert.equal(listQuerySchema.safeParse({ withFacets: '1' }).success, true);
  assert.equal(listQuerySchema.safeParse({ withFacets: '0' }).success, true);
  assert.equal(listQuerySchema.safeParse({ withFacets: 'true' }).success, false);

  // 旧响应形状（无新参数）仍可解析，且不会凭空出现新键。
  const bare = listSchema.parse({ items: [], total: 0, page: 1, pageSize: 10 });
  assert.deepEqual(Object.keys(bare).sort(), ['items', 'page', 'pageSize', 'total']);
  const faceted = listSchema.parse({
    items: [],
    total: 0,
    page: 1,
    pageSize: 10,
    counts: { all: 0, pending: 0, working: 0, confirmed: 0, other: 0 },
  });
  assert.deepEqual(faceted.counts, { all: 0, pending: 0, working: 0, confirmed: 0, other: 0 });

  const document = openApiDocument() as {
    paths: Record<string, { get?: { parameters?: { in?: string; name?: string; schema?: { enum?: string[] } }[]; responses?: Record<string, { content?: Record<string, { schema?: unknown }> }>; 'x-response-variants'?: { channels?: string[]; schema?: unknown }[] } }>;
    components: { schemas: Record<string, Record<string, any>> };
  };
  const operation = document.paths['/outbound']?.get;
  assert.ok(operation, 'GET /outbound 必须出现在 OpenAPI');
  const resolve = (schema: any): any =>
    schema && typeof schema.$ref === 'string' ? document.components.schemas[schema.$ref.split('/').at(-1)!] : schema;
  const parameters = (operation!.parameters ?? []).filter((parameter) => parameter.in === 'query');
  const names = parameters.map((parameter) => parameter.name);
  for (const name of ['page', 'pageSize', 'status', 'keyword', 'search', 'taskState', 'withFacets', 'vehicle', 'customer', 'owner', 'warehouse'])
    assert.ok(names.includes(name), `GET /outbound 查询参数保留/新增 ${name}`);
  assert.deepEqual(resolve(parameters.find((parameter) => parameter.name === 'taskState')?.schema).enum, [
    'all',
    'pending',
    'working',
    'confirmed',
  ]);
  assert.deepEqual(resolve(parameters.find((parameter) => parameter.name === 'withFacets')?.schema).enum, ['0', '1']);

  const responseSchema = resolve(operation!.responses?.['200']?.content?.['application/json']?.schema);
  const branches = (responseSchema?.anyOf ?? [responseSchema]).map(resolve);
  assert.equal(branches.length, 2, 'GET /outbound 200 统一信封 anyOf 两分支（web+pda/miniapp）');
  const data = resolve(branches[0]?.properties?.data);
  assert.ok(data?.properties?.items && data.properties.counts, 'legacy 列表响应含 items 与可选 counts');
  assert.ok(!(data.required ?? []).includes('counts'), 'counts 非必填（仅 withFacets=1）');
  const item = resolve(resolve(data.properties.items).items);
  assert.ok(item?.properties?.taskState && item.properties.sameVehicleCount, '条目含可选 taskState/sameVehicleCount');
  assert.ok(!(item.required ?? []).includes('taskState'), 'taskState 非必填');
  assert.ok(!(item.required ?? []).includes('sameVehicleCount'), 'sameVehicleCount 非必填');
  const counts = resolve(data.properties.counts);
  assert.deepEqual(Object.keys(counts.properties).sort(), ['all', 'confirmed', 'other', 'pending', 'working']);
  const taskStates = resolve(item.properties.taskState);
  assert.deepEqual(taskStates.enum, ['pending', 'working', 'confirmed', 'other']);
  const miniappData = resolve(branches[1]?.properties?.data);
  assert.ok(miniappData?.properties?.items && miniappData.properties.counts, 'miniapp 列表响应含 items 与可选 counts');
  const variants = operation!['x-response-variants'] ?? [];
  assert.equal(variants.length, 2);
  assert.deepEqual(variants[0]?.channels, ['web', 'pda']);
  assert.deepEqual(variants[1]?.channels, ['miniapp']);
});

// ---------------------------------------------------------------------------
// 2) 真实 DB/HTTP：完整状态映射、search、taskState、counts、sameVehicleCount
// ---------------------------------------------------------------------------
test('P13-WX R5 出库列表加性只读查询：search 多字段、taskState 映射、完整 counts、同车数、分页与旧 keyword 兼容', async (t) => {
  const c = await fixture();
  try {
    const { miniapp } = await tokens(c);
    const web = await webAgent(c);

    // 合成第二、第三货主与各自商品（仅测试造数，走真实建单/入库/确认 API）。
    await c.db.run(
      `INSERT INTO master_owners(code,name,active,created_at,updated_at,source_del_flag,is_default)
       VALUES('S9R5A','R5钢蓝货主甲',1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),0,0),
             ('S9R5B','R5深蓝货主乙',1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),0,0)`,
    );
    await c.db.run(
      `INSERT INTO master_products(code,id,owner_code,name,active,created_at,updated_at,source_kind,source_del_flag,origin_kind,inventory_eligible)
       VALUES('R5-A',UUID(),'S9R5A','R5钢蓝商品',1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),'erp-product',0,'legacy',1),
             ('R5-B',UUID(),'S9R5B','R5深蓝商品',1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),'erp-product',0,'legacy',1)`,
    );
    const receipt = await createInbound(
      c.db,
      {
        receiptNo: `R5-IN-${randomUUID().slice(0, 8)}`,
        supplierCode: 'S9R5A',
        warehouseCode: 'DEMO-WH',
        lines: [{ productCode: 'R5-A', packages: 100, weightGrams: 30_000_000 }],
      },
      randomUUID(),
      actor,
    );
    await confirmInbound(c.db, receipt.id, randomUUID(), actor);

    // 真实建单：17 张单据，orderNo 统一 R5LIST-xx 便于用 search 隔离测试数据集。
    const o1 = await createOrder(web, planInput('R5LIST-01', { vehicleNo: '苏F-R5同车', customerCode: 'DEMO-CUST-1' }));
    const o2 = await createOrder(web, planInput('R5LIST-02', { vehicleNo: '苏F-R5同车', customerCode: 'DEMO-CUST-2' }));
    const o3 = await createOrder(web, planInput('R5LIST-03', { vehicleNo: '苏F-R5别车', customerCode: 'DEMO-CUST-1' }));
    const o4 = await createOrder(web, planInput('R5LIST-04', { vehicleNo: '苏F-R5别车', customerCode: 'DEMO-CUST-2' }));
    const o5 = await createOrder(web, planInput('R5LIST-05', { vehicleNo: '苏F-R5别车', customerCode: 'DEMO-CUST-3' }));
    const o6 = await createOrder(web, planInput('R5LIST-06', { vehicleNo: '苏F-R5空车甲', customerCode: 'DEMO-CUST-1' }));
    const o7 = await createOrder(web, planInput('R5LIST-07', { vehicleNo: '苏F-R5空车乙', customerCode: 'DEMO-CUST-1' }));
    const o8 = await createOrder(
      web,
      planInput('R5LIST-08', {
        vehicleNo: '苏F-R5乙车',
        ownerCode: 'S9R5B',
        productCode: 'R5-B',
        customerCode: 'DEMO-CUST-1',
      }),
    );
    const o9 = await createOrder(web, planInput('R5LIST-09', { customerCode: 'DEMO-CUST-1' }));
    const o10 = await createOrder(web, planInput('R5LIST-10', { customerCode: 'DEMO-CUST-2' }));
    const o11 = await createOrder(web, planInput('R5LIST-11', { customerCode: 'DEMO-CUST-3' }));
    const o12 = await createOrder(web, planInput('R5LIST-12', { customerCode: 'DEMO-CUST-1' }));
    const o13 = await createOrder(web, planInput('R5LIST-13', { customerCode: 'DEMO-CUST-2' }));
    const o14 = await createOrder(web, planInput('R5LIST-14', { customerCode: 'DEMO-CUST-3' }));
    const o15 = await createOrder(web, planInput('R5LIST-15', { customerCode: 'DEMO-CUST-1' }));
    const o16 = await createOrder(web, planInput('R5LIST-16', { vehicleNo: '苏F-R5部分车', customerCode: 'DEMO-CUST-1' }));
    const o17 = await createOrder(web, planInput('R5LIST-17', { vehicleNo: '苏F-R5换车旧', customerCode: 'DEMO-CUST-1' }));

    // 空车号：R4 显示规则按单隔离；一单空串、一单仅空白，均不得与彼此或正常车号误并。
    await c.db.run("UPDATE outbound_orders SET vehicle_no='' WHERE id=?", [o6.id]);
    await c.db.run("UPDATE outbound_orders SET vehicle_no='   ' WHERE id=?", [o7.id]);

    // O2：当前活动趟 + 有效作业项 → working。
    const s2 = await startSession(c, miniapp, o2.id);
    await addManualItem(c, miniapp, o2.id, s2.id, o2.lines[0]!.id);
    const work2 = await workListOf(c, miniapp, o2.id);
    assert.equal(work2.summary.itemCount, 1);
    assert.equal(work2.summary.pendingReview.itemCount, 0);

    // O3：当前活动趟只有已撤回项，随后同项改为已替换（合成历史态）：撤销/替换都不算记录中 → pending。
    const s3 = await startSession(c, miniapp, o3.id);
    const item3 = await addManualItem(c, miniapp, o3.id, s3.id, o3.lines[0]!.id);
    await bearer(
      c.api
        .delete(`/api/v1/outbound/${o3.id}/work-sessions/${s3.id}/items/${item3.id}`)
        .set('Idempotency-Key', randomUUID()),
      miniapp,
    ).expect(200);
    const revokedView = await listAs(c, miniapp, { search: 'R5LIST-03', withFacets: '1' });
    assert.equal(revokedView.data.items[0]?.taskState, 'pending', '仅已撤回项不算记录中');
    await c.db.run("UPDATE outbound_work_items SET status='replaced' WHERE id=?", [item3.id]);
    const replacedView = await listAs(c, miniapp, { search: 'R5LIST-03', withFacets: '1' });
    assert.equal(replacedView.data.items[0]?.taskState, 'pending', '仅已替换项不算记录中');
    const work3 = await workListOf(c, miniapp, o3.id);
    assert.equal(work3.summary.itemCount, 0);
    assert.equal(work3.summary.pendingReview.itemCount, 0);

    // O4：当前活动趟有效项被标待核对（catalog_entry_review_marks，subject_kind=job_item）→ working。
    const s4 = await startSession(c, miniapp, o4.id);
    const item4 = await addManualItem(c, miniapp, o4.id, s4.id, o4.lines[0]!.id);
    await c.db.run(
      `INSERT INTO catalog_entry_review_marks
        (owner_code,subject_kind,subject_id,catalog_version_id,barcode,reason_code,status,note,created_at)
       VALUES('S9R5A','job_item',?,(SELECT MIN(version_id) FROM catalog_versions),NULL,'directory_corrected','pending',NULL,UTC_TIMESTAMP(3))`,
      [item4.id],
    );
    const work4 = await workListOf(c, miniapp, o4.id);
    assert.equal(work4.items.find((item) => item.id === item4.id)?.reviewStatus, 'pending');
    assert.equal(work4.summary.itemCount, 0);
    assert.equal(work4.summary.pendingReview.itemCount, 1);

    // O5：真实 Web 确认（发满）→ confirmed。
    const confirmed5 = await confirmOrder(web, o5.id, o5.lines[0]!.id, 2, 600_000);
    assert.equal(confirmed5.status, 'confirmed');

    // O9..O15：历史/终止/未识别业务状态（只读列表测试直接落状态列，模拟存量历史单）。
    for (const [order, status] of [
      [o9, 'short_closed'],
      [o10, 'voided'],
      [o11, 'cancelled'],
      [o12, 'audited'],
      [o13, 'submit'],
      [o14, 'frozen'],
      [o15, 'legacy_unknown'],
    ] as const)
      await c.db.run('UPDATE outbound_orders SET status=? WHERE id=?', [status, order.id]);

    // O16：真实 Web 部分发货（仍有待发量，当前无活动趟）→ pending；保留 partially_shipped 业务标签。
    const partial16 = await confirmOrder(web, o16.id, o16.lines[0]!.id, 1, 300_000);
    assert.equal(partial16.status, 'partially_shipped');
    assert.equal(
      String((await c.db.get('SELECT status FROM outbound_orders WHERE id=?', [o16.id]))?.status),
      'partially_shipped',
    );

    // O17：旧趟已取消（有有效作业项）、新活动趟尚无作业项 → 仅历史不算，pending。
    const s17 = await startSession(c, miniapp, o17.id);
    const item17 = await addManualItem(c, miniapp, o17.id, s17.id, o17.lines[0]!.id);
    await bearer(
      c.api
        .delete(`/api/v1/outbound/${o17.id}/work-sessions/${s17.id}/items/${item17.id}`)
        .set('Idempotency-Key', randomUUID()),
      miniapp,
    ).expect(200);
    const beforeChange = detailSchema.parse((await web.get(`/api/v1/outbound/${o17.id}`).expect(200)).body.data);
    const changed = await webSend(web, 'post', `/outbound/${o17.id}/trips/${s17.tripId}/vehicle`, {
      revision: beforeChange.revision,
      digest: beforeChange.digest,
      vehicleNo: '苏F-R5换车新',
      reason: 'R5 列表同源旧趟验证',
    });
    assert.equal(changed.status, 200, JSON.stringify(changed.body));
    // 合成历史态：让旧趟留下一条 status='active' 的作业项（真实流程中旧趟取消前须先撤回，此处只为验证旧趟不参与当前任务状态）。
    await c.db.run("UPDATE outbound_work_items SET status='active',ended_by=NULL,ended_at=NULL WHERE id=?", [item17.id]);
    const trips17 = await c.db.all('SELECT id,status FROM outbound_trips WHERE order_id=? ORDER BY trip_no', [o17.id]);
    assert.ok(trips17.some((trip) => String(trip.id) === String(s17.tripId) && String(trip.status) === 'cancelled'));
    assert.equal(trips17.filter((trip) => ['loading', 'weight_pending'].includes(String(trip.status))).length, 1);
    const work17 = await workListOf(c, miniapp, o17.id);
    assert.equal(work17.context.activeTrip?.vehicleNo, '苏F-R5换车新');
    assert.notEqual(work17.context.activeTrip?.id, s17.tripId);
    assert.equal(work17.items.find((item) => item.id === item17.id)?.status, 'active');

    await t.test('search 多字段包含 OR，trim/长度/通配符合法，空搜索等于不限制', async () => {
      const byNo = await listAs(c, miniapp, { search: 'R5LIST-05' });
      assert.equal(byNo.data.total, 1);
      assert.equal(byNo.data.items[0]?.id, o5.id);

      const byVehicle = await listAs(c, miniapp, { search: '苏F-R5同车' });
      assert.deepEqual(idsOf(byVehicle.data), [o1.id, o2.id].sort());
      assert.notEqual(byVehicle.data.items[0]?.customerName, byVehicle.data.items[1]?.customerName, '同车两家不合并');

      const byOwnerB = await listAs(c, miniapp, { search: '深蓝货主乙' });
      assert.deepEqual(idsOf(byOwnerB.data), [o8.id]);
      assert.equal(byOwnerB.data.items[0]?.ownerCode, 'S9R5B');

      const byOwnerA = await listAs(c, miniapp, { search: '钢蓝货主' });
      assert.equal(byOwnerA.data.total, 16);
      assert.ok(!byOwnerA.data.items.some((item) => item.id === o8.id));

      const byCustomerName = await listAs(c, miniapp, { search: '客户 3', owner: 'S9R5A' });
      assert.deepEqual(idsOf(byCustomerName.data), [o5.id, o11.id, o14.id].sort());

      const byCustomerCode = await listAs(c, miniapp, { search: 'DEMO-CUST-3', owner: 'S9R5A' });
      assert.deepEqual(idsOf(byCustomerCode.data), [o5.id, o11.id, o14.id].sort());

      const all = await listAs(c, miniapp, { search: 'R5LIST' });
      assert.equal(all.data.total, 17);
      assert.ok(all.data.items.every((item) => item.orderNo.startsWith('R5LIST-')));
      assert.ok(all.data.items.every((item) => !('taskState' in item) && !('sameVehicleCount' in item)));
      assert.ok(!('counts' in all.raw), '未传 withFacets 不返回 counts');

      // trim 后包含匹配；空白搜索等价不限制（种子 3 单 + R5LIST 17 单）。
      assert.equal((await listAs(c, miniapp, { search: '  R5LIST-05  ' })).data.total, 1);
      assert.equal((await listAs(c, miniapp, { search: '   ' })).data.total, 20);

      // 字面量 %/_ 必须转义：不得变成全表通配；80 通过、81 → 422。
      assert.equal((await listAs(c, miniapp, { search: '%' })).data.total, 0);
      assert.equal((await listAs(c, miniapp, { search: 'R5LIST_05' })).data.total, 0);
      await bearer(c.api.get('/api/v1/outbound').query({ search: 'a'.repeat(80) }), miniapp).expect(200);
      await bearer(c.api.get('/api/v1/outbound').query({ search: 'a'.repeat(81) }), miniapp).expect(422);

      const empty = await listAs(c, miniapp, { search: '查无此单-x9', withFacets: '1' });
      assert.equal(empty.data.total, 0);
      assert.deepEqual(empty.data.items, []);
      assert.deepEqual(empty.data.counts, { all: 0, pending: 0, working: 0, confirmed: 0, other: 0 });
    });

    await t.test('withFacets=1 返回全量 counts、每条 taskState/sameVehicleCount 与各业务状态映射', async () => {
      const all = await listAs(c, miniapp, { search: 'R5LIST', withFacets: '1', pageSize: 50 });
      assert.equal(all.data.total, 17);
      assert.equal(all.data.items.length, 17);
      assert.deepEqual(all.data.counts, FULL_COUNTS);
      const counts = all.data.counts!;
      assert.equal(counts.all, counts.pending + counts.working + counts.confirmed + counts.other);

      const expected: Record<string, OutboundTaskState> = {
        [o1.id]: 'pending',
        [o2.id]: 'working',
        [o3.id]: 'pending',
        [o4.id]: 'working',
        [o5.id]: 'confirmed',
        [o6.id]: 'pending',
        [o7.id]: 'pending',
        [o8.id]: 'pending',
        [o9.id]: 'other',
        [o10.id]: 'other',
        [o11.id]: 'other',
        [o12.id]: 'other',
        [o13.id]: 'other',
        [o14.id]: 'working',
        [o15.id]: 'other',
        [o16.id]: 'pending',
        [o17.id]: 'pending',
      };
      for (const item of all.data.items) assert.equal(item.taskState, expected[item.id], `${item.orderNo} taskState`);

      // 同车两家（O1/O2 不同收货方）各 2 单；同车别车 3 单；历史车 7 单；空车号各 1。
      assert.equal(sameVehicleOf(all.data, o1.id), 2);
      assert.equal(sameVehicleOf(all.data, o2.id), 2);
      assert.equal(sameVehicleOf(all.data, o3.id), 3);
      assert.equal(sameVehicleOf(all.data, o4.id), 3);
      assert.equal(sameVehicleOf(all.data, o5.id), 3);
      assert.equal(sameVehicleOf(all.data, o6.id), 1, '空车号按单隔离');
      assert.equal(sameVehicleOf(all.data, o7.id), 1, '仅空白车号按单隔离');
      for (const id of [o9.id, o10.id, o11.id, o12.id, o13.id, o14.id, o15.id])
        assert.equal(sameVehicleOf(all.data, id), 7);
      assert.equal(sameVehicleOf(all.data, o8.id), 1);
      assert.equal(sameVehicleOf(all.data, o17.id), 1);

      // 小页分页仍用完整结果统计：pageSize=1 定位到 O1 所在页，counts/sameVehicleCount 不缩到当前页。
      const index = all.data.items.findIndex((item) => item.id === o1.id) + 1;
      assert.ok(index > 0);
      const small = await listAs(c, miniapp, { search: 'R5LIST', withFacets: '1', page: index, pageSize: 1 });
      assert.equal(small.data.items.length, 1);
      assert.equal(small.data.items[0]?.id, o1.id);
      assert.equal(small.data.total, 17);
      assert.deepEqual(small.data.counts, FULL_COUNTS);
      assert.equal(small.data.items[0]?.taskState, 'pending');
      assert.equal(small.data.items[0]?.sameVehicleCount, 2, '同车 O2 不在当前页仍计入');
      const firstPage = await listAs(c, miniapp, { search: 'R5LIST', withFacets: '1', page: 1, pageSize: 2 });
      assert.equal(firstPage.data.items.length, 2);
      assert.equal(firstPage.data.total, 17);
      assert.deepEqual(firstPage.data.counts, FULL_COUNTS);
      for (const item of firstPage.data.items) assert.equal(item.sameVehicleCount, sameVehicleOf(all.data, item.id));

      // 旧的空/无结果 + withFacets：counts 全 0。
      const none = await listAs(c, miniapp, { search: 'R5LIST-x', withFacets: '1' });
      assert.equal(none.data.total, 0);
      assert.deepEqual(none.data.counts, { all: 0, pending: 0, working: 0, confirmed: 0, other: 0 });

      // 非法开关/任务状态 422；withFacets=0 等同未请求（不出现任何新键）。
      await bearer(c.api.get('/api/v1/outbound').query({ withFacets: 'true' }), miniapp).expect(422);
      await bearer(c.api.get('/api/v1/outbound').query({ taskState: 'other' }), miniapp).expect(422);
      const off = await listAs(c, miniapp, { search: 'R5LIST', withFacets: '0' });
      assert.deepEqual(Object.keys(off.raw).sort(), ['items', 'page', 'pageSize', 'total']);
      assert.ok(off.data.items.every((item) => !('taskState' in item) && !('sameVehicleCount' in item)));
    });

    await t.test('taskState 过滤与 counts 排除当前 taskState；sameVehicleCount 按含 taskState 的全量结果', async () => {
      const pending = await listAs(c, miniapp, { search: 'R5LIST', taskState: 'pending', withFacets: '1', pageSize: 50 });
      assert.equal(pending.data.total, 7);
      assert.deepEqual(idsOf(pending.data), [o1.id, o3.id, o6.id, o7.id, o8.id, o16.id, o17.id].sort());
      assert.deepEqual(pending.data.counts, FULL_COUNTS, 'counts 排除当前 taskState');
      assert.ok(pending.data.items.every((item) => item.taskState === 'pending'));
      assert.ok(pending.data.items.every((item) => item.sameVehicleCount === 1), '同车其他状态单不计入当前 taskState 的同车数');

      const working = await listAs(c, miniapp, { search: 'R5LIST', taskState: 'working', withFacets: '1', pageSize: 50 });
      assert.equal(working.data.total, 3);
      assert.deepEqual(idsOf(working.data), [o2.id, o4.id, o14.id].sort());
      assert.deepEqual(working.data.counts, FULL_COUNTS);
      assert.ok(working.data.items.every((item) => item.taskState === 'working'));
      assert.ok(working.data.items.every((item) => item.sameVehicleCount === 1));

      const confirmed = await listAs(c, miniapp, { search: 'R5LIST', taskState: 'confirmed', withFacets: '1' });
      assert.equal(confirmed.data.total, 1);
      assert.deepEqual(idsOf(confirmed.data), [o5.id]);
      assert.equal(confirmed.data.items[0]?.taskState, 'confirmed');
      assert.equal(confirmed.data.items[0]?.sameVehicleCount, 1);
      assert.deepEqual(confirmed.data.counts, FULL_COUNTS);

      const explicitAll = await listAs(c, miniapp, { search: 'R5LIST', taskState: 'all', withFacets: '1' });
      assert.equal(explicitAll.data.total, 17);
      assert.deepEqual(explicitAll.data.counts, FULL_COUNTS);

      // 无 withFacets 的 taskState 过滤仍生效，但响应不带新字段。
      const lean = await listAs(c, miniapp, { search: 'R5LIST', taskState: 'working' });
      assert.equal(lean.data.total, 3);
      assert.deepEqual(Object.keys(lean.raw).sort(), ['items', 'page', 'pageSize', 'total']);
      assert.ok(lean.data.items.every((item) => !('taskState' in item) && !('sameVehicleCount' in item)));

      // 无匹配 taskState：items 空但 counts 仍按其他筛选完整统计。
      const emptyConfirmed = await listAs(c, miniapp, {
        search: 'R5LIST',
        status: 'open',
        taskState: 'confirmed',
        withFacets: '1',
      });
      assert.equal(emptyConfirmed.data.total, 0);
      assert.deepEqual(emptyConfirmed.data.items, []);
      assert.deepEqual(emptyConfirmed.data.counts, { all: 8, pending: 6, working: 2, confirmed: 0, other: 0 });
    });

    await t.test('search/taskState 与旧 vehicle/status/owner/keyword 组合 AND；counts 随其他筛选联动', async () => {
      const sameVehicle = await listAs(c, miniapp, { search: 'R5LIST', vehicle: '同车', withFacets: '1', pageSize: 50 });
      assert.deepEqual(idsOf(sameVehicle.data), [o1.id, o2.id].sort());
      assert.equal(sameVehicle.data.total, 2);
      assert.deepEqual(sameVehicle.data.counts, { all: 2, pending: 1, working: 1, confirmed: 0, other: 0 });
      assert.equal(sameVehicleOf(sameVehicle.data, o1.id), 2);
      assert.equal(sameVehicleOf(sameVehicle.data, o2.id), 2);
      const customers = sameVehicle.data.items.map((item) => item.customerName).sort();
      assert.equal(new Set(customers).size, 2, '同车两家收货方各自保留');

      const sameVehicleWorking = await listAs(c, miniapp, {
        search: 'R5LIST',
        vehicle: '同车',
        taskState: 'working',
        withFacets: '1',
      });
      assert.deepEqual(idsOf(sameVehicleWorking.data), [o2.id]);
      assert.deepEqual(sameVehicleWorking.data.counts, { all: 2, pending: 1, working: 1, confirmed: 0, other: 0 });
      assert.equal(sameVehicleWorking.data.items[0]?.sameVehicleCount, 1, '同车数含 taskState，排除待开始 O1');

      const openStatus = await listAs(c, miniapp, { search: 'R5LIST', status: 'open', withFacets: '1', pageSize: 50 });
      assert.equal(openStatus.data.total, 8);
      assert.deepEqual(idsOf(openStatus.data), [o1.id, o2.id, o3.id, o4.id, o6.id, o7.id, o8.id, o17.id].sort());
      assert.deepEqual(openStatus.data.counts, { all: 8, pending: 6, working: 2, confirmed: 0, other: 0 });
      assert.equal(sameVehicleOf(openStatus.data, o1.id), 2);
      assert.equal(sameVehicleOf(openStatus.data, o3.id), 2, '同车 open 的 O4 计入同车数');
      assert.equal(sameVehicleOf(openStatus.data, o5.id), undefined);

      const openWorking = await listAs(c, miniapp, {
        search: 'R5LIST',
        status: 'open',
        taskState: 'working',
        withFacets: '1',
      });
      assert.deepEqual(idsOf(openWorking.data), [o2.id, o4.id].sort());
      assert.deepEqual(openWorking.data.counts, { all: 8, pending: 6, working: 2, confirmed: 0, other: 0 });
      assert.ok(openWorking.data.items.every((item) => item.sameVehicleCount === 1));

      const frozen = await listAs(c, miniapp, { search: 'R5LIST', status: 'frozen', withFacets: '1' });
      assert.deepEqual(idsOf(frozen.data), [o14.id]);
      assert.equal(frozen.data.items[0]?.taskState, 'working', '历史 frozen 归记录中');
      assert.deepEqual(frozen.data.counts, { all: 1, pending: 0, working: 1, confirmed: 0, other: 0 });

      const otherOwner = await listAs(c, miniapp, {
        search: 'R5LIST',
        owner: 'S9R5B',
        taskState: 'confirmed',
        withFacets: '1',
      });
      assert.equal(otherOwner.data.total, 0);
      assert.deepEqual(otherOwner.data.items, []);
      assert.deepEqual(otherOwner.data.counts, { all: 1, pending: 1, working: 0, confirmed: 0, other: 0 });

      // 旧 keyword 仍是单号前缀，与 search 同时传时 AND。
      assert.equal((await listAs(c, miniapp, { keyword: 'R5LIST-0', search: '苏F-R5同车' })).data.total, 2);
      assert.equal((await listAs(c, miniapp, { keyword: 'R5LIST-1', search: '苏F-R5同车' })).data.total, 0);
      assert.equal((await listAs(c, miniapp, { keyword: 'R5LIST' })).data.total, 17, 'keyword 命中全部 R5LIST 前缀');
      assert.equal((await listAs(c, miniapp, { keyword: '05' })).data.total, 0, 'keyword 不是包含搜索');

      // 旧 owner 未知编码语义保持：422 OWNER_NOT_FOUND（不是空结果）。
      const unknownOwner = await bearer(
        c.api.get('/api/v1/outbound').query({ search: 'R5LIST', owner: 'NO-SUCH-OWNER', withFacets: '1' }),
        miniapp,
      );
      assert.equal(unknownOwner.status, 422);
      assert.equal(unknownOwner.body.code, 'OWNER_NOT_FOUND');
    });

    await t.test('partially_shipped 按当前趟进度归 pending/working 且保留业务标签', async () => {
      const before = await listAs(c, miniapp, { search: 'R5LIST-16', withFacets: '1' });
      assert.equal(before.data.items[0]?.status, 'partially_shipped');
      assert.equal(before.data.items[0]?.taskState, 'pending');
      assert.deepEqual(before.data.counts, { all: 1, pending: 1, working: 0, confirmed: 0, other: 0 });

      const session = await startSession(c, miniapp, o16.id);
      await addManualItem(c, miniapp, o16.id, session.id, o16.lines[0]!.id);
      const after = await listAs(c, miniapp, { search: 'R5LIST-16', withFacets: '1' });
      assert.equal(after.data.items[0]?.status, 'partially_shipped', '业务状态标签不变');
      assert.equal(after.data.items[0]?.taskState, 'working');
      assert.deepEqual(after.data.counts, { all: 1, pending: 0, working: 1, confirmed: 0, other: 0 });

      const full = await listAs(c, miniapp, { search: 'R5LIST', withFacets: '1' });
      assert.deepEqual(full.data.counts, { all: 17, pending: 6, working: 4, confirmed: 1, other: 6 });
    });

    await t.test('只读查询零写入：分页计数与搜索不改单据/作业/库存/审计', async () => {
      const before = await c.db.get(
        `SELECT
          (SELECT COUNT(*) FROM outbound_orders) AS orders,
          (SELECT COUNT(*) FROM outbound_work_items) AS items,
          (SELECT COUNT(*) FROM outbound_work_events) AS events,
          (SELECT COUNT(*) FROM stock_journal) AS journal,
          (SELECT COUNT(*) FROM outbound_shipments) AS shipments,
          (SELECT COUNT(*) FROM operation_log) AS audits`,
      );
      await listAs(c, miniapp, { search: 'R5LIST', taskState: 'working', withFacets: '1', page: 2, pageSize: 3 });
      await listAs(c, miniapp, { search: '苏F-R5同车', withFacets: '1' });
      const after = await c.db.get(
        `SELECT
          (SELECT COUNT(*) FROM outbound_orders) AS orders,
          (SELECT COUNT(*) FROM outbound_work_items) AS items,
          (SELECT COUNT(*) FROM outbound_work_events) AS events,
          (SELECT COUNT(*) FROM stock_journal) AS journal,
          (SELECT COUNT(*) FROM outbound_shipments) AS shipments,
          (SELECT COUNT(*) FROM operation_log) AS audits`,
      );
      assert.deepEqual(after, before);
    });
  } finally {
    await c.dispose();
  }
});

// ---------------------------------------------------------------------------
// 3) Web/PDA 旧调用兼容回归（独立干净库，仅种子 3 单）
// ---------------------------------------------------------------------------
test('P13-WX R5 旧 keyword Web/PDA 兼容回归：原响应键/排序/分页/状态筛选不变，新参数不传不出现', async () => {
  const c = await fixture();
  try {
    const { pda } = await tokens(c);
    const web = await webAgent(c);
    const oldKeys = ['items', 'page', 'pageSize', 'total'];

    // Web 旧调用：keyword 单号前缀 + 服务端分页；种子 createdAt 相同按 id DESC，page=2 返回最小 id。
    const webPage1 = await web.get('/api/v1/outbound').query({ page: 1, pageSize: 2, keyword: 'DEMO-OUT-20261107-00' }).expect(200);
    assert.deepEqual(Object.keys(webPage1.body.data).sort(), oldKeys);
    assert.equal(webPage1.body.data.total, 3);
    assert.equal(webPage1.body.data.page, 1);
    assert.equal(webPage1.body.data.pageSize, 2);
    assert.deepEqual(
      webPage1.body.data.items.map((item: { id: string }) => item.id),
      ['DEMO-003', 'DEMO-002'],
    );
    for (const item of webPage1.body.data.items) {
      assert.ok(!('taskState' in item) && !('sameVehicleCount' in item), 'Web 旧响应条目无新字段');
      assert.ok(!('counts' in webPage1.body.data));
    }
    const webPage2 = await web.get('/api/v1/outbound').query({ page: 2, pageSize: 2, keyword: 'DEMO-OUT-20261107-00' }).expect(200);
    assert.deepEqual(
      webPage2.body.data.items.map((item: { id: string }) => item.id),
      ['DEMO-001'],
    );
    assert.equal(webPage2.body.data.total, 3);

    // 旧 keyword 语义：前缀匹配（包含值不命中）；status 仍按业务状态精确过滤；其他旧筛选保留。
    assert.equal((await web.get('/api/v1/outbound').query({ keyword: '20261107' }).expect(200)).body.data.total, 0);
    assert.equal((await web.get('/api/v1/outbound').query({ keyword: 'DEMO-OUT-20261107-003' }).expect(200)).body.data.total, 1);
    assert.equal((await web.get('/api/v1/outbound').query({ keyword: 'DEMO-OUT-20261107-00', status: 'open' }).expect(200)).body.data.total, 3);
    assert.equal((await web.get('/api/v1/outbound').query({ status: 'confirmed' }).expect(200)).body.data.total, 0);
    assert.equal((await web.get('/api/v1/outbound').query({ vehicle: '测试车辆 2' }).expect(200)).body.data.total, 1);

    // 仅新增参数默认值（taskState=all / withFacets=0）也不改变旧响应形状与排序。
    const sameAsOld = await web
      .get('/api/v1/outbound')
      .query({ page: 1, pageSize: 2, keyword: 'DEMO-OUT-20261107-00', taskState: 'all', withFacets: '0' })
      .expect(200);
    assert.deepEqual(Object.keys(sameAsOld.body.data).sort(), oldKeys);
    assert.deepEqual(
      sameAsOld.body.data.items.map((item: { id: string }) => item.id),
      ['DEMO-003', 'DEMO-002'],
    );

    // PDA 旧调用：/scan/plans 只传 page/pageSize，响应/排序/分页不变且无新字段。
    const pdaPlans = await bearer(c.api.get('/api/v1/scan/plans').query({ page: 1, pageSize: 50 }), pda).expect(200);
    assert.deepEqual(Object.keys(pdaPlans.body.data).sort(), oldKeys);
    assert.equal(pdaPlans.body.data.total, 3);
    assert.deepEqual(
      pdaPlans.body.data.items.map((item: { id: string }) => item.id),
      ['DEMO-003', 'DEMO-002', 'DEMO-001'],
    );
    for (const item of pdaPlans.body.data.items)
      assert.ok(!('taskState' in item) && !('sameVehicleCount' in item));
    const pdaOutbound = await bearer(
      c.api.get('/api/v1/outbound').query({ page: 1, pageSize: 10, keyword: 'DEMO-OUT-20261107-001' }),
      pda,
    ).expect(200);
    assert.deepEqual(Object.keys(pdaOutbound.body.data).sort(), oldKeys);
    assert.equal(pdaOutbound.body.data.total, 1);
    assert.ok(!('taskState' in pdaOutbound.body.data.items[0]));
    // PDA 旧行为不接受 Web 确认仍由既有测试覆盖；本用例只验证读取合同未变。
  } finally {
    await c.dispose();
  }
});
