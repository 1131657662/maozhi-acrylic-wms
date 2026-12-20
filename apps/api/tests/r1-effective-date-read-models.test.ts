import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import {
  detailSchema,
  shipmentListSchema,
  shanghaiToday,
  tripDetailSchema,
  tripListSchema,
  webOutboundListSchema,
} from '@wms/contracts';
import { fixture } from './fixture.ts';
import { loginWeb } from './account-fixture.ts';
import type { Database } from '../src/db/mysql.ts';

const origin = 'http://127.0.0.1:5173';

function shiftDay(day: string, days: number): string {
  return new Date(Date.parse(day) + days * 86_400_000).toISOString().slice(0, 10);
}
function previousMonthEnd(today: string): string {
  return shiftDay(`${today.slice(0, 7)}-01`, -1);
}

async function setup(through?: string) {
  const c = await fixture(through);
  if (!through)
    await c.db.run("UPDATE stock_aggregate SET packages=500,weight_tonnes='150.0000' WHERE product_code='ACR-032'");
  const web = await loginWeb(c.app, 'owner', 'test-only-password');
  const send = (path: string, body: object = {}, method: 'post' | 'patch' = 'post', key = randomUUID()) =>
    web[method](`/api/v1${path}`).set('Origin', origin).set('Idempotency-Key', key).send(body);
  return { ...c, web, send };
}

async function createOrder(c: Awaited<ReturnType<typeof setup>>, vehicleNo: string, businessDate: string) {
  const created = await c
    .send('/outbound', {
      customerCode: 'DEMO-CUST-1',
      ownerCode: 'DEMO-SUPPLIER',
      warehouseCode: 'DEMO-WH',
      vehicleNo,
      businessDate,
      lines: [{ productCode: 'ACR-032', plannedPackages: 100, plannedWeightGrams: 30_000_000 }],
    })
    .expect(200);
  return detailSchema.parse(created.body.data);
}

async function confirmTrip(
  c: Awaited<ReturnType<typeof setup>>,
  orderId: string,
  options: { businessDate: string; packages: number; grams: number; tripId?: string },
) {
  const current = detailSchema.parse((await c.web.get(`/api/v1/outbound/${orderId}`).expect(200)).body.data);
  const body: Record<string, unknown> = {
    revision: current.revision,
    digest: current.digest,
    businessDate: options.businessDate,
    lines: [{ lineId: current.lines[0]!.id, actualPackages: options.packages, actualWeightGrams: options.grams }],
  };
  if (options.tripId) body.tripId = options.tripId;
  const confirmed = await c.send(`/outbound/${orderId}/confirm`, body);
  assert.equal(confirmed.status, 200, JSON.stringify(confirmed.body));
  return detailSchema.parse(confirmed.body.data);
}

async function tripRows(db: Database, orderId: string) {
  return db.all('SELECT id,trip_no AS tripNo,business_date AS businessDate FROM outbound_trips WHERE order_id=? ORDER BY trip_no', [
    orderId,
  ]);
}

async function orderFromList(c: Awaited<ReturnType<typeof setup>>, orderId: string) {
  const list = webOutboundListSchema.parse(
    (await c.web.get('/api/v1/web/lists/outbound').query({ pageSize: '200' }).expect(200)).body.data,
  );
  const item = list.items.find((row) => row.id === orderId);
  assert.ok(item, '订单应出现在出库列表');
  return item;
}

test('R1 F10 单趟/多趟读模型：趟/发货/订单列表与详情同时返回原值与有效值，最新已确认趟统一有效日不互相覆盖', async () => {
  const c = await setup();
  try {
    const today = shanghaiToday();
    const prevMonthEnd = previousMonthEnd(today);
    const corrected1 = shiftDay(prevMonthEnd, -3);
    const corrected2 = shiftDay(prevMonthEnd, -1);
    assert.notEqual(prevMonthEnd, today);
    const order = await createOrder(c, 'R1-F10-TRIP', today);

    // 首趟原始业务日=上月最后一日；订单原业务日=今天。
    await confirmTrip(c, order.id, { businessDate: prevMonthEnd, packages: 3, grams: 900_000 });
    const trips1 = await tripRows(c.db, order.id);
    const trip1Id = String(trips1[0]!.id);
    // 无更正：有效值=原值。
    const initialTrips = tripListSchema.parse((await c.web.get(`/api/v1/outbound/${order.id}/trips`).expect(200)).body.data);
    assert.equal(initialTrips.items[0]!.businessDate, prevMonthEnd);
    assert.equal(initialTrips.items[0]!.effectiveBusinessDate, prevMonthEnd);
    const initialDetail = tripDetailSchema.parse(
      (await c.web.get(`/api/v1/outbound/${order.id}/trips/${trip1Id}`).expect(200)).body.data,
    );
    assert.equal(initialDetail.businessDate, prevMonthEnd);
    assert.equal(initialDetail.effectiveBusinessDate, prevMonthEnd);
    const initialShipments = shipmentListSchema.parse(
      (await c.web.get(`/api/v1/outbound/${order.id}/shipments`).expect(200)).body.data,
    );
    assert.equal(initialShipments.items[0]!.businessDate, prevMonthEnd);
    assert.equal(initialShipments.items[0]!.effectiveBusinessDate, prevMonthEnd);

    // 首趟第一次改期：读模型有效日更新，原值保持；流水同步。
    await c
      .send(`/outbound/${order.id}/trips/${trip1Id}/date-corrections`, {
        businessDate: corrected1,
        reason: 'F10 首趟改期',
      })
      .expect(200);
    const correctedTrips = tripListSchema.parse(
      (await c.web.get(`/api/v1/outbound/${order.id}/trips`).expect(200)).body.data,
    );
    assert.equal(correctedTrips.items[0]!.businessDate, prevMonthEnd, '趟原业务日不回写');
    assert.equal(correctedTrips.items[0]!.effectiveBusinessDate, corrected1);
    const correctedTripDetail = tripDetailSchema.parse(
      (await c.web.get(`/api/v1/outbound/${order.id}/trips/${trip1Id}`).expect(200)).body.data,
    );
    assert.equal(correctedTripDetail.businessDate, prevMonthEnd);
    assert.equal(correctedTripDetail.effectiveBusinessDate, corrected1);

    // 开第二趟（loading）时 currentTrip 双字段为 null；确认后各自取本趟有效日。
    const started = tripListSchema.parse(
      (
        await c.send(`/outbound/${order.id}/trips`, {
          revision: correctedTrips.revision,
          digest: correctedTrips.digest,
          vehicleNo: 'R1-F10-TRIP2',
        })
      ).body.data,
    );
    assert.ok(started.current);
    assert.equal(started.current!.businessDate, null);
    assert.equal(started.current!.effectiveBusinessDate, null);
    const currentTrip = tripDetailSchema.parse(
      (await c.web.get(`/api/v1/outbound/${order.id}/trips/${started.current!.id}`).expect(200)).body.data,
    );
    assert.equal(currentTrip.businessDate, null);
    assert.equal(currentTrip.effectiveBusinessDate, null);
    const trip2Id = started.current!.id;
    await c
      .send(`/outbound/${order.id}/confirm`, {
        revision: started.revision,
        digest: started.digest,
        tripId: trip2Id,
        businessDate: prevMonthEnd,
        lines: [{ lineId: order.lines[0]!.id, actualPackages: 2, actualWeightGrams: 600_000 }],
      })
      .expect(200);

    // 两趟：trip1 有效 corrected1；trip2 无更正=原值 prevMonthEnd。订单级有效日=最新已确认趟(trip2)有效日。
    const twoTrips = tripListSchema.parse((await c.web.get(`/api/v1/outbound/${order.id}/trips`).expect(200)).body.data);
    assert.deepEqual(
      twoTrips.items.map((trip) => [trip.tripNo, trip.businessDate, trip.effectiveBusinessDate]),
      [
        [1, prevMonthEnd, corrected1],
        [2, prevMonthEnd, prevMonthEnd],
      ],
    );
    assert.equal(twoTrips.current, null);
    const shipments2 = shipmentListSchema.parse(
      (await c.web.get(`/api/v1/outbound/${order.id}/shipments`).expect(200)).body.data,
    );
    assert.deepEqual(
      shipments2.items.map((item) => [item.businessDate, item.effectiveBusinessDate]),
      [
        [prevMonthEnd, corrected1],
        [prevMonthEnd, prevMonthEnd],
      ],
      '发货记录同时返回原值与各自趟有效值',
    );
    const orderAfterTrip2 = detailSchema.parse((await c.web.get(`/api/v1/outbound/${order.id}`).expect(200)).body.data);
    assert.equal(orderAfterTrip2.businessDate, today, '订单原业务日期保持今天');
    assert.equal(orderAfterTrip2.effectiveBusinessDate, prevMonthEnd, '订单级有效日取最新已确认趟(trip2)统一有效日');
    const listAfterTrip2 = await orderFromList(c, order.id);
    assert.equal(listAfterTrip2.businessDate, today);
    assert.equal(listAfterTrip2.effectiveBusinessDate, prevMonthEnd, '出库列表订单级有效日同口径');

    // 第二次更正 trip1 到较晚日（重复更正取最新），再更正 trip2：trip1 不被 trip2 覆盖，订单级有效日跟随最新趟。
    await c
      .send(`/outbound/${order.id}/trips/${trip1Id}/date-corrections`, {
        businessDate: shiftDay(prevMonthEnd, -2),
        reason: 'F10 首趟第二次改期取最新',
      })
      .expect(200);
    await c
      .send(`/outbound/${order.id}/trips/${trip2Id}/date-corrections`, {
        businessDate: corrected2,
        reason: 'F10 第二趟改期',
      })
      .expect(200);
    const finalTrips = tripListSchema.parse((await c.web.get(`/api/v1/outbound/${order.id}/trips`).expect(200)).body.data);
    assert.deepEqual(
      finalTrips.items.map((trip) => [trip.tripNo, trip.businessDate, trip.effectiveBusinessDate]),
      [
        [1, prevMonthEnd, shiftDay(prevMonthEnd, -2)],
        [2, prevMonthEnd, corrected2],
      ],
      '两趟各自有效日互不覆盖；重复更正取最新链',
    );
    const finalShipments = shipmentListSchema.parse(
      (await c.web.get(`/api/v1/outbound/${order.id}/shipments`).expect(200)).body.data,
    );
    assert.deepEqual(
      finalShipments.items.map((item) => [item.businessDate, item.effectiveBusinessDate]),
      [
        [prevMonthEnd, shiftDay(prevMonthEnd, -2)],
        [prevMonthEnd, corrected2],
      ],
    );
    const finalOrder = detailSchema.parse((await c.web.get(`/api/v1/outbound/${order.id}`).expect(200)).body.data);
    assert.equal(finalOrder.businessDate, today);
    assert.equal(finalOrder.effectiveBusinessDate, corrected2, '订单级有效日跟随最新已确认趟(trip2)最新有效日');
    assert.equal((await orderFromList(c, order.id)).effectiveBusinessDate, corrected2);
    const raw = await c.db.all(
      'SELECT business_date AS businessDate FROM outbound_shipments WHERE order_id=? ORDER BY seq',
      [order.id],
    );
    assert.ok(raw.every((row) => row.businessDate === prevMonthEnd), '原表 business_date 未被读模型/更正写回');
    const chain1 = await c.db.all(
      'SELECT seq,before_date AS beforeDate,after_date AS afterDate FROM outbound_trip_date_corrections WHERE trip_id=? ORDER BY seq',
      [trip1Id],
    );
    assert.deepEqual(
      chain1.map((row) => [Number(row.seq), row.beforeDate, row.afterDate]),
      [
        [1, prevMonthEnd, corrected1],
        [2, corrected1, shiftDay(prevMonthEnd, -2)],
      ],
    );
    console.log('R1_F10_READMODELS trip1=latest_chain_effective trip2=own_effective order=latest_confirmed_trip originals_kept');
  } finally {
    await c.dispose();
  }
});

test('R1 F10 历史整单兼容：无趟级链的整单更正为当时已确认趟的有效日；订单级取最新已确认趟且新趟不被污染', async () => {
  const c = await setup();
  try {
    const today = shanghaiToday();
    const prevMonthEnd = previousMonthEnd(today);
    const legacyDate = shiftDay(prevMonthEnd, -4);
    const order = await createOrder(c, 'R1-F10-LEGACY', today);
    await confirmTrip(c, order.id, { businessDate: prevMonthEnd, packages: 2, grams: 600_000 });
    const [trip1] = await tripRows(c.db, order.id);
    // 构造 pre-054 历史整单更正（无趟级镜像链）：closed_at 早于 dc.created_at，故适用于该当时已确认趟。
    await c.db.run(
      `INSERT INTO document_date_corrections
        (id,document_kind,document_id,previous_correction_id,before_date,after_date,reason,actor,operation_id,created_at,revision)
       VALUES(?,'outbound',?,NULL,?,?,'F10 历史整单更正（无趟链）','owner',?,UTC_TIMESTAMP(3),1)`,
      [randomUUID(), order.id, prevMonthEnd, legacyDate, randomUUID()],
    );
    await c.db.run("UPDATE stock_journal SET effective_date=?,effective_date_source='business_date' WHERE order_id=?", [
      legacyDate,
      order.id,
    ]);
    const tripList = tripListSchema.parse((await c.web.get(`/api/v1/outbound/${order.id}/trips`).expect(200)).body.data);
    assert.equal(tripList.items[0]!.businessDate, prevMonthEnd);
    assert.equal(tripList.items[0]!.effectiveBusinessDate, legacyDate, '趟读模型含历史整单兼容');
    const shipmentList = shipmentListSchema.parse(
      (await c.web.get(`/api/v1/outbound/${order.id}/shipments`).expect(200)).body.data,
    );
    assert.equal(shipmentList.items[0]!.businessDate, prevMonthEnd);
    assert.equal(shipmentList.items[0]!.effectiveBusinessDate, legacyDate);
    const orderLegacy = detailSchema.parse((await c.web.get(`/api/v1/outbound/${order.id}`).expect(200)).body.data);
    assert.equal(orderLegacy.businessDate, today);
    assert.equal(orderLegacy.effectiveBusinessDate, legacyDate, '订单级有效日=唯一已确认趟的历史兼容有效日');
    assert.equal((await orderFromList(c, order.id)).effectiveBusinessDate, legacyDate);

    // 后续新趟在本月确认：closed_at 晚于历史整单更正 created_at，不继承整单更正日。
    await confirmTrip(c, order.id, { businessDate: today, packages: 1, grams: 300_000 });
    const tripsAfter = tripListSchema.parse((await c.web.get(`/api/v1/outbound/${order.id}/trips`).expect(200)).body.data);
    assert.deepEqual(
      tripsAfter.items.map((trip) => [trip.tripNo, trip.businessDate, trip.effectiveBusinessDate]),
      [
        [1, prevMonthEnd, legacyDate],
        [2, today, today],
      ],
      '历史整单兼容只作用当时已确认趟，后续趟取本趟日',
    );
    const shipmentsAfter = shipmentListSchema.parse(
      (await c.web.get(`/api/v1/outbound/${order.id}/shipments`).expect(200)).body.data,
    );
    assert.deepEqual(
      shipmentsAfter.items.map((item) => [item.businessDate, item.effectiveBusinessDate]),
      [
        [prevMonthEnd, legacyDate],
        [today, today],
      ],
    );
    const orderAfter = detailSchema.parse((await c.web.get(`/api/v1/outbound/${order.id}`).expect(200)).body.data);
    assert.equal(orderAfter.effectiveBusinessDate, today, '多趟订单级有效日取最新已确认趟(trip2)有效日');
    assert.equal((await orderFromList(c, order.id)).effectiveBusinessDate, today);
    assert.equal(
      Number(
        (await c.db.get('SELECT COUNT(*) AS n FROM outbound_trip_date_corrections WHERE trip_id=?', [String(trip1!.id)]))?.n,
      ),
      0,
      '历史兼容读取不伪造/写入趟级更正链',
    );
    console.log('R1_F10_LEGACY trip1=legacy_effective trip2=own_day order=latest_trip originals_kept no_backfill');
  } finally {
    await c.dispose();
  }
});

test('R1 F10 旧库 053（未 054）：趟/发货读模型回退原值不 500，订单级回退单据级投影', async () => {
  const c = await setup('053_p51_trips_plan_changes');
  try {
    const today = shanghaiToday();
    const order = await createOrder(c, 'R1-F10-053', today);
    await confirmTrip(c, order.id, { businessDate: today, packages: 1, grams: 300_000 });
    const tripList = tripListSchema.parse((await c.web.get(`/api/v1/outbound/${order.id}/trips`).expect(200)).body.data);
    assert.equal(tripList.items[0]!.businessDate, today);
    assert.equal(tripList.items[0]!.effectiveBusinessDate, today, '未 054 旧库趟有效日回退原值');
    const shipmentList = shipmentListSchema.parse(
      (await c.web.get(`/api/v1/outbound/${order.id}/shipments`).expect(200)).body.data,
    );
    assert.equal(shipmentList.items[0]!.businessDate, today);
    assert.equal(shipmentList.items[0]!.effectiveBusinessDate, today, '未 054 旧库发货有效日回退原值');
    const detail = detailSchema.parse((await c.web.get(`/api/v1/outbound/${order.id}`).expect(200)).body.data);
    assert.equal(detail.businessDate, today);
    assert.equal(detail.effectiveBusinessDate, today, '未 054 旧库订单级回退单据级投影');
    assert.equal((await orderFromList(c, order.id)).effectiveBusinessDate, today);
    console.log('R1_F10_OLD_DB_053 trips=fallback shipments=fallback order=doc_projection no_500');
  } finally {
    await c.dispose();
  }
});
