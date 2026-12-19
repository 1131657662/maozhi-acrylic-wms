import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import {
  correctionSummarySchema,
  detailSchema,
  miniappCatalogLookupSchema,
  miniappCatalogOwnersSchema,
  miniappStockSchema,
  shipmentListSchema,
  stockBucketListSchema,
  workListSchema,
  workListWriteResultSchema,
  type Detail,
} from '@wms/contracts';
import { actor, fixture } from './fixture.ts';
import { createInbound } from '../src/features/inbound/create.ts';
import { confirmInbound } from '../src/features/inbound/confirm.ts';
import { createBatch } from '../src/features/batches/service.ts';
import { insertStockCell } from '../../../scripts/stock-fixture.ts';
import type { Database } from '../src/db/mysql.ts';

const origin = 'http://127.0.0.1:5173';

async function tokens(c: Awaited<ReturnType<typeof fixture>>) {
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

async function webAgent(c: Awaited<ReturnType<typeof fixture>>) {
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

type Web = Awaited<ReturnType<typeof webAgent>>;

async function webSend(web: Web, method: 'post' | 'patch', path: string, body: unknown, key = randomUUID()) {
  return web[method](`/api/v1${path}`).set('Origin', origin).set('Idempotency-Key', key).send(body as object);
}

/** 合成入库（包/吨聚合层）以保证出库有可发库存。 */
async function seedAggregateInbound(db: Database, packages = 100, weightGrams = 30_000_000) {
  const receipt = await createInbound(
    db,
    {
      receiptNo: `R3-IN-${randomUUID().slice(0, 8)}`,
      supplierCode: 'DEMO-SUPPLIER',
      warehouseCode: 'DEMO-WH',
      lines: [{ productCode: 'ACR-032', packages, weightGrams }],
    },
    randomUUID(),
    actor,
  );
  await confirmInbound(db, receipt.id, randomUUID(), actor);
}

async function createOrder(web: Web, vehicleNo: string, plannedPackages = 20, plannedWeightGrams = 6_000_000) {
  const res = await webSend(web, 'post', '/outbound', {
    customerCode: 'DEMO-CUST-1',
    ownerCode: 'DEMO-SUPPLIER',
    warehouseCode: 'DEMO-WH',
    vehicleNo,
    lines: [{ productCode: 'ACR-032', plannedPackages, plannedWeightGrams }],
  });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  return detailSchema.parse(res.body.data);
}

async function detailOf(web: Web, orderId: string): Promise<Detail> {
  return detailSchema.parse((await web.get(`/api/v1/outbound/${orderId}`).expect(200)).body.data);
}

async function workListOf(c: Awaited<ReturnType<typeof fixture>>, token: string, orderId: string, sessionId?: string) {
  const res = await bearer(
    c.api.get(`/api/v1/outbound/${orderId}/work-list`).query(sessionId ? { sessionId } : {}),
    token,
  ).expect(200);
  return workListSchema.parse(res.body.data);
}

async function confirmTripViaApi(
  web: Web,
  orderId: string,
  tripId: string,
  lineId: string,
  actualPackages: number,
  actualWeightGrams: number,
) {
  const current = await detailOf(web, orderId);
  const res = await webSend(web, 'post', `/outbound/${orderId}/confirm`, {
    revision: current.revision,
    digest: current.digest,
    tripId,
    lines: [{ lineId, actualPackages, actualWeightGrams }],
  });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  return detailSchema.parse(res.body.data);
}

async function shipmentsOf(web: Web, orderId: string) {
  return shipmentListSchema.parse((await web.get(`/api/v1/outbound/${orderId}/shipments`).expect(200)).body.data);
}

async function rawActual(db: Database, lineId: string) {
  // 原始 actual 投影 = 原始确认发货行合计（outbound_shipment_lines 原值，不含更正；项目无 outbound_lines.actual_* 列）。
  const row = (await db.get(
    `SELECT COALESCE(SUM(sl.packages),0) AS packages,COALESCE(SUM(sl.weight_grams),0) AS weightGrams
     FROM outbound_shipment_lines sl JOIN outbound_shipments sh ON sh.id=sl.shipment_id
     WHERE sl.order_line_id=?`,
    [lineId],
  ))!;
  return { packages: Number(row.packages), weightGrams: Number(row.weightGrams) };
}

// ---------------------------------------------------------------------------
// A. 数量同范围：confirmed 只取同趟同原行唯一作业版本的有效更正实发
// ---------------------------------------------------------------------------
test('R3-A work-list confirmed 同趟同原行：原始 actual≠effective、跨趟不冲减、offset 回退、short_closed、不可对应为 null', async () => {
  const c = await fixture();
  try {
    const { miniapp } = await tokens(c);
    const web = await webAgent(c);
    await seedAggregateInbound(c.db);
    const order = await createOrder(web, '苏F-R3A');
    const lineId = order.lines[0]!.id;

    // 无会话：confirmed 不可匹配，数量 null（不是 0），lines 按原行列齐。
    const empty = await workListOf(c, miniapp, order.id);
    assert.equal(empty.session, null);
    assert.equal(empty.confirmed.matched, false);
    assert.equal(empty.confirmed.packages, null);
    assert.equal(empty.confirmed.weightGrams, null);
    assert.deepEqual(empty.confirmed.lines, [{ lineId, packages: null, weightGrams: null }]);
    assert.deepEqual(empty.context, { activeTrip: null, latestSession: null });
    assert.ok(empty.order.warehouseName.length > 0 && empty.order.warehouseName !== undefined);
    assert.equal(empty.order.vehicleNo, '苏F-R3A');

    // 首趟作业次：未确认前 matched=false，全部 null。
    const s1Res = await bearer(
      c.api.post(`/api/v1/outbound/${order.id}/work-sessions`).set('Idempotency-Key', randomUUID()).send({}),
      miniapp,
    ).expect(200);
    const s1List = workListSchema.parse(s1Res.body.data.list);
    const session1 = s1List.session!;
    assert.equal(session1.tripNo, 1);
    assert.equal(session1.tripVehicleNo, '苏F-R3A');
    assert.equal(session1.tripStatus, 'loading');
    assert.equal(session1.tripId != null, true);
    const trip1 = session1.tripId!;
    assert.equal(s1List.confirmed.matched, false);
    assert.equal(s1List.confirmed.packages, null);
    assert.equal(s1List.context.activeTrip?.id, trip1);
    assert.equal(s1List.context.activeTrip?.vehicleNo, '苏F-R3A');
    assert.equal(s1List.context.latestSession?.id, session1.id);
    const loadingList = await workListOf(c, miniapp, order.id);
    assert.equal(loadingList.confirmed.matched, false, '作业中（未确认）不得显示已确认实发');
    assert.equal(loadingList.confirmed.packages, null);

    // 第一趟确认实发 10 包 / 3 吨（原始实际）。
    const afterTrip1 = await confirmTripViaApi(web, order.id, trip1, lineId, 10, 3_000_000);
    assert.equal(afterTrip1.status, 'partially_shipped');
    assert.deepEqual(await rawActual(c.db, lineId), { packages: 10, weightGrams: 3_000_000 });
    const confirmed1 = await workListOf(c, miniapp, order.id, session1.id);
    assert.equal(confirmed1.session?.status, 'closed');
    assert.equal(confirmed1.session?.tripStatus, 'confirmed');
    assert.equal(confirmed1.session?.tripVehicleNo, '苏F-R3A');
    assert.deepEqual(confirmed1.confirmed, {
      matched: true,
      packages: 10,
      weightGrams: 3_000_000,
      lines: [{ lineId, packages: 10, weightGrams: 3_000_000 }],
    });
    assert.equal(confirmed1.context.activeTrip, null);
    assert.equal(confirmed1.context.latestSession?.id, session1.id);
    assert.equal(confirmed1.context.latestSession?.status, 'closed');

    // 实发更正 10 → 8：confirmed 取有效更正后的 8，不是原始 actual 10，也不是整单其它值。
    const shipments1 = await shipmentsOf(web, order.id);
    const shipmentLine1 = shipments1.items[0]!.lines[0]!;
    assert.equal(shipmentLine1.packages, 10);
    const correction = await webSend(web, 'post', `/outbound/${order.id}/corrections`, {
      expectedCorrectionRevision: 0,
      previousCorrectionId: null,
      reason: 'R3-A 第一趟实发更正 10→8',
      lines: [{ originalLineId: lineId, shipmentLineId: shipmentLine1.shipmentLineId, packages: 8, weightGrams: 2_400_000 }],
    });
    assert.equal(correction.status, 200, JSON.stringify(correction.body));
    assert.deepEqual(await rawActual(c.db, lineId), { packages: 10, weightGrams: 3_000_000 }, '原始 actual 历史语义不变');
    const correctedDetail = await detailOf(web, order.id);
    assert.equal(correctedDetail.lines[0]!.actualPackages, 10, 'detail 原始 actual 仍为 10');
    assert.equal(correctedDetail.corrections!.effective.packages, 8, '有效更正后为 8');
    assert.notEqual(correctedDetail.lines[0]!.actualPackages, correctedDetail.corrections!.effective.packages);
    const confirmedAfterCorrection = await workListOf(c, miniapp, order.id, session1.id);
    assert.deepEqual(confirmedAfterCorrection.confirmed, {
      matched: true,
      packages: 8,
      weightGrams: 2_400_000,
      lines: [{ lineId, packages: 8, weightGrams: 2_400_000 }],
    });
    // 按会话读取的端点同样返回该块。
    const bySession = workListSchema.parse(
      (await bearer(c.api.get(`/api/v1/outbound/${order.id}/work-sessions/${session1.id}`), miniapp).expect(200)).body.data,
    );
    assert.deepEqual(bySession.confirmed, confirmedAfterCorrection.confirmed);

    // 第二趟：新作业次 → 新趟；登记 2 包后未确认 → null；确认后只算第二趟的 2，不冲减成 8-2 或整单 10。
    const s2Res = await bearer(
      c.api.post(`/api/v1/outbound/${order.id}/work-sessions`).set('Idempotency-Key', randomUUID()).send({}),
      miniapp,
    ).expect(200);
    const s2List = workListSchema.parse(s2Res.body.data.list);
    const session2 = s2List.session!;
    const trip2 = session2.tripId!;
    assert.notEqual(trip2, trip1);
    assert.equal(session2.tripNo, 2);
    assert.equal(session2.tripVehicleNo, '苏F-R3A');
    assert.equal(session2.tripStatus, 'loading');
    assert.equal(s2List.confirmed.matched, false);
    assert.equal(s2List.confirmed.packages, null, '第二趟未确认不得拿整单累计或第一趟实发');
    assert.equal(s2List.context.activeTrip?.id, trip2);
    await bearer(
      c.api
        .post(`/api/v1/outbound/${order.id}/work-sessions/${session2.id}/items`)
        .set('Idempotency-Key', randomUUID())
        .send({ lineId, barcode: null, unitWeightGrams: 300_000, pieceCount: 2, entryMethod: 'manual', scanFactId: null, clientKey: randomUUID() }),
      miniapp,
    ).expect(200);
    const pendingTrip2 = await workListOf(c, miniapp, order.id);
    assert.equal(pendingTrip2.confirmed.matched, false);
    assert.equal(pendingTrip2.confirmed.packages, null);
    assert.equal(pendingTrip2.summary.packages, 2, '已登记作业量只取当前有效 work-list summary');

    await confirmTripViaApi(web, order.id, trip2, lineId, 2, 600_000);
    assert.deepEqual(await rawActual(c.db, lineId), { packages: 12, weightGrams: 3_600_000 });
    const confirmed2 = await workListOf(c, miniapp, order.id, session2.id);
    assert.deepEqual(confirmed2.confirmed, {
      matched: true,
      packages: 2,
      weightGrams: 600_000,
      lines: [{ lineId, packages: 2, weightGrams: 600_000 }],
    });
    const wholeEffective = await detailOf(web, order.id);
    assert.equal(wholeEffective.corrections!.effective.packages, 10, '整单有效实发 = 8 + 2');
    assert.notEqual(confirmed2.confirmed.packages, wholeEffective.corrections!.effective.packages, '第二趟不取整单累计');
    // 回头看第一趟仍是 8（不被第二趟冲减/累加）。
    assert.equal((await workListOf(c, miniapp, order.id, session1.id)).confirmed.packages, 8);

    // offset/撤销：整单撤销登记 offset 更正 → 有效更正值回退到原发货（第一趟 10、第二趟 2），仍按趟分开。
    const preview = (await web.get(`/api/v1/outbound/${order.id}/lifecycle`).expect(200)).body.data;
    assert.equal(preview.allowed, true, '整单撤销应可用');
    const reverse = await webSend(web, 'post', `/outbound/${order.id}/reverse`, {
      reason: 'R3-A 整单撤销 offset',
      expectedToken: preview.token,
    });
    assert.equal(reverse.status, 200, JSON.stringify(reverse.body));
    const offsetDetail = await detailOf(web, order.id);
    assert.equal(offsetDetail.corrections!.offset, true);
    assert.equal(offsetDetail.corrections!.effective.packages, 12, 'offset 后整单有效值回退到原始 12');
    const offsetTrip1 = await workListOf(c, miniapp, order.id, session1.id);
    const offsetTrip2 = await workListOf(c, miniapp, order.id, session2.id);
    assert.equal(offsetTrip1.confirmed.matched, true);
    assert.equal(offsetTrip1.confirmed.packages, 10, 'offset 后第一趟回到原发货 10，不是 8，也不是整单 12');
    assert.equal(offsetTrip2.confirmed.packages, 2, 'offset 后第二趟保持 2');
    assert.equal(offsetTrip1.confirmed.packages! + offsetTrip2.confirmed.packages!, 12);

    // 整单短关：已有确认仍按有效值；未确认余量（8 包）不能当已确认。
    const shortOrder = await createOrder(web, '苏F-R3S', 20, 6_000_000);
    const shortLine = shortOrder.lines[0]!.id;
    const shortSessionRes = await bearer(
      c.api.post(`/api/v1/outbound/${shortOrder.id}/work-sessions`).set('Idempotency-Key', randomUUID()).send({}),
      miniapp,
    ).expect(200);
    const shortSession = workListSchema.parse(shortSessionRes.body.data.list).session!;
    await confirmTripViaApi(web, shortOrder.id, shortSession.tripId!, shortLine, 12, 3_600_000);
    const shortCurrent = await detailOf(web, shortOrder.id);
    const shortClose = await webSend(web, 'post', `/outbound/${shortOrder.id}/short-close`, {
      revision: shortCurrent.revision,
      digest: shortCurrent.digest,
      reason: 'R3-A 余量不再发货',
    });
    assert.equal(shortClose.status, 200, JSON.stringify(shortClose.body));
    assert.equal((await detailOf(web, shortOrder.id)).status, 'short_closed');
    const shortList = await workListOf(c, miniapp, shortOrder.id, shortSession.id);
    assert.equal(shortList.order.status, 'short_closed');
    assert.equal(shortList.confirmed.matched, true);
    assert.equal(shortList.confirmed.packages, 12, 'short_closed 后已有确认按有效值 12，未确认余量 8 不当已确认');
    assert.notEqual(shortList.confirmed.packages, shortOrder.lines[0]!.plannedPackages);
  } finally {
    await c.dispose();
  }
});

test('R3-A 不可可靠对应：多作业版本/旧无 trip 数据一律 confirmed.matched=false 且数量 null', async () => {
  const c = await fixture();
  try {
    const { miniapp } = await tokens(c);
    const web = await webAgent(c);
    await seedAggregateInbound(c.db);
    const order = await createOrder(web, '苏F-R3M');
    const lineId = order.lines[0]!.id;

    // 同一趟开两个作业次（多作业版本）：trip 下有两个工作会话，无法唯一归因。
    const firstRes = await bearer(
      c.api.post(`/api/v1/outbound/${order.id}/work-sessions`).set('Idempotency-Key', randomUUID()).send({}),
      miniapp,
    ).expect(200);
    const first = workListSchema.parse(firstRes.body.data.list).session!;
    const secondRes = await bearer(
      c.api
        .post(`/api/v1/outbound/${order.id}/work-sessions`)
        .set('Idempotency-Key', randomUUID())
        .send({ newAttempt: true }),
      miniapp,
    ).expect(200);
    const second = workListSchema.parse(secondRes.body.data.list).session!;
    assert.equal(second.tripId, first.tripId, '同一趟开第二作业次');
    assert.notEqual(second.id, first.id);
    await confirmTripViaApi(web, order.id, first.tripId!, lineId, 4, 1_200_000);
    const multiVersion = await workListOf(c, miniapp, order.id, second.id);
    assert.equal(multiVersion.session?.tripStatus, 'confirmed');
    assert.equal(multiVersion.session?.status, 'closed');
    assert.equal(multiVersion.confirmed.matched, false, '多作业版本不得归因');
    assert.equal(multiVersion.confirmed.packages, null);
    assert.equal(multiVersion.confirmed.weightGrams, null);
    assert.deepEqual(multiVersion.confirmed.lines, [{ lineId, packages: null, weightGrams: null }]);
    assert.deepEqual((await rawActual(c.db, lineId)).packages, 4);

    // 旧无 trip 数据：历史会话 trip_id 为空（未确认）→ matched=false，且 trip 辨识字段为 null。
    const legacySessionId = randomUUID();
    await c.db.run(
      `INSERT INTO outbound_work_sessions(id,order_id,trip_id,attempt_no,version,status,created_by,created_at,updated_at)
       VALUES(?,?,NULL,99,0,'closed','owner',UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`,
      [legacySessionId, order.id],
    );
    const legacy = await workListOf(c, miniapp, order.id, legacySessionId);
    assert.equal(legacy.session?.tripId, null);
    assert.equal(legacy.session?.tripVehicleNo, null);
    assert.equal(legacy.session?.tripStatus, null);
    assert.equal(legacy.confirmed.matched, false);
    assert.equal(legacy.confirmed.packages, null);
    assert.deepEqual(legacy.confirmed.lines, [{ lineId, packages: null, weightGrams: null }]);
    // 会话上下文仍能读到服务端当前状态（活动趟/最新作业次按 attempt_no 最大）。
    assert.equal(legacy.context.latestSession?.id, legacySessionId);
    assert.equal(legacy.context.activeTrip, null);
  } finally {
    await c.dispose();
  }
});

// ---------------------------------------------------------------------------
// C. 原趟 guard：换车/换趟/确认后 409 WORK_TRIP_CHANGED，不写作业项；旧调用不带 guard 兼容
// ---------------------------------------------------------------------------
test('R3-C 原趟 guard：匹配放行、换车/换趟/确认后 409 且零写入、只带一项 422、旧调用不带 guard 兼容', async () => {
  const c = await fixture();
  try {
    const { miniapp } = await tokens(c);
    const web = await webAgent(c);
    await seedAggregateInbound(c.db);
    const order = await createOrder(web, '苏F-原车');
    const lineId = order.lines[0]!.id;
    const listPath = `/api/v1/outbound/${order.id}/work-list`;
    const list = async (sessionId?: string) =>
      workListSchema.parse(
        (await bearer(c.api.get(listPath).query(sessionId ? { sessionId } : {}), miniapp).expect(200)).body.data,
      );

    // 入页取得并冻结 sessionId + tripId + 该趟车号。
    const s1Res = await bearer(
      c.api.post(`/api/v1/outbound/${order.id}/work-sessions`).set('Idempotency-Key', randomUUID()).send({}),
      miniapp,
    ).expect(200);
    const s1 = workListWriteResultSchema.parse(s1Res.body.data).list;
    const session1 = s1.session!;
    const trip1 = session1.tripId!;
    assert.equal(session1.tripVehicleNo, '苏F-原车');
    const guard1 = { expectedTripId: trip1, expectedTripVehicleNo: '苏F-原车' };
    const itemBody = (clientKey = randomUUID()) => ({
      lineId,
      barcode: null,
      unitWeightGrams: 300_000,
      pieceCount: 1,
      entryMethod: 'manual',
      scanFactId: null,
      clientKey,
    });
    const add = (body: object, key = randomUUID()) =>
      bearer(c.api.post(`/api/v1/outbound/${order.id}/work-sessions/${session1.id}/items`).set('Idempotency-Key', key).send(body), miniapp);
    const activeItemCount = async () =>
      Number(
        (await c.db.get(
          `SELECT COUNT(*) AS n FROM outbound_work_items WHERE order_id=? AND status='active'`,
          [order.id],
        ))?.n ?? 0,
      );
    const sessionCount = async () =>
      Number((await c.db.get('SELECT COUNT(*) AS n FROM outbound_work_sessions WHERE order_id=?', [order.id]))?.n ?? 0);
    const tripCount = async () =>
      Number((await c.db.get('SELECT COUNT(*) AS n FROM outbound_trips WHERE order_id=?', [order.id]))?.n ?? 0);

    // 旧调用不带 guard：保持兼容（不校验，正常写入）。
    const legacyKey = randomUUID();
    const legacyAdd = await add(itemBody(legacyKey));
    assert.equal(legacyAdd.status, 200, JSON.stringify(legacyAdd.body));
    const legacyItem = workListSchema.parse(legacyAdd.body.data.list).items.find((item) => item.clientKey === legacyKey)!;
    const legacyRemove = await bearer(
      c.api
        .delete(`/api/v1/outbound/${order.id}/work-sessions/${session1.id}/items/${legacyItem.id}`)
        .set('Idempotency-Key', randomUUID()),
      miniapp,
    ).expect(200);
    assert.equal(legacyRemove.body.data.outcome, 'applied');
    assert.equal(await activeItemCount(), 0);

    // 带匹配 guard：POST sessions（复用当前会话）与 POST items 均放行。
    const sameSession = await bearer(
      c.api.post(`/api/v1/outbound/${order.id}/work-sessions`).set('Idempotency-Key', randomUUID()).send(guard1),
      miniapp,
    ).expect(200);
    assert.equal(sameSession.body.data.list.session.id, session1.id);
    // 只带其中一个 guard 字段 → 422，不落作业项。
    const halfGuardAdd = await add({ ...itemBody(), expectedTripId: trip1 });
    assert.equal(halfGuardAdd.status, 422, JSON.stringify(halfGuardAdd.body));
    assert.equal(await activeItemCount(), 0);
    const halfGuardSession = await bearer(
      c.api.post(`/api/v1/outbound/${order.id}/work-sessions`).set('Idempotency-Key', randomUUID()).send({ expectedTripVehicleNo: '苏F-原车' }),
      miniapp,
    );
    assert.equal(halfGuardSession.status, 422);

    // Web 换车 → 原趟取消、新趟 T2（新车号）。原 guard 已失效。
    const beforeVehicle = await detailOf(web, order.id);
    const vehicleChange = await webSend(web, 'post', `/outbound/${order.id}/trips/${trip1}/vehicle`, {
      revision: beforeVehicle.revision,
      digest: beforeVehicle.digest,
      vehicleNo: '苏F-新车',
      reason: 'R3-C 换车',
    });
    assert.equal(vehicleChange.status, 200, JSON.stringify(vehicleChange.body));
    const tripsAfterChange = await c.db.all('SELECT id,trip_no AS tripNo,status FROM outbound_trips WHERE order_id=? ORDER BY trip_no', [order.id]);
    assert.equal(tripsAfterChange.length, 2);
    assert.equal(tripsAfterChange[0]!.status, 'cancelled');
    const trip2 = String(tripsAfterChange.find((trip) => Number(trip.tripNo) === 2)!.id);
    assert.notEqual(trip2, trip1);
    const ctxAfterVehicle = await list(session1.id);
    assert.equal(ctxAfterVehicle.context.activeTrip?.id, trip2);
    assert.equal(ctxAfterVehicle.context.activeTrip?.vehicleNo, '苏F-新车');
    assert.equal(ctxAfterVehicle.session?.tripId, trip1);
    assert.equal(ctxAfterVehicle.session?.tripStatus, 'cancelled');
    assert.equal(ctxAfterVehicle.confirmed.matched, false);

    // 旧 guard 写 items：409 WORK_TRIP_CHANGED，带当前活动/归属上下文；不创建/不修改作业项。
    const staleAdd = await add({ ...itemBody(), ...guard1 });
    assert.equal(staleAdd.status, 409, JSON.stringify(staleAdd.body));
    assert.equal(staleAdd.body.code, 'WORK_TRIP_CHANGED');
    assert.ok(String(staleAdd.body.message).includes('原作业趟次已变化'));
    assert.equal(staleAdd.body.data.expectedTripId, trip1);
    assert.equal(staleAdd.body.data.activeTrip.id, trip2);
    assert.equal(staleAdd.body.data.activeTrip.vehicleNo, '苏F-新车');
    assert.equal(staleAdd.body.data.sessionId, session1.id);
    assert.equal(staleAdd.body.data.latestSession.id, session1.id);
    assert.equal(await activeItemCount(), 0);
    const staleSession = await bearer(
      c.api
        .post(`/api/v1/outbound/${order.id}/work-sessions`)
        .set('Idempotency-Key', randomUUID())
        .send({ newAttempt: true, ...guard1 }),
      miniapp,
    );
    assert.equal(staleSession.status, 409);
    assert.equal(staleSession.body.code, 'WORK_TRIP_CHANGED');
    assert.equal(staleSession.body.data.sessionId, null);
    assert.ok(await sessionCount() >= 1);
    const s1ClosedCount = Number((await c.db.get('SELECT COUNT(*) AS n FROM outbound_work_sessions WHERE id=?', [session1.id]))?.n);
    assert.equal(s1ClosedCount, 1);

    // 刷新上下文后用新 guard（T2 + 苏F-新车）登记 → 新会话，正常写入。
    const guard2 = { expectedTripId: trip2, expectedTripVehicleNo: '苏F-新车' };
    const s2Res = await bearer(
      c.api.post(`/api/v1/outbound/${order.id}/work-sessions`).set('Idempotency-Key', randomUUID()).send(guard2),
      miniapp,
    ).expect(200);
    const session2 = workListSchema.parse(s2Res.body.data.list).session!;
    assert.equal(session2.tripId, trip2);
    assert.equal(session2.tripVehicleNo, '苏F-新车');
    assert.equal(session2.tripStatus, 'loading');
    const keyOk = randomUUID();
    const idemOk = randomUUID();
    const freshItemRes = await bearer(
      c.api
        .post(`/api/v1/outbound/${order.id}/work-sessions/${session2.id}/items`)
        .set('Idempotency-Key', idemOk)
        .send({ ...itemBody(keyOk), ...guard2 }),
      miniapp,
    ).expect(200);
    assert.equal(freshItemRes.body.data.outcome, 'applied');
    const freshItemData = freshItemRes.body.data;
    const freshItem = workListSchema.parse(freshItemRes.body.data.list).items.find((item) => item.clientKey === keyOk)!;
    assert.equal(await activeItemCount(), 1);

    // 同一 Idempotency-Key/正文重放（上下文未变）→ 原结果，不重复写入。
    const replaySame = await bearer(
      c.api
        .post(`/api/v1/outbound/${order.id}/work-sessions/${session2.id}/items`)
        .set('Idempotency-Key', idemOk)
        .send({ ...itemBody(keyOk), ...guard2 }),
      miniapp,
    ).expect(200);
    assert.equal(replaySame.body.data.outcome, 'applied');
    assert.equal(await activeItemCount(), 1);

    // 仅车号变化（趟 id 不变）也必须拒绝：数据库模拟在途车号被改。
    await c.db.run("UPDATE outbound_trips SET vehicle_no='苏F-改车' WHERE id=?", [trip2]);
    const vehicleOnlyDrift = await bearer(
      c.api
        .post(`/api/v1/outbound/${order.id}/work-sessions/${session2.id}/items`)
        .set('Idempotency-Key', randomUUID())
        .send({ ...itemBody(), ...guard2 }),
      miniapp,
    );
    assert.equal(vehicleOnlyDrift.status, 409);
    assert.equal(vehicleOnlyDrift.body.code, 'WORK_TRIP_CHANGED');
    assert.equal(vehicleOnlyDrift.body.data.activeTrip.id, trip2);
    assert.equal(vehicleOnlyDrift.body.data.activeTrip.vehicleNo, '苏F-改车');
    assert.equal(await activeItemCount(), 1);
    const guard3 = { expectedTripId: trip2, expectedTripVehicleNo: '苏F-改车' };

    // 只带一个 guard 的 delete/replace/save 也都 422。
    const removePath = `/api/v1/outbound/${order.id}/work-sessions/${session2.id}/items/${freshItem.id}`;
    assert.equal(
      (await bearer(c.api.delete(removePath).query({ reason: 'x', expectedTripId: trip2 }).set('Idempotency-Key', randomUUID()), miniapp)).status,
      422,
    );
    assert.equal(
      (
        await bearer(
          c.api
            .post(`${removePath}/replace`)
            .set('Idempotency-Key', randomUUID())
            .send({ reason: '换包', item: itemBody(), expectedTripVehicleNo: '苏F-改车' }),
          miniapp,
        )
      ).status,
      422,
    );
    const versionNow = (await list(session2.id)).session!.version;
    assert.equal(
      (
        await bearer(
          c.api
            .post(`/api/v1/outbound/${order.id}/work-sessions/${session2.id}/save`)
            .set('Idempotency-Key', randomUUID())
            .send({
              version: versionNow,
              operations: [{ type: 'remove', itemId: freshItem.id, reason: 'x' }],
              expectedTripId: trip2,
            }),
          miniapp,
        )
      ).status,
      422,
    );

    // 带匹配 guard 的 replace / save / delete 放行（完整桶路径语义不变）。
    const keyReplace = randomUUID();
    const replaceOk = await bearer(
      c.api
        .post(`${removePath}/replace`)
        .set('Idempotency-Key', randomUUID())
        .send({ reason: 'R3-C 换包', item: { ...itemBody(keyReplace), unitWeightGrams: 310_000 }, ...guard3 }),
      miniapp,
    ).expect(200);
    const replacedList = workListSchema.parse(replaceOk.body.data.list);
    const newItem = replacedList.items.find((item) => item.clientKey === keyReplace)!;
    assert.equal(replacedList.items.find((item) => item.id === freshItem.id)!.status, 'replaced');
    const beforeSaveList = await list(session2.id);
    const keySave = randomUUID();
    const saveOk = await bearer(
      c.api
        .post(`/api/v1/outbound/${order.id}/work-sessions/${session2.id}/save`)
        .set('Idempotency-Key', randomUUID())
        .send({
          version: beforeSaveList.session!.version,
          operations: [{ type: 'add', item: { ...itemBody(keySave), pieceCount: 2 } }],
          ...guard3,
        }),
      miniapp,
    ).expect(200);
    const savedList = workListSchema.parse(saveOk.body.data.list);
    assert.equal(savedList.items.filter((item) => item.status === 'active').length, 2);
    const deleteOk = await bearer(
      c.api.delete(removePath).query({ reason: 'R3-C 撤回', ...guard3 }).set('Idempotency-Key', randomUUID()),
      miniapp,
    );
    // freshItem 已被替换 → 撤回按既有语义 409 ITEM_NOT_ACTIVE（guard 已通过，未改任何项）。
    assert.equal(deleteOk.status, 409);
    assert.equal(deleteOk.body.code, 'ITEM_NOT_ACTIVE');
    const deleteOk2 = await bearer(
      c.api
        .delete(`/api/v1/outbound/${order.id}/work-sessions/${session2.id}/items/${newItem.id}`)
        .query({ reason: 'R3-C 撤回', ...guard3 })
        .set('Idempotency-Key', randomUUID()),
      miniapp,
    ).expect(200);
    assert.equal(deleteOk2.body.data.outcome, 'applied');
    assert.equal(await activeItemCount(), 1, '仅剩 save 新增的 1 项有效');

    // Web 确认当前趟 → 活动趟为空；旧 guard 的 POST items/DELETE/save/replace/POST sessions 全部 409 WORK_TRIP_CHANGED 且零写入。
    await confirmTripViaApi(web, order.id, trip2, lineId, 3, 900_000);
    const afterConfirm = await list(session2.id);
    assert.equal(afterConfirm.context.activeTrip, null);
    assert.equal(afterConfirm.session?.status, 'closed');
    assert.equal(await activeItemCount(), 1);
    const activeKey = keySave;
    const activeItem = afterConfirm.items.find((item) => item.clientKey === activeKey)!;
    const activePath = `/api/v1/outbound/${order.id}/work-sessions/${session2.id}/items/${activeItem.id}`;
    const countBefore = await activeItemCount();
    const versionBefore = afterConfirm.session!.version;
    const sessionsBefore = await sessionCount();
    const tripsBefore = await tripCount();
    const staleAfterConfirm = await bearer(
      c.api
        .post(`/api/v1/outbound/${order.id}/work-sessions/${session2.id}/items`)
        .set('Idempotency-Key', randomUUID())
        .send({ ...itemBody(), ...guard3 }),
      miniapp,
    );
    assert.equal(staleAfterConfirm.status, 409);
    assert.equal(staleAfterConfirm.body.code, 'WORK_TRIP_CHANGED');
    assert.equal(staleAfterConfirm.body.data.activeTrip, null);
    assert.equal(staleAfterConfirm.body.data.latestSession.id, session2.id);
    const staleDelete = await bearer(
      c.api.delete(activePath).query({ reason: 'x', ...guard3 }).set('Idempotency-Key', randomUUID()),
      miniapp,
    );
    assert.equal(staleDelete.status, 409);
    assert.equal(staleDelete.body.code, 'WORK_TRIP_CHANGED');
    const staleReplace = await bearer(
      c.api
        .post(`${activePath}/replace`)
        .set('Idempotency-Key', randomUUID())
        .send({ reason: 'x', item: itemBody(), ...guard3 }),
      miniapp,
    );
    assert.equal(staleReplace.status, 409);
    assert.equal(staleReplace.body.code, 'WORK_TRIP_CHANGED');
    const staleSave = await bearer(
      c.api
        .post(`/api/v1/outbound/${order.id}/work-sessions/${session2.id}/save`)
        .set('Idempotency-Key', randomUUID())
        .send({ version: versionBefore, operations: [{ type: 'remove', itemId: activeItem.id, reason: 'x' }], ...guard3 }),
      miniapp,
    );
    assert.equal(staleSave.status, 409);
    assert.equal(staleSave.body.code, 'WORK_TRIP_CHANGED');
    const staleNewSession = await bearer(
      c.api
        .post(`/api/v1/outbound/${order.id}/work-sessions`)
        .set('Idempotency-Key', randomUUID())
        .send({ newAttempt: true, ...guard3 }),
      miniapp,
    );
    assert.equal(staleNewSession.status, 409);
    assert.equal(staleNewSession.body.code, 'WORK_TRIP_CHANGED');
    assert.equal(await activeItemCount(), countBefore, '过期 guard 不创建/不修改任何作业项');
    assert.equal((await list(session2.id)).session!.version, versionBefore, '版本不变');
    assert.equal(await sessionCount(), sessionsBefore, '不创建作业会话');
    assert.equal(await tripCount(), tripsBefore, '不自动新开趟');
    // P13-WX R4（§10.1）：已成功请求的同 key+同正文重试先重放——上下文已变仍返回原结果，零写入。
    const retryBeforeCount = await activeItemCount();
    const retryBeforeVersion = (await list(session2.id)).session!.version;
    const staleRetry = await bearer(
      c.api
        .post(`/api/v1/outbound/${order.id}/work-sessions/${session2.id}/items`)
        .set('Idempotency-Key', idemOk)
        .send({ ...itemBody(keyOk), ...guard2 }),
      miniapp,
    );
    assert.equal(staleRetry.status, 200, JSON.stringify(staleRetry.body));
    assert.deepEqual(staleRetry.body.data, freshItemData);
    assert.equal(await activeItemCount(), retryBeforeCount, '重放不改任何作业项');
    assert.equal((await list(session2.id)).session!.version, retryBeforeVersion, '重放不改版本');
    assert.equal(staleAfterConfirm.body.data.idempotencyChecked, true, '未执行的过期 guard 带未执行证据');
    console.log('R3_C_GUARD stale=WORK_TRIP_CHANGED writes=0 legacy=ok');
  } finally {
    await c.dispose();
  }
});

// ---------------------------------------------------------------------------
// B. 双层库存：聚合层(按包/吨) + 件重实桶层(is_shadow=0 且 pieces>0，对齐 Web 库存列表) 分列、独立分页/汇总
// ---------------------------------------------------------------------------
test('R3-B miniapp 双层库存：仅包吨/仅件重/同商品并存、owner/warehouse/product/keyword 筛选、分页、影子桶/零库存排除、权限边界', async () => {
  const c = await fixture();
  try {
    const { miniapp, pda } = await tokens(c);
    const web = await webAgent(c);
    // 新增合成货主/商品（直接写主数据，仅测试造数）。
    await c.db.run(
      `INSERT INTO master_owners(code,name,active,created_at,updated_at,source_del_flag,is_default)
       VALUES('S9R3B','R3双层第二货主',1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),0,0)`,
    );
    for (const [code, name, owner] of [
      ['R3-BKT', 'R3件重货', 'DEMO-SUPPLIER'],
      ['R3-MIX', 'R3混合货', 'DEMO-SUPPLIER'],
      ['R3-OWN', 'R3他主聚合货', 'S9R3B'],
    ] as const) {
      await c.db.run(
        `INSERT INTO master_products(code,id,owner_code,name,active,created_at,updated_at,source_kind,source_del_flag,origin_kind,inventory_eligible)
         VALUES(?,UUID(),?,?,1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),'erp-product',0,'legacy',1)`,
        [code, owner, name],
      );
    }
    // 仅包吨（聚合层）：种子已有 ACR-032 6 包/1.8 吨；另加 R3-MIX 聚合 5 包/1.5 吨（同商品将另有件重桶）与 S9R3B 的 R3-OWN 3 包/0.9 吨。
    await insertStockCell(c.db, { warehouseCode: 'DEMO-WH', ownerCode: 'DEMO-SUPPLIER', productCode: 'R3-MIX', packages: 5, tonnes: '1.5000' });
    await insertStockCell(c.db, { warehouseCode: 'DEMO-WH', ownerCode: 'S9R3B', productCode: 'R3-OWN', packages: 3, tonnes: '0.9000' });
    // 件重实桶（无聚合层）：R3-BKT 优等品 305kg×2；R3-MIX 优等品 306kg×1（与自身聚合层并存）。
    const seedPiece = async (code: string, batchNo: string, grade: string, weights: number[]) => {
      const product = (await c.db.get('SELECT id,owner_code AS ownerCode FROM master_products WHERE code=?', [code]))!;
      const batch = await createBatch(
        c.db,
        { ownerCode: String(product.ownerCode), productId: String(product.id), batchNo },
        actor,
      );
      const receipt = await createInbound(
        c.db,
        {
          receiptNo: `R3-IN-${randomUUID().slice(0, 8)}`,
          supplierCode: 'DEMO-SUPPLIER',
          warehouseCode: 'DEMO-WH',
          lines: [
            {
              productCode: code,
              packages: weights.length,
              weightGrams: weights.reduce((sum, grams) => sum + grams, 0),
              measureMode: 'piece_weight',
              batchId: batch.id,
              grade,
              pieceWeightsGrams: weights,
            },
          ],
        },
        randomUUID(),
        actor,
      );
      await confirmInbound(c.db, receipt.id, randomUUID(), actor);
      return batch;
    };
    await seedPiece('R3-BKT', 'R3B-批', '优等品', [305_000, 305_000]);
    await seedPiece('R3-MIX', 'R3M-批', '优等品', [306_000]);

    const getStock = (query: Record<string, string | number> = {}, token = miniapp) =>
      bearer(c.api.get('/api/v1/miniapp/stock').query(query), token);
    const read = async (query: Record<string, string | number> = {}) => {
      const res = await getStock(query).expect(200);
      return miniappStockSchema.parse(res.body.data);
    };

    // 全量：两层分列，同商品 R3-MIX 在两层都出现；不混层相加、不重复计算。
    const all = await read();
    assert.equal(all.aggregate.total, 3);
    assert.deepEqual(
      all.aggregate.items.map((row) => `${row.productCode}|${row.packages}|${row.weightGrams}|${row.layer}`).sort(),
      [
        'ACR-032|6|1800000|aggregate',
        'R3-MIX|5|1500000|aggregate',
        'R3-OWN|3|900000|aggregate',
      ].sort(),
    );
    assert.deepEqual(all.aggregate.summary, { packages: 14, weightGrams: 4_200_000, productCount: 3 });
    assert.equal(all.buckets.total, 2);
    assert.deepEqual(
      all.buckets.items
        .map((row) => `${row.productCode}|${row.batchNo}|${row.grade}|${row.pieceWeightGrams}|${row.pieces}|${row.weightGrams}|${row.layer}`)
        .sort(),
      [
        'R3-BKT|R3B-批|优等品|305000|2|610000|bucket',
        'R3-MIX|R3M-批|优等品|306000|1|306000|bucket',
      ].sort(),
    );
    // 逐项确认键字段与数值类型。
    const bktRow = all.buckets.items.find((row) => row.productCode === 'R3-BKT')!;
    assert.deepEqual(
      [bktRow.layer, bktRow.batchNo, bktRow.grade, bktRow.pieceWeightGrams, bktRow.pieces, bktRow.weightGrams],
      ['bucket', 'R3B-批', '优等品', 305_000, 2, 610_000],
    );
    const mixRow = all.buckets.items.find((row) => row.productCode === 'R3-MIX')!;
    assert.deepEqual([mixRow.batchNo, mixRow.grade, mixRow.pieceWeightGrams, mixRow.pieces, mixRow.weightGrams], ['R3M-批', '优等品', 306_000, 1, 306_000]);
    assert.deepEqual(all.buckets.summary, { pieces: 3, weightGrams: 916_000, productCount: 2 });
    assert.notEqual(all.aggregate.items.find((row) => row.productCode === 'R3-MIX')!.weightGrams, mixRow.weightGrams);
    // 响应不含跨层相加的合计字段（不混层）。
    assert.equal('total' in all, false);
    assert.equal('summary' in all, false);
    // row key 稳定且不含 UUID。
    for (const row of [...all.aggregate.items, ...all.buckets.items]) {
      assert.ok(!/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i.test(row.key), 'key 不含 UUID');
    }
    assert.equal(new Set([...all.aggregate.items, ...all.buckets.items].map((row) => row.key)).size, 5);
    assert.ok(all.aggregate.items.every((row) => row.ownerName !== row.ownerCode && row.warehouseName !== row.warehouseCode));
    assert.equal(bktRow.ownerName, '合成货主');
    assert.equal('batchId' in bktRow, false, '不返回内部 batchId');

    // owner 筛选：总数与行数一致；无该货主时两层都是 0。
    const byOwner = await read({ owner: 'DEMO-SUPPLIER' });
    assert.equal(byOwner.aggregate.total, 2);
    assert.equal(byOwner.aggregate.items.length, 2);
    assert.deepEqual(byOwner.aggregate.summary, { packages: 11, weightGrams: 3_300_000, productCount: 2 });
    assert.equal(byOwner.buckets.total, 2);
    assert.equal(byOwner.buckets.items.length, 2);
    assert.deepEqual(byOwner.buckets.summary, { pieces: 3, weightGrams: 916_000, productCount: 2 });
    const bySecondOwner = await read({ owner: 'S9R3B' });
    assert.equal(bySecondOwner.aggregate.total, 1);
    assert.deepEqual(bySecondOwner.aggregate.items.map((row) => row.productCode), ['R3-OWN']);
    assert.equal(bySecondOwner.buckets.total, 0);
    assert.equal(bySecondOwner.buckets.items.length, 0);
    assert.deepEqual(bySecondOwner.buckets.summary, { pieces: 0, weightGrams: 0, productCount: 0 });
    const byNobody = await read({ owner: 'NO-SUCH-OWNER' });
    assert.equal(byNobody.aggregate.total, 0);
    assert.equal(byNobody.buckets.total, 0);

    // warehouse 筛选（编码或名称包含）：仅 DEMO-WH/合成仓库。
    const byWarehouseName = await read({ warehouse: '合成仓库' });
    assert.equal(byWarehouseName.aggregate.total, 3);
    assert.equal(byWarehouseName.buckets.total, 2);
    const byWarehouseCode = await read({ warehouse: 'DEMO-WH' });
    assert.equal(byWarehouseCode.aggregate.total, 3);
    assert.equal(byWarehouseCode.buckets.total, 2);
    const noWarehouse = await read({ warehouse: '不存在的仓' });
    assert.equal(noWarehouse.aggregate.total, 0);
    assert.equal(noWarehouse.buckets.total, 0);

    // product 筛选（编码/名称包含）：同商品两类并存都可见。
    const byProduct = await read({ product: 'R3-MIX' });
    assert.equal(byProduct.aggregate.total, 1);
    assert.equal(byProduct.aggregate.items.length, 1);
    assert.deepEqual([byProduct.aggregate.items[0]!.packages, byProduct.aggregate.items[0]!.weightGrams], [5, 1_500_000]);
    assert.deepEqual(byProduct.aggregate.summary, { packages: 5, weightGrams: 1_500_000, productCount: 1 });
    assert.equal(byProduct.buckets.total, 1);
    assert.equal(byProduct.buckets.items.length, 1);
    assert.deepEqual([byProduct.buckets.items[0]!.pieces, byProduct.buckets.items[0]!.weightGrams], [1, 306_000]);
    assert.deepEqual(byProduct.buckets.summary, { pieces: 1, weightGrams: 306_000, productCount: 1 });
    const byProductName = await read({ product: 'R3件重货' });
    assert.equal(byProductName.aggregate.total, 0, '仅件重商品不得出现在聚合层');
    assert.equal(byProductName.buckets.total, 1);
    assert.equal(byProductName.buckets.summary.productCount, 1);

    // keyword 筛选（货主名/仓库名/商品/型号；实桶层另含批号）。
    const byKeywordProduct = await read({ keyword: 'R3混合' });
    assert.equal(byKeywordProduct.aggregate.total, 1);
    assert.equal(byKeywordProduct.buckets.total, 1);
    const byKeywordOwner = await read({ keyword: '合成货主' });
    assert.equal(byKeywordOwner.aggregate.total, 2);
    assert.equal(byKeywordOwner.buckets.total, 2);
    assert.ok(byKeywordOwner.aggregate.items.every((row) => row.ownerCode === 'DEMO-SUPPLIER'));
    const byKeywordBatch = await read({ keyword: 'R3B-批' });
    assert.equal(byKeywordBatch.aggregate.total, 0, '聚合层无批次，不按批号命中');
    assert.equal(byKeywordBatch.buckets.total, 1);
    assert.equal(byKeywordBatch.buckets.items[0]!.productCode, 'R3-BKT');

    // 分页：各层独立 total/items；summary 为全筛选集合计而非当前页。
    const page1 = await read({ pageSize: 1, page: 1 });
    assert.equal(page1.aggregate.items.length, 1);
    assert.equal(page1.aggregate.total, 3);
    assert.equal(page1.aggregate.summary.packages, 14);
    const page2 = await read({ pageSize: 1, page: 2 });
    assert.equal(page2.aggregate.items.length, 1);
    assert.equal(page2.aggregate.total, 3);
    assert.notEqual(page2.aggregate.items[0]!.key, page1.aggregate.items[0]!.key);
    assert.equal(page1.buckets.items.length, 1);
    assert.equal(page1.buckets.total, 2);
    assert.deepEqual(page1.buckets.summary, { pieces: 3, weightGrams: 916_000, productCount: 2 });
    const page2b = await read({ pageSize: 1, page: 2 });
    assert.equal(page2b.buckets.items.length, 1);
    assert.notEqual(page2b.buckets.items[0]!.key, page1.buckets.items[0]!.key);
    const pageBeyond = await read({ pageSize: 1, page: 9 });
    assert.equal(pageBeyond.aggregate.items.length, 0);
    assert.equal(pageBeyond.aggregate.total, 3);

    // 影子桶不计：R3-BKT 转为影子桶（is_shadow=1 + 归属切换运行）→ 实桶层不出现；聚合层不受影响。
    const bktProduct = (await c.db.get("SELECT id FROM master_products WHERE code='R3-BKT'"))!;
    const bktProductId = String(bktProduct.id);
    const shadowRunId = randomUUID();
    await c.db.run(
      `INSERT INTO stock_bucket_switch_runs(id,warehouse_code,owner_code,product_id,source_del_flag,
        expected_packages,expected_tonnes,journal_watermark,status,created_by,created_at)
       VALUES(?,'DEMO-WH','DEMO-SUPPLIER',?,0,2,'0.6100',0,'shadow','owner',UTC_TIMESTAMP(3))`,
      [shadowRunId, bktProductId],
    );
    await c.db.run('UPDATE stock_buckets SET is_shadow=1,switch_run_id=? WHERE product_id=?', [shadowRunId, bktProductId]);
    const shadow = await read({ product: 'R3-BKT' });
    assert.equal(shadow.aggregate.total, 0);
    assert.equal(shadow.buckets.total, 0);
    assert.equal(shadow.buckets.items.length, 0);
    const allAfterShadow = await read();
    assert.equal(allAfterShadow.buckets.total, 1);
    assert.deepEqual(allAfterShadow.buckets.summary, { pieces: 1, weightGrams: 306_000, productCount: 1 });

    // R3-V-L01：零库存桶排除（对齐 Web 库存列表桶层 b.pieces>0；旧 /stock/buckets 仍含零行，不受影响）。
    // is_shadow=0 但 pieces=0 → 实桶层不返回该行，total/items/summary 均不受影响（不是返回 pieces=0 的行）。
    await c.db.run('UPDATE stock_buckets SET is_shadow=0,switch_run_id=NULL,pieces=0 WHERE product_id=?', [bktProductId]);
    const zero = await read({ product: 'R3-BKT' });
    assert.equal(zero.aggregate.total, 0);
    assert.equal(zero.buckets.total, 0);
    assert.equal(zero.buckets.items.length, 0);
    assert.deepEqual(zero.buckets.summary, { pieces: 0, weightGrams: 0, productCount: 0 });
    // 零库存桶不进入全量/合计：buckets total 仍为 1（只有 R3-MIX），summary 不变；聚合层零库存口径不动。
    const allWithZero = await read();
    assert.equal(allWithZero.aggregate.total, 3, '聚合层按 Web 同口径，零库存桶不影响聚合层行数');
    assert.equal(allWithZero.buckets.total, 1, '零库存桶被排除，不计入 total/行数');
    assert.deepEqual(allWithZero.buckets.items.map((row) => row.productCode), ['R3-MIX']);
    assert.deepEqual(allWithZero.buckets.summary, { pieces: 1, weightGrams: 306_000, productCount: 1 });
    const zeroPageOne = await read({ pageSize: 1, page: 1 });
    assert.equal(zeroPageOne.buckets.total, 1);
    assert.equal(zeroPageOne.buckets.items[0]!.productCode, 'R3-MIX');
    const zeroPageTwo = await read({ pageSize: 1, page: 2 });
    assert.equal(zeroPageTwo.buckets.items.length, 0, '被排除的零库存行不占分页槽位');
    assert.equal(zeroPageTwo.buckets.total, 1);
    // 零库存桶仍保留在 stock_buckets 表（仅查询投影排除，不改库存数据）；旧 /stock/buckets 仍返回该零行（观测计数口径不变）。
    const legacyZero = stockBucketListSchema.parse(
      (await web.get('/api/v1/stock/buckets').query({ page: 1, pageSize: 10, product: 'R3-BKT' }).expect(200)).body.data,
    );
    assert.equal(legacyZero.total, 1);
    assert.equal(legacyZero.items[0]!.pieces, 0);
    // R3-MIX 仍在两层可见（零库存 R3-BKT 不影响其它商品）。
    const mixStill = await read({ product: 'R3-MIX' });
    assert.equal(mixStill.aggregate.total, 1);
    assert.equal(mixStill.buckets.total, 1);

    // 权限：仅 miniapp Bearer；pda/web 403、匿名 401；既有 /stock/buckets（web/miniapp）行为不变。
    assert.equal((await c.api.get('/api/v1/miniapp/stock')).status, 401);
    assert.equal((await getStock({}, pda)).status, 403);
    assert.equal((await web.get('/api/v1/miniapp/stock')).status, 403);
    assert.equal((await web.get('/api/v1/miniapp/stock').query({ owner: 'DEMO-SUPPLIER' })).status, 403);
    assert.equal((await getStock({ pageSize: 101 })).status, 422);
    assert.equal((await getStock({ unexpected: '1' })).status, 422);
    const legacyWeb = stockBucketListSchema.parse(
      (await web.get('/api/v1/stock/buckets').query({ page: 1, pageSize: 10 }).expect(200)).body.data,
    );
    assert.ok(legacyWeb.total >= 2, 'Web 原 /stock/buckets 仍只读实桶（含零库存桶的旧桶列表口径不变）');
    const legacyMini = stockBucketListSchema.parse(
      (await bearer(c.api.get('/api/v1/stock/buckets').query({ page: 1, pageSize: 10 }), miniapp).expect(200)).body.data,
    );
    assert.equal(legacyMini.total, legacyWeb.total);
    console.log(`R3_B_DOUBLE_LAYER aggregate=${all.aggregate.total} buckets=${all.buckets.total} mixed=R3-MIX shadow=excluded zero=visible`);
  } finally {
    await c.dispose();
  }
});

// ---------------------------------------------------------------------------
// F. 已发布目录货主候选：含只有已发布目录、无库存无出库单的货主
// ---------------------------------------------------------------------------
test('R3-F catalog-owners 只列已发布目录货主（含无库存无出库），catalog-lookup 可查到；未发布/无目录不出现；权限边界', async () => {
  const c = await fixture();
  try {
    const { miniapp, pda } = await tokens(c);
    const web = await webAgent(c);
    // 仅已发布目录、无库存、无出库单的货主。
    await c.db.run(
      `INSERT INTO master_owners(code,name,active,created_at,updated_at,source_del_flag,is_default)
       VALUES('S9R3CAT','仅目录货主R3',1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),0,0)`,
    );
    const uploadId = randomUUID();
    await c.db.run(
      `INSERT INTO catalog_versions(upload_uuid,owner_code,owner_version_no,is_legacy,capability_version_id,
        base_version_id,base_revision,status,source_kind,source_name,source_encoding,source_sha256,content_sha256,
        parser_version,source_bytes,entry_count,spec_count,diff_json,actor,created_at,published_at)
       VALUES(?,?,1,0,NULL,NULL,0,'published','legacy-copy','r3-catalog.csv','utf-8',?,?, 'legacy-v1',?,1,1,?,'fixture',UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`,
      [uploadId, 'S9R3CAT', 'a'.repeat(64), 'b'.repeat(64), Buffer.from('[]'), JSON.stringify({ added: 1 })],
    );
    const version = (await c.db.get('SELECT version_id AS id FROM catalog_versions WHERE upload_uuid=?', [uploadId]))!;
    await c.db.run(
      `INSERT INTO catalog_entries(version_id,barcode,source_spec,raw_weight_kg,weight_tonnes) VALUES(?,?,?,?,?)`,
      [Number(version.id), 'R3-CAT-001', '1.5dtex*38mm', '1.0', '0.0010'],
    );
    await c.db.run(
      'INSERT INTO catalog_owner_heads(owner_code,active_version_id,revision,updated_at) VALUES(?,?,1,UTC_TIMESTAMP(3))',
      ['S9R3CAT', Number(version.id)],
    );
    // 未发布目录的货主（staging 版本 + 指针）与完全无目录货主：都不应出现在候选。
    await c.db.run(
      `INSERT INTO master_owners(code,name,active,created_at,updated_at,source_del_flag,is_default)
       VALUES('S9R3DRAFT','未发布目录货主',1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),0,0),
             ('S9R3NONE','无目录货主',1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),0,0)`,
    );
    const draftUpload = randomUUID();
    await c.db.run(
      `INSERT INTO catalog_versions(upload_uuid,owner_code,owner_version_no,is_legacy,capability_version_id,
        base_version_id,base_revision,status,source_kind,source_name,source_encoding,source_sha256,content_sha256,
        parser_version,source_bytes,entry_count,spec_count,diff_json,actor,created_at,published_at)
       VALUES(?,?,1,0,NULL,NULL,0,'staging','legacy-copy','draft.csv','utf-8',?,?, 'legacy-v1',?,0,0,?,'fixture',UTC_TIMESTAMP(3),NULL)`,
      [draftUpload, 'S9R3DRAFT', 'c'.repeat(64), 'd'.repeat(64), Buffer.from('[]'), JSON.stringify({ added: 0 })],
    );
    const draftVersion = (await c.db.get('SELECT version_id AS id FROM catalog_versions WHERE upload_uuid=?', [draftUpload]))!;
    await c.db.run(
      'INSERT INTO catalog_owner_heads(owner_code,active_version_id,revision,updated_at) VALUES(?,?,1,UTC_TIMESTAMP(3))',
      ['S9R3DRAFT', Number(draftVersion.id)],
    );
    // 该货主确实无库存、无出库单。
    for (const table of ['stock_buckets', 'stock_aggregate']) {
      const col = table === 'stock_buckets' ? 'owner_code' : 'owner_code';
      assert.equal(Number((await c.db.get(`SELECT COUNT(*) AS n FROM ${table} WHERE ${col}='S9R3CAT'`))?.n), 0);
    }
    assert.equal(Number((await c.db.get("SELECT COUNT(*) AS n FROM outbound_orders WHERE owner_code='S9R3CAT'"))?.n), 0);
    const stockOf = await c.api
      .get('/api/v1/stock/buckets')
      .set('Authorization', `Bearer ${miniapp}`)
      .query({ owner: 'S9R3CAT' })
      .expect(200);
    assert.equal(stockOf.body.data.total, 0);
    assert.equal(stockOf.body.data.items.length, 0);

    const listOwners = async (query: Record<string, string> = {}) =>
      bearer(c.api.get('/api/v1/miniapp/catalog-owners').query(query), miniapp).expect(200);
    const owners = miniappCatalogOwnersSchema.parse((await listOwners()).body.data);
    assert.deepEqual(
      owners.items.map((item) => item.ownerCode).sort(),
      ['DEMO-SUPPLIER', 'S9R3CAT'],
      '只含已发布目录货主（含无库存无出库），不含未发布/无目录',
    );
    assert.equal(owners.total, 2);
    assert.ok(owners.items.some((item) => item.ownerCode === 'S9R3CAT' && item.ownerName === '仅目录货主R3'));
    assert.equal(JSON.stringify(owners).includes('S9R3DRAFT'), false);
    assert.equal(JSON.stringify(owners).includes('S9R3NONE'), false);
    const filtered = miniappCatalogOwnersSchema.parse((await listOwners({ keyword: '仅目录' })).body.data);
    assert.deepEqual(filtered.items, [{ ownerCode: 'S9R3CAT', ownerName: '仅目录货主R3' }]);
    assert.equal(filtered.total, 1);
    assert.equal(filtered.page, 1);
    assert.equal(filtered.pageSize, 50);
    const none = miniappCatalogOwnersSchema.parse((await listOwners({ keyword: '不存在的货主' })).body.data);
    assert.deepEqual(none.items, []);
    assert.equal(none.total, 0);
    // 分页：pageSize=1 返回 1 行、total 仍为筛选后总数，第二页为另一个货主。
    const page1Owners = miniappCatalogOwnersSchema.parse((await listOwners({ page: '1', pageSize: '1' })).body.data);
    assert.equal(page1Owners.items.length, 1);
    assert.equal(page1Owners.total, 2);
    assert.equal(page1Owners.pageSize, 1);
    const page2Owners = miniappCatalogOwnersSchema.parse((await listOwners({ page: '2', pageSize: '1' })).body.data);
    assert.equal(page2Owners.items.length, 1);
    assert.notEqual(page2Owners.items[0]!.ownerCode, page1Owners.items[0]!.ownerCode);
    assert.equal(
      (await bearer(c.api.get('/api/v1/miniapp/catalog-owners').query({ pageSize: '201' }), miniapp)).status,
      422,
    );

    // 该无库存无出库货主可在当前已发布目录查到单码。
    const lookup = await bearer(
      c.api.get('/api/v1/miniapp/catalog-lookup').query({ ownerCode: 'S9R3CAT', barcode: 'R3-CAT-001' }),
      miniapp,
    ).expect(200);
    const parsedLookup = miniappCatalogLookupSchema.parse(lookup.body.data);
    assert.equal(parsedLookup.found, true);
    assert.equal(parsedLookup.barcode, 'R3-CAT-001');
    assert.equal(parsedLookup.ownerCode, 'S9R3CAT');

    // 权限：仅 miniapp；pda/web 403、匿名 401。
    assert.equal((await c.api.get('/api/v1/miniapp/catalog-owners')).status, 401);
    assert.equal((await bearer(c.api.get('/api/v1/miniapp/catalog-owners'), pda)).status, 403);
    assert.equal((await web.get('/api/v1/miniapp/catalog-owners')).status, 403);
    // 既有 web/pda 目录查询规则不受损：web 读目录详情仍 200，pda 仍 403。
    await web.get('/api/v1/catalog/lookup').query({ ownerCode: 'S9R3CAT', barcode: 'R3-CAT-001' }).expect(200);
    await bearer(c.api.get('/api/v1/catalog/lookup').query({ ownerCode: 'S9R3CAT', barcode: 'R3-CAT-001' }), pda).expect(403);
    console.log('R3_F_CATALOG_OWNERS publishedOnly=ok noStockNoOrder=S9R3CAT lookupFound=true draft/none=excluded');
  } finally {
    await c.dispose();
  }
});

// ---------------------------------------------------------------------------
// E. 更正批号：同重同等级不同批只更正其中一桶 → 仅该桶有效值变化，流水/桶余额回原桶
// ---------------------------------------------------------------------------
test('R3-E 更正摘要实际批号 + 同重同等级不同批只更正一桶：仅该桶 effective 变化、流水/桶余额回原桶、另一桶不变', async () => {
  const c = await fixture();
  try {
    const web = await webAgent(c);
    const product = (await c.db.get("SELECT id,owner_code AS ownerCode FROM master_products WHERE code='ACR-032'"))!;
    const productId = String(product.id);
    const batchA = await createBatch(c.db, { ownerCode: String(product.ownerCode), productId, batchNo: 'R3-E-批A' }, actor);
    const batchB = await createBatch(c.db, { ownerCode: String(product.ownerCode), productId, batchNo: 'R3-E-批B' }, actor);
    const seedPiece = async (batchId: string, weights: number[], grade: string) => {
      const receipt = await createInbound(
        c.db,
        {
          receiptNo: `R3-E-IN-${randomUUID().slice(0, 8)}`,
          supplierCode: 'DEMO-SUPPLIER',
          warehouseCode: 'DEMO-WH',
          lines: [
            {
              productCode: 'ACR-032',
              packages: weights.length,
              weightGrams: weights.reduce((sum, grams) => sum + grams, 0),
              measureMode: 'piece_weight',
              batchId,
              grade,
              pieceWeightsGrams: weights,
            },
          ],
        },
        randomUUID(),
        actor,
      );
      await confirmInbound(c.db, receipt.id, randomUUID(), actor);
    };
    // 同商品、同件重(305kg)、同等级(优等品)、两个不同批次：A 入 2 件，B 入 1 件。
    await seedPiece(batchA.id, [305_000, 305_000], '优等品');
    await seedPiece(batchB.id, [305_000], '优等品');

    const created = await webSend(web, 'post', '/outbound', {
      customerCode: 'DEMO-CUST-1',
      ownerCode: 'DEMO-SUPPLIER',
      warehouseCode: 'DEMO-WH',
      vehicleNo: '苏F-R3E',
      lines: [{ productCode: 'ACR-032', plannedPackages: 2, plannedWeightGrams: 610_000, measureMode: 'piece_weight' }],
    });
    assert.equal(created.status, 200, JSON.stringify(created.body));
    const order = detailSchema.parse(created.body.data);
    const lineId = order.lines[0]!.id;
    // 确认发货：A 桶 1 件 + B 桶 1 件（两桶同重同等级、批次不同）。
    const shipped = await webSend(web, 'post', `/outbound/${order.id}/shipments`, {
      revision: order.revision,
      digest: order.digest,
      lines: [
        {
          lineId,
          lineDisposition: 'shipped',
          actualPackages: 2,
          actualWeightGrams: 610_000,
          buckets: [
            { batchId: batchA.id, grade: '优等品', pieceWeightGrams: 305_000, pieces: 1 },
            { batchId: batchB.id, grade: '优等品', pieceWeightGrams: 305_000, pieces: 1 },
          ],
        },
      ],
    });
    assert.equal(shipped.status, 200, JSON.stringify(shipped.body));
    const shipments = await shipmentsOf(web, order.id);
    const shipmentLineId = shipments.items[0]!.lines[0]!.shipmentLineId;

    // 更正前摘要：两个同重同等级桶各自带实际批号（不同），与完整桶键一致；不含 UUID 作为 batchNo。
    const before = (await detailOf(web, order.id)).corrections!;
    const beforeLine = before.lines[0]!;
    const beforeBuckets = beforeLine.shipments![0]!.buckets;
    assert.equal(beforeBuckets.length, 2);
    const byBatch = (buckets: typeof beforeBuckets, batchId: string) =>
      buckets.find((bucket) => bucket.batchId === batchId)!;
    assert.equal(byBatch(beforeBuckets, batchA.id).batchNo, 'R3-E-批A');
    assert.equal(byBatch(beforeBuckets, batchB.id).batchNo, 'R3-E-批B');
    assert.notEqual(byBatch(beforeBuckets, batchA.id).batchNo, byBatch(beforeBuckets, batchB.id).batchNo);
    assert.equal(byBatch(beforeBuckets, batchA.id).grade, '优等品');
    assert.equal(byBatch(beforeBuckets, batchB.id).grade, '优等品');
    assert.equal(byBatch(beforeBuckets, batchA.id).pieceWeightGrams, 305_000);
    assert.equal(byBatch(beforeBuckets, batchB.id).pieceWeightGrams, 305_000);
    for (const bucket of beforeBuckets) {
      assert.notEqual(bucket.batchNo, bucket.batchId);
      assert.ok(!String(bucket.batchNo).includes(bucket.batchId!));
    }
    assert.equal(beforeLine.buckets.length, 2);
    assert.deepEqual(
      beforeLine.buckets.map((bucket) => [bucket.batchNo, bucket.grade, bucket.pieceWeightGrams, bucket.original.packages, bucket.effective.packages]).sort(),
      [
        ['R3-E-批A', '优等品', 305_000, 1, 1],
        ['R3-E-批B', '优等品', 305_000, 1, 1],
      ],
    );

    // 只更正批次 A 这一桶：A 由 1 → 0（少发 1 件），B 保持 1 件不变。
    const correctionRes = await webSend(web, 'post', `/outbound/${order.id}/corrections`, {
      expectedCorrectionRevision: 0,
      previousCorrectionId: null,
      reason: 'R3-E 仅更正批A这一桶（同重同等级另一桶不变）',
      lines: [
        {
          originalLineId: lineId,
          shipmentLineId,
          packages: 1,
          weightGrams: 305_000,
          buckets: [
            { batchId: batchA.id, grade: '优等品', pieceWeightGrams: 305_000, pieces: 0 },
            { batchId: batchB.id, grade: '优等品', pieceWeightGrams: 305_000, pieces: 1 },
          ],
        },
      ],
    });
    assert.equal(correctionRes.status, 200, JSON.stringify(correctionRes.body));
    const correction = correctionRes.body.data as { id: string };
    // 更正记录（records）桶同样带实际批号，而非 UUID。
    const recordBuckets = correctionRes.body.data.lines.flatMap((line: { buckets: unknown[] }) => line.buckets) as Array<{
      batchId: string | null;
      batchNo: string | null;
      pieceWeightGrams: number;
      delta: { packages: number };
    }>;
    assert.ok(recordBuckets.length >= 1);
    for (const bucket of recordBuckets) {
      if (bucket.batchId === batchA.id) assert.equal(bucket.batchNo, 'R3-E-批A');
      if (bucket.batchId === batchB.id) assert.equal(bucket.batchNo, 'R3-E-批B');
      assert.notEqual(bucket.batchNo, bucket.batchId);
    }

    // 更正后摘要：仅 A 桶 effective 变 0，B 桶 effective 仍 1；两桶实际批号仍可辨。
    const detailAfter = await detailOf(web, order.id);
    const summary = detailAfter.corrections!;
    const afterBuckets = summary.lines[0]!.shipments![0]!.buckets;
    assert.equal(afterBuckets.length, 2);
    const a = byBatch(afterBuckets, batchA.id);
    const b = byBatch(afterBuckets, batchB.id);
    assert.deepEqual([a.batchNo, a.grade, a.original.packages, a.effective.packages], ['R3-E-批A', '优等品', 1, 0]);
    assert.deepEqual([b.batchNo, b.grade, b.original.packages, b.effective.packages], ['R3-E-批B', '优等品', 1, 1]);
    const lineBuckets = summary.lines[0]!.buckets;
    assert.equal(byBatch(lineBuckets, batchA.id).effective.packages, 0);
    assert.equal(byBatch(lineBuckets, batchB.id).effective.packages, 1);
    assert.equal(byBatch(lineBuckets, batchA.id).batchNo, 'R3-E-批A');
    assert.equal(byBatch(lineBuckets, batchB.id).batchNo, 'R3-E-批B');
    assert.equal(summary.effective.packages, 1);
    assert.equal(summary.delta.packages, -1);

    // 流水：更正只写批次 A 的桶行（回加 1 件到原桶键），不写批次 B。
    const correctionJournals = await c.db.all(
      `SELECT batch_id AS batchId,grade,piece_weight_grams AS grams,pieces_delta AS delta
       FROM stock_journal WHERE correction_id=? AND inventory_layer='bucket' ORDER BY id`,
      [correction.id],
    );
    assert.deepEqual(
      correctionJournals.map((row) => [row.batchId, row.grade, Number(row.grams), Number(row.delta)]),
      [[batchA.id, '优等品', 305_000, 1]],
      '仅更正桶 A 的流水，回原桶（+1 件）',
    );
    assert.equal(
      Number((await c.db.get("SELECT COUNT(*) AS n FROM stock_journal WHERE correction_id=? AND batch_id=?", [correction.id, batchB.id]))?.n),
      0,
      '批次 B 无任何更正流水',
    );
    // 桶余额：A 回原桶（原始入库 2 件 → 发 1 → 更正回加 1 = 2）；B 保持发出后的 0（不变）。
    const balances = await c.db.all(
      `SELECT batch_id AS batchId,grade,piece_weight_grams AS grams,pieces FROM stock_buckets
       WHERE product_id=? AND is_shadow=0 AND piece_weight_grams=305000 ORDER BY batch_id`,
      [productId],
    );
    const balanceOf = (batchId: string) => balances.find((row) => row.batchId === batchId);
    assert.equal(Number(balanceOf(batchA.id)?.pieces), 2, '批次 A 桶余额回到原桶 2 件');
    assert.equal(Number(balanceOf(batchB.id)?.pieces), 0, '批次 B 桶余额不变（0）');
    assert.ok(balanceOf(batchA.id) && balanceOf(batchB.id));
    assert.deepEqual(
      balances.map((row) => [String(row.batchId), Number(row.pieces)]).sort(),
      [
        [batchA.id, 2],
        [batchB.id, 0],
      ].sort(),
    );
    // 原发货桶层的有效件数与流水一致：A=0、B=1。
    const shipmentAfter = await shipmentsOf(web, order.id);
    const shippedBuckets = shipmentAfter.items[0]!.lines[0]!.buckets;
    const shipA = shippedBuckets.find((bucket) => bucket.batchId === batchA.id)!;
    const shipB = shippedBuckets.find((bucket) => bucket.batchId === batchB.id)!;
    assert.deepEqual([shipA.batchNo, shipA.pieces, shipA.effectivePieces], ['R3-E-批A', 1, 0]);
    assert.deepEqual([shipB.batchNo, shipB.pieces, shipB.effectivePieces], ['R3-E-批B', 1, 1]);
    // correctionSummary 契约解析通过（batchNo 字段加性存在）。
    correctionSummarySchema.parse(summary);
    console.log('R3_E_CORRECTION_BATCH onlyBucketA 1->0; bucketB 1->1; journalA=+1; balances(A=2,B=0)');
  } finally {
    await c.dispose();
  }
});
