import { test } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import {
  auditActions,
  detailSchema,
  listCellText,
  listFields,
  outboundTripFieldText,
  summarizeOutboundTrips,
  tripListSchema,
  tripSaveInputSchema,
  webInboundQuerySchema,
  webOutboundQuerySchema,
  webOutboundRowSchema,
  type WebOutboundRow,
} from '@wms/contracts';
import { fixture } from './fixture.ts';
import { outboundPredicate } from '../src/features/web-lists/outbound.ts';

async function setup() {
  const c = await fixture();
  await c.db.run(
    "UPDATE stock_aggregate SET packages=200,weight_tonnes='60.0000' WHERE product_code='ACR-032'",
  );
  const web = request.agent(c.app);
  await web
    .post('/api/v1/auth/login')
    .send({ username: 'owner', password: 'test-only-password', channel: 'web' })
    .expect(200);
  const send = (path: string, input: object, method: 'post' | 'patch' = 'post', key = randomUUID()) => {
    const body = method === 'post' && /\/confirm$/.test(path) && input && !('containerType' in input)
      ? { ...input, containerType: 'large' } : input;
    return web[method](`/api/v1${path}`).set('Origin', 'http://127.0.0.1:5173').set('Idempotency-Key', key).send(body);
  };
  const create = async (options: { planContainerNo?: string; plannedPackages?: number } = {}) => {
    const planned = options.plannedPackages ?? 20;
    const created = await send('/outbound', {
      customerCode: 'DEMO-CUST-1',
      ownerCode: 'DEMO-SUPPLIER',
      warehouseCode: 'DEMO-WH',
      vehicleNo: 'P21-LIST',
      ...(options.planContainerNo === undefined ? {} : { containerNo: options.planContainerNo }),
      lines: [{ productCode: 'ACR-032', plannedPackages: planned, plannedWeightGrams: planned * 300000 }],
    }).expect(200);
    return detailSchema.parse(created.body.data);
  };
  const order = (id: string) =>
    web.get(`/api/v1/outbound/${id}`).expect(200).then((r) => detailSchema.parse(r.body.data));
  const tripsOf = async (id: string) =>
    tripListSchema.parse((await web.get(`/api/v1/outbound/${id}/trips`).expect(200)).body.data);
  const start = async (
    orderId: string,
    options: { vehicleNo?: string; containerNo?: string | null } = {},
  ) => {
    const d = await order(orderId);
    return tripListSchema.parse(
      (
        await send(`/outbound/${orderId}/trips`, {
          revision: d.revision,
          digest: d.digest,
          ...options,
        }).expect(200)
      ).body.data,
    );
  };
  const confirm = async (
    orderId: string,
    tripId: string,
    packages: number,
    options: { containerNo?: string | null } = {},
  ) => {
    const t = await tripsOf(orderId);
    const d = await order(orderId);
    const res = await send(`/outbound/${orderId}/confirm`, {
      revision: t.revision,
      digest: t.digest,
      tripId,
      ...options,
      lines: [{ lineId: d.lines[0]!.id, actualPackages: packages, actualWeightGrams: packages * 300000 }],
    });
    assert.equal(res.status, 200, JSON.stringify(res.body));
  };
  const cancel = async (orderId: string, tripId: string) => {
    const t = await tripsOf(orderId);
    await send(`/outbound/${orderId}/trips/${tripId}/cancel`, {
      revision: t.revision,
      digest: t.digest,
      reason: '空车取消',
    }).expect(200);
  };
  const list = async (query: Record<string, string>) => {
    const res = await web.get('/api/v1/web/lists/outbound').query(query);
    return res;
  };
  return { ...c, web, send, create, order, tripsOf, start, confirm, cancel, list };
}

function rowByOrder(rows: WebOutboundRow[], orderNo: string): WebOutboundRow {
  const row = rows.find((item) => item.orderNo === orderNo);
  assert.ok(row, `missing row ${orderNo}`);
  return row;
}

test('P21 出库列表 trips[]/摘要（D1）：全趟含取消、有效趟=非取消、去重计数、无有效趟/历史空；搜索含取消趟且去重', async () => {
  const c = await setup();
  try {
    const baseTotal = (await c.list({ pageSize: '50' })).body.data.total;
    // A：3 趟（2 有效 + 1 取消）；计划/趟柜号含 44567（取消趟也含）。
    const a = await c.create({ planContainerNo: 'PLAN-44567-A' });
    const a1 = await c.start(a.id, { vehicleNo: 'VA1', containerNo: 'TGHU44567A' });
    await c.confirm(a.id, a1.current!.id, 5);
    const a2 = await c.start(a.id, { vehicleNo: 'VA2' });
    await c.confirm(a.id, a2.current!.id, 5);
    const a3 = await c.start(a.id, { vehicleNo: 'VA3', containerNo: 'MSCU44567C' });
    await c.cancel(a.id, a3.current!.id);
    // B：3 趟同车同柜（去重后不多报“等N”）。
    const b = await c.create({ planContainerNo: 'PB0' });
    for (let i = 0; i < 3; i++) {
      const started = await c.start(b.id, { vehicleNo: 'VB', containerNo: 'CC-B' });
      await c.confirm(b.id, started.current!.id, 5);
    }
    // C：3 有效趟，车号 VC1/VC2/VC1，柜号 CC-A/CC-B/CC-A。
    const cc = await c.create({ planContainerNo: 'PC0' });
    for (const [vehicleNo, containerNo] of [
      ['VC1', 'CC-A'],
      ['VC2', 'CC-B'],
      ['VC1', 'CC-A'],
    ] as const) {
      const started = await c.start(cc.id, { vehicleNo, containerNo });
      await c.confirm(cc.id, started.current!.id, 5);
    }
    // D：历史式 2 个 confirmed 有效趟、柜号全空、计划柜号非空。
    const d = await c.create({ planContainerNo: 'PLAN-D' });
    const d1 = await c.start(d.id, { vehicleNo: 'VD1', containerNo: null });
    await c.confirm(d.id, d1.current!.id, 5);
    const d2 = await c.start(d.id, { vehicleNo: 'VD2' });
    await c.confirm(d.id, d2.current!.id, 5);
    // E：无趟次，仅有计划柜号。
    const e = await c.create({ planContainerNo: 'PLAN-E' });

    // keyword 44567：计划柜号 OR 趟1 OR 取消趟3 命中，同一单只出现 1 次；合计不重复。
    const hit = await c.list({ keyword: '44567', pageSize: '50' });
    assert.equal(hit.status, 200);
    assert.equal(hit.body.data.items.length, 1);
    assert.equal(hit.body.data.total, 1);
    const rowA = hit.body.data.items[0] as WebOutboundRow;
    assert.equal(rowA.id, a.id);
    assert.equal(rowA.orderNo, a.orderNo);
    assert.equal(rowA.containerNo, 'PLAN-44567-A');
    assert.equal(rowA.tripVehicleSummary, 'VA1 等2辆');
    assert.equal(rowA.tripContainerSummary, 'TGHU44567A');
    assert.deepEqual(
      rowA.trips.map((trip) => [trip.tripNo, trip.status, trip.vehicleNo, trip.containerNo]),
      [
        [1, 'confirmed', 'VA1', 'TGHU44567A'],
        [2, 'confirmed', 'VA2', null],
        [3, 'cancelled', 'VA3', 'MSCU44567C'],
      ],
    );
    assert.equal(hit.body.data.matchedTotals, undefined);
    assert.equal(hit.body.data.summary.documents, 1);
    assert.equal(hit.body.data.summary.plannedPackages, 20);
    assert.equal(hit.body.data.summary.actualPackages, 10);
    assert.equal(
      Object.values(hit.body.data.statusCounts as Record<string, number>).reduce((sum, n) => sum + n, 0),
      1,
    );

    // 高级筛选 containerNo（包含匹配）：仅命中取消趟柜号也返回该单 1 次；行仍返回全部趟次/摘要仍按有效趟。
    for (const [query, label] of [
      [{ containerNo: '44567' }, 'partial'],
      [{ containerNo: 'MSCU44567C' }, 'cancelled-only'],
      [{ containerNo: 'PLAN-44567-A' }, 'plan'],
      [{ keyword: 'TGHU' }, 'keyword-partial'],
      [{ keyword: '44567', containerNo: 'MSCU44567C' }, 'keyword+containerNo'],
    ] as const) {
      const res = await c.list({ ...query, pageSize: '50' });
      assert.equal(res.status, 200, label);
      assert.equal(res.body.data.items.length, 1, label);
      assert.equal(res.body.data.total, 1, label);
      assert.equal(res.body.data.summary.documents, 1, label);
      const row = res.body.data.items[0] as WebOutboundRow;
      assert.equal(row.id, a.id, label);
      assert.equal(row.trips.length, 3, label);
      assert.equal(row.tripContainerSummary, 'TGHU44567A', label);
    }
    // 组合 AND：命中/未命中。
    assert.equal((await c.list({ containerNo: '44567', customer: 'DEMO-CUST-1' })).body.data.total, 1);
    assert.equal((await c.list({ containerNo: '44567', customer: 'NO-SUCH-CUSTOMER' })).body.data.total, 0);
    assert.equal((await c.list({ containerNo: 'no-such-container' })).body.data.total, 0);
    assert.equal((await c.list({ keyword: 'no-such-keyword' })).body.data.total, 0);
    // 空参数不生效；未知参数仍 422。
    const all = await c.list({ containerNo: '', keyword: '', pageSize: '50' });
    assert.equal(all.body.data.total, baseTotal + 5);
    assert.equal((await c.list({ containerNo: 'x', bogus: '1' })).status, 422);
    // UIC-3：documentNo 只匹配出库单号（order_no），不命中计划/趟次柜号；containerNo 只匹配柜号；二者 AND。
    const byDocumentNo = await c.list({ documentNo: a.orderNo, pageSize: '50' });
    assert.equal(byDocumentNo.status, 200);
    assert.equal(byDocumentNo.body.data.items.length, 1);
    assert.equal(byDocumentNo.body.data.total, 1);
    assert.equal(byDocumentNo.body.data.items[0].id, a.id);
    assert.equal(byDocumentNo.body.data.items[0].trips.length, 3);
    assert.equal(byDocumentNo.body.data.summary.documents, 1);
    assert.equal(
      Object.values(byDocumentNo.body.data.statusCounts as Record<string, number>).reduce((sum, n) => sum + n, 0),
      1,
    );
    assert.equal(byDocumentNo.body.data.matchedTotals, undefined);
    const partialOrderNo = a.orderNo.slice(2);
    const byPartialDocumentNo = await c.list({ documentNo: partialOrderNo, pageSize: '50' });
    assert.equal(byPartialDocumentNo.status, 200);
    assert.ok(byPartialDocumentNo.body.data.items.some((row: WebOutboundRow) => row.id === a.id));
    assert.equal((await c.list({ documentNo: 'MSCU44567C', pageSize: '50' })).body.data.total, 0);
    assert.equal((await c.list({ documentNo: 'PLAN-44567-A', pageSize: '50' })).body.data.total, 0);
    assert.equal((await c.list({ containerNo: a.orderNo, pageSize: '50' })).body.data.total, 0);
    const bothHit = await c.list({ documentNo: a.orderNo, containerNo: 'MSCU44567C', pageSize: '50' });
    assert.equal(bothHit.body.data.items.length, 1);
    assert.equal(bothHit.body.data.total, 1);
    assert.equal(bothHit.body.data.items[0].id, a.id);
    assert.equal((await c.list({ documentNo: a.orderNo, containerNo: 'CC-B', pageSize: '50' })).body.data.total, 0);
    // 旧 keyword 与 documentNo/containerNo 同时出现仍按 AND。
    assert.equal(
      (await c.list({ keyword: '44567', documentNo: a.orderNo, containerNo: 'MSCU44567C' })).body.data.total,
      1,
    );
    assert.equal((await c.list({ keyword: '44567', documentNo: 'NO-SUCH-DOC' })).body.data.total, 0);
    // 空/纯空白忽略；trim 生效；documentNo 超过 200 → 422；未知参数仍 422。
    assert.equal((await c.list({ documentNo: '   ', pageSize: '50' })).body.data.total, baseTotal + 5);
    assert.equal((await c.list({ documentNo: `  ${a.orderNo}  `, pageSize: '50' })).body.data.total, 1);
    assert.equal((await c.list({ documentNo: 'x'.repeat(201) })).status, 422);
    assert.equal((await c.list({ documentNo: 'x', bogus: '1' })).status, 422);
    // 与商品反查组合：matchedTotals 去重（仅此组合返回）。
    const matched = await c.list({
      containerNo: '44567',
      productCodes: 'ACR-032',
      productMode: 'any',
      pageSize: '50',
    });
    assert.equal(matched.body.data.items.length, 1);
    assert.equal(matched.body.data.matchedTotals.documentCount, 1);
    assert.equal(matched.body.data.matchedTotals.lineCount, 1);
    assert.equal(matched.body.data.matchedTotals.packages, 20);
    assert.equal((matched.body.data.items[0] as WebOutboundRow).matchedLines?.length, 1);

    // 逐单摘要口径。
    const listAll = await c.list({ pageSize: '50', sortBy: 'orderNo', direction: 'asc' });
    const ours = new Set([a.id, b.id, cc.id, d.id, e.id]);
    const rows = (listAll.body.data.items as WebOutboundRow[]).filter((row) => ours.has(row.id));
    assert.equal(rows.length, 5);
    const rowB = rowByOrder(rows, b.orderNo);
    assert.equal(rowB.tripVehicleSummary, 'VB');
    assert.equal(rowB.tripContainerSummary, 'CC-B');
    assert.equal(rowB.trips.length, 3);
    assert.deepEqual(rowB.trips.map((trip) => trip.containerNo), ['CC-B', 'CC-B', 'CC-B']);
    const rowC = rowByOrder(rows, cc.orderNo);
    assert.equal(rowC.tripVehicleSummary, 'VC1 等2辆');
    assert.equal(rowC.tripContainerSummary, 'CC-A 等2个');
    assert.deepEqual(rowC.trips.map((trip) => trip.containerNo), ['CC-A', 'CC-B', 'CC-A']);
    const rowD = rowByOrder(rows, d.orderNo);
    assert.equal(rowD.containerNo, 'PLAN-D');
    assert.equal(rowD.tripVehicleSummary, 'VD1 等2辆');
    assert.equal(rowD.tripContainerSummary, '—');
    assert.deepEqual(rowD.trips.map((trip) => trip.containerNo), [null, null]);
    const rowE = rowByOrder(rows, e.orderNo);
    assert.equal(rowE.containerNo, 'PLAN-E');
    assert.deepEqual(rowE.trips, []);
    assert.equal(rowE.tripVehicleSummary, null);
    assert.equal(rowE.tripContainerSummary, null);

    // trip-summaries 保持旧语义（不扩柜号/不用于多趟）。
    const f = await c.create({ planContainerNo: 'PLAN-F' });
    await c.start(f.id, { containerNo: 'CF' });
    const summaries = await c.web.get(`/api/v1/outbound/trip-summaries?ids=${f.id}`).expect(200);
    const current = summaries.body.data.items[0].currentTrip;
    assert.deepEqual(Object.keys(current).sort(), ['id', 'status', 'tripNo']);
    // 行 schema 严格：服务端行通过 webOutboundRowSchema；旧响应缺新字段按默认解析。
    assert.equal(webOutboundRowSchema.safeParse(rowA).success, true);
    const legacyRow = { ...rowA } as Record<string, unknown>;
    delete legacyRow.trips;
    delete legacyRow.tripVehicleSummary;
    delete legacyRow.tripContainerSummary;
    const parsedLegacy = webOutboundRowSchema.parse(legacyRow);
    assert.deepEqual(parsedLegacy.trips, []);
    assert.equal(parsedLegacy.tripVehicleSummary, null);
    assert.equal(parsedLegacy.tripContainerSummary, null);
    // UIC-3 旧库（p61Ready=false）分支：documentNo/containerNo 仅用 order_no/计划柜号，不拼 outbound_trips。
    const baseQuery = webOutboundQuerySchema.parse({ documentNo: 'DOC-1', containerNo: 'CON-1', keyword: 'DOC-1' });
    const legacyPredicate = outboundPredicate(baseQuery, null, [], false);
    assert.equal(legacyPredicate.sql.includes('outbound_trips'), false);
    assert.match(legacyPredicate.sql, /o\.order_no LIKE/);
    assert.match(legacyPredicate.sql, /o\.container_no LIKE/);
    assert.match(outboundPredicate(baseQuery, null, [], true).sql, /EXISTS \(SELECT 1 FROM outbound_trips/);
    console.log('P21_List trips_full=yes cancelled_in_trips=yes effective_nonCancelled=yes summaries=dedupe search_dedupe=1 matchedTotals=1');
  } finally {
    await c.dispose();
  }
});

test('P21 入库搜索/筛选：keyword 单号或表头柜号、containerNo 包含匹配、组合 AND、导出字段/_ — 口径与车号标签', async () => {
  const c = await setup();
  try {
    const send = c.send;
    const createInbound = async (receiptNo: string, containerNo?: string) => {
      const body: Record<string, unknown> = {
        receiptNo,
        supplierCode: 'DEMO-SUPPLIER',
        warehouseCode: 'DEMO-WH',
        vehicleNo: 'P21-IN-TRUCK',
        lines: [{ productCode: 'ACR-032', packages: 2, weightGrams: 600000 }],
      };
      if (containerNo !== undefined) body.containerNo = containerNo;
      const res = await send('/inbound', body);
      assert.equal(res.status, 200, JSON.stringify(res.body));
      return res.body.data;
    };
    const inA = await createInbound('P21IN-A', 'IN-4567-A');
    const inB = await createInbound('P21IN-B');
    assert.equal(inA.containerNo, 'IN-4567-A');
    assert.equal(inB.containerNo, null);
    const listIn = (query: Record<string, string>) =>
      c.web.get('/api/v1/web/lists/inbound').query(query).expect(200).then((r) => r.body.data);
    const byKeyword = await listIn({ keyword: '4567' });
    assert.equal(byKeyword.items.length, 1);
    assert.equal(byKeyword.items[0].id, inA.id);
    const byContainer = await listIn({ containerNo: '4567' });
    assert.equal(byContainer.items.length, 1);
    assert.equal(byContainer.items[0].id, inA.id);
    const byPartial = await listIn({ containerNo: 'IN-45' });
    assert.equal(byPartial.items.length, 1);
    const byKeywordReceipt = await listIn({ keyword: 'P21IN-B' });
    assert.equal(byKeywordReceipt.items.length, 1);
    assert.equal(byKeywordReceipt.items[0].id, inB.id);
    const combined = await listIn({ containerNo: '4567', supplier: 'DEMO-SUPPLIER', warehouse: 'DEMO-WH' });
    assert.equal(combined.items.length, 1);
    assert.equal((await listIn({ containerNo: '4567', warehouse: 'NO-SUCH' })).items.length, 0);
    const emptyB = await listIn({ keyword: 'P21IN-B' });
    assert.equal(emptyB.items[0].containerNo, null);
    // UIC-3：documentNo 只匹配入库单号（receipt_no），不命中表头柜号；containerNo 只匹配柜号；二者 AND。
    assert.equal((await listIn({ documentNo: '4567' })).items.length, 0);
    assert.equal((await listIn({ containerNo: 'P21IN-A' })).items.length, 0);
    const byDocumentNo = await listIn({ documentNo: 'P21IN-A' });
    assert.equal(byDocumentNo.items.length, 1);
    assert.equal(byDocumentNo.items[0].id, inA.id);
    assert.equal(byDocumentNo.items[0].containerNo, 'IN-4567-A');
    assert.equal((await listIn({ documentNo: '21IN-B' })).items[0].id, inB.id);
    const bothDocAndContainer = await listIn({ documentNo: 'P21IN-A', containerNo: 'IN-4567-A' });
    assert.equal(bothDocAndContainer.items.length, 1);
    assert.equal(bothDocAndContainer.items[0].id, inA.id);
    assert.equal((await listIn({ documentNo: 'P21IN-A', containerNo: 'P21IN-B' })).items.length, 0);
    assert.equal((await listIn({ keyword: '4567', documentNo: 'P21IN-B' })).items.length, 0);
    const allIn = await listIn({});
    const blankDoc = await listIn({ documentNo: '   ' });
    assert.equal(blankDoc.items.length, allIn.items.length);
    assert.equal(blankDoc.total, allIn.total);
    assert.equal((await listIn({ documentNo: '  P21IN-A  ' })).items[0].id, inA.id);
    await c.web.get('/api/v1/web/lists/inbound').query({ documentNo: 'x'.repeat(201) }).expect(422);
    await c.web.get('/api/v1/web/lists/inbound').query({ documentNo: 'x', bogus: '1' }).expect(422);

    // 字段/标签/文本：入库/出库 listFields 新增柜号并紧随车号；出库车号标签改“车号”；报表明细标签改“车号”。
    for (const kind of ['inbound', 'outbound'] as const) {
      const fields = listFields[kind];
      const vehicleIndex = fields.findIndex((field) => field.key === 'vehicleNo');
      const containerIndex = fields.findIndex((field) => field.key === 'containerNo');
      assert.ok(vehicleIndex >= 0 && containerIndex === vehicleIndex + 1, kind);
      assert.equal(fields[vehicleIndex]!.label, '车号', kind);
      assert.equal(fields[containerIndex]!.label, '柜号', kind);
      assert.equal(fields[containerIndex]!.type, 'text', kind);
      assert.notEqual(fields[containerIndex]!.width, 160, kind);
    }
    assert.equal(listFields['report-details'].find((field) => field.key === 'vehicleNo')!.label, '车号');
    assert.equal(
      listCellText('inbound', listFields.inbound.find((field) => field.key === 'containerNo')!, emptyB),
      '—',
    );
    assert.equal(
      listCellText('inbound', listFields.inbound.find((field) => field.key === 'containerNo')!, byKeyword.items[0]),
      'IN-4567-A',
    );
    // 其他字段既有空值 '-' 不改；report-details 的 containerNo 也不改（仍按既有规则）。
    assert.equal(
      listCellText('inbound', listFields.inbound.find((field) => field.key === 'deliveryNo')!, emptyB),
      '-',
    );
    assert.equal(
      listCellText(
        'report-details',
        listFields['report-details'].find((field) => field.key === 'containerNo')!,
        { containerNo: '' },
      ),
      '-',
    );

    // 契约/查询参数：containerNo 可选、trim、默认 ''；strict 拒绝未知。
    assert.equal(webInboundQuerySchema.parse({ containerNo: '  X1  ' }).containerNo, 'X1');
    assert.equal(webOutboundQuerySchema.parse({}).containerNo, '');
    assert.equal(webInboundQuerySchema.safeParse({ containerNo: 'x', bogus: '1' }).success, false);
    assert.equal(webOutboundQuerySchema.safeParse({ containerNo: 'x', bogus: '1' }).success, false);
    // UIC-3：documentNo 可选、trim、max 200、默认 ''；strict 仍拒绝未知。
    assert.equal(webInboundQuerySchema.parse({ documentNo: '  RK-1  ' }).documentNo, 'RK-1');
    assert.equal(webInboundQuerySchema.parse({}).documentNo, '');
    assert.equal(webOutboundQuerySchema.parse({ documentNo: '  CK-1  ' }).documentNo, 'CK-1');
    assert.equal(webOutboundQuerySchema.parse({}).documentNo, '');
    assert.equal(webInboundQuerySchema.safeParse({ documentNo: 'x'.repeat(201) }).success, false);
    assert.equal(webOutboundQuerySchema.safeParse({ documentNo: 'x'.repeat(201) }).success, false);
    assert.equal(webInboundQuerySchema.safeParse({ documentNo: 'x', bogus: '1' }).success, false);
    assert.equal(webOutboundQuerySchema.safeParse({ documentNo: 'x', bogus: '1' }).success, false);

    // 共享 helper 摘要/导出文本（D1/D6 样本）。
    const trip = (
      tripNo: number,
      status: 'loading' | 'weight_pending' | 'confirmed' | 'cancelled',
      vehicleNo: string,
      containerNo: string | null,
    ) => ({ tripNo, status, vehicleNo, containerNo });
    assert.deepEqual(
      summarizeOutboundTrips([
        trip(1, 'confirmed', 'V1', 'C1'),
        trip(2, 'confirmed', 'V2', null),
      ]),
      { hasEffectiveTrips: true, vehicleSummary: 'V1 等2辆', containerSummary: 'C1' },
    );
    assert.deepEqual(
      summarizeOutboundTrips([
        trip(1, 'confirmed', 'V1', 'C1'),
        trip(2, 'confirmed', 'V1', 'C1'),
        trip(3, 'confirmed', 'V1', 'C1'),
      ]),
      { hasEffectiveTrips: true, vehicleSummary: 'V1', containerSummary: 'C1' },
    );
    assert.deepEqual(
      summarizeOutboundTrips([
        trip(1, 'confirmed', 'V1', 'C1'),
        trip(2, 'confirmed', 'V2', 'C2'),
        trip(3, 'cancelled', 'V3', 'C3'),
      ]),
      { hasEffectiveTrips: true, vehicleSummary: 'V1 等2辆', containerSummary: 'C1 等2个' },
    );
    assert.deepEqual(
      summarizeOutboundTrips([trip(1, 'confirmed', 'V1', null)]),
      { hasEffectiveTrips: true, vehicleSummary: 'V1', containerSummary: '—' },
    );
    assert.deepEqual(summarizeOutboundTrips([trip(1, 'cancelled', 'V1', 'C1')]), {
      hasEffectiveTrips: false,
      vehicleSummary: null,
      containerSummary: null,
    });
    assert.deepEqual(summarizeOutboundTrips([]), {
      hasEffectiveTrips: false,
      vehicleSummary: null,
      containerSummary: null,
    });
    const tripsAB = [trip(1, 'confirmed', 'V1', 'C1'), trip(2, 'confirmed', 'V2', null)];
    assert.equal(outboundTripFieldText(tripsAB, 'HDR', 'vehicleNo'), '第1趟 V1；第2趟 V2');
    assert.equal(outboundTripFieldText(tripsAB, 'HDR', 'containerNo'), '第1趟 C1；第2趟 —');
    assert.equal(
      outboundTripFieldText(
        [
          trip(1, 'confirmed', 'V1', 'C1'),
          trip(2, 'confirmed', 'V1', 'C1'),
          trip(3, 'confirmed', 'V1', 'C1'),
        ],
        'HDR',
        'containerNo',
      ),
      '第1趟 C1；第2趟 C1；第3趟 C1',
    );
    assert.equal(
      outboundTripFieldText(
        [trip(1, 'confirmed', 'V1', 'C1'), trip(2, 'cancelled', 'V2', 'C2')],
        'HDR',
        'containerNo',
      ),
      'C1',
    );
    assert.equal(outboundTripFieldText([], 'HDR-PLAN', 'containerNo'), 'HDR-PLAN');
    assert.equal(outboundTripFieldText([], '', 'containerNo'), '—');
    assert.equal(
      outboundTripFieldText([trip(1, 'confirmed', 'V1', null), trip(2, 'confirmed', 'V2', null)], 'PLAN', 'containerNo'),
      '第1趟 —；第2趟 —',
    );
    // listCellText 使用同一 helper（行字段为表头计划值；无 trips 的旧行回退表头）。
    const containerField = listFields.outbound.find((field) => field.key === 'containerNo')!;
    const vehicleField = listFields.outbound.find((field) => field.key === 'vehicleNo')!;
    assert.equal(
      listCellText('outbound', containerField, {
        containerNo: 'PLAN',
        vehicleNo: 'VHDR',
        trips: tripsAB,
      }),
      '第1趟 C1；第2趟 —',
    );
    assert.equal(
      listCellText('outbound', containerField, { containerNo: 'PLAN', trips: [] }),
      'PLAN',
    );
    assert.equal(listCellText('outbound', containerField, { containerNo: null, trips: [] }), '—');
    assert.equal(
      listCellText('outbound', vehicleField, { vehicleNo: 'VHDR', trips: tripsAB }),
      '第1趟 V1；第2趟 V2',
    );
    assert.equal(listCellText('outbound', vehicleField, { vehicleNo: '', trips: [] }), '—');

    // tripSaveInputSchema：仅 containerNo 合法；全缺/status-only/空 lines 拒绝。
    const base = { revision: 0, digest: 'a'.repeat(64) };
    assert.equal(tripSaveInputSchema.safeParse({ ...base, containerNo: 'C' }).success, true);
    assert.equal(tripSaveInputSchema.safeParse({ ...base, containerNo: null }).success, true);
    assert.equal(tripSaveInputSchema.safeParse(base).success, false);
    assert.equal(tripSaveInputSchema.safeParse({ ...base, status: 'loading' }).success, false);
    assert.equal(tripSaveInputSchema.safeParse({ ...base, lines: [] }).success, false);
    assert.equal(tripSaveInputSchema.safeParse({ ...base, containerNo: 'C', bogus: 1 }).success, false);
    // 审计注册表字段（不新增动作；展示计划/趟次/确认字段）。
    for (const action of [
      'outbound.plan.create',
      'outbound.plan.update',
      'outbound.trip.open',
      'outbound.trip.draft',
      'outbound.trip.vehicle-change',
    ] as const) {
      assert.ok(auditActions[action]!.fields.includes('containerNo'), action);
    }
    assert.ok(auditActions['outbound.trip.vehicle-change']!.fields.includes('oldContainerNo'));
    assert.ok(auditActions['outbound.confirm']!.fields.includes('tripContainerNo'));
    console.log('P21_ListContract inbound_search=ok listFields=vehicle+containerNo report_label=车号 helper=ok tripSaveSchema=ok audit_registry=ok');
  } finally {
    await c.dispose();
  }
});
