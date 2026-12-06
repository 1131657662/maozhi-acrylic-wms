import { test } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { detailSchema, tripDetailSchema, tripListSchema } from '@wms/contracts';
import { fixture, actor } from './fixture.ts';
import { recordFact } from '../src/features/scan/service.ts';
import type { Database } from '../src/db/mysql.ts';

async function setup(plannedPackages = 10) {
  const c = await fixture();
  await c.db.run(
    "UPDATE stock_aggregate SET packages=200,weight_tonnes='60.0000' WHERE product_code='ACR-032'",
  );
  const web = request.agent(c.app);
  await web
    .post('/api/v1/auth/login')
    .send({ username: 'owner', password: 'test-only-password', channel: 'web' })
    .expect(200);
  const send = (path: string, input: object, method: 'post' | 'patch' = 'post', key = randomUUID()) =>
    web[method](`/api/v1${path}`).set('Origin', 'http://127.0.0.1:5173').set('Idempotency-Key', key).send(input);
  const created = await send('/outbound', {
    customerCode: 'DEMO-CUST-1',
    ownerCode: 'DEMO-SUPPLIER',
    warehouseCode: 'DEMO-WH',
    vehicleNo: 'P51-1',
    lines: [{ productCode: 'ACR-032', plannedPackages, plannedWeightGrams: plannedPackages * 300000 }],
  }).expect(200);
  const order = detailSchema.parse(created.body.data);
  const current = async () =>
    detailSchema.parse((await web.get(`/api/v1/outbound/${order.id}`).expect(200)).body.data);
  return { ...c, web, send, order, current, path: `/outbound/${order.id}` };
}

function versions(order: { revision: number; digest: string }) {
  return { revision: order.revision, digest: order.digest };
}

async function inventoryFingerprint(db: Database) {
  return {
    stock: await db.all('SELECT packages,weight_tonnes FROM stock_aggregate ORDER BY product_code'),
    journal: await db.get('SELECT COUNT(*) AS n FROM stock_journal'),
  };
}

test('P5-1 一趟一发货：草稿待补重量不可确认，补齐后确认生成 trip_id 唯一发货记录', async () => {
  const c = await setup();
  try {
    const order = c.order;
    const inventoryBefore = await inventoryFingerprint(c.db);
    const started = tripListSchema.parse(
      (await c.send(`${c.path}/trips`, { ...versions(order), vehicleNo: 'P51-T1' }).expect(200)).body.data,
    );
    assert.equal(started.current?.tripNo, 1);
    assert.equal(started.current?.status, 'loading');
    const tripId = started.current!.id;
    await c.send(`${c.path}/trips`, { ...versions(started) }).expect(409);
    await c
      .send(
        `${c.path}/trips/${tripId}`,
        {
          ...versions(started),
          status: 'weight_pending',
          lines: [
            {
              lineId: order.lines[0]!.id,
              disposition: 'weight_pending',
              actualPackages: 4,
              actualWeightGrams: null,
            },
          ],
        },
        'patch',
      )
      .expect(200);
    const early = await c.send(`${c.path}/confirm`, {
      ...versions(started),
      tripId,
      lines: [{ lineId: order.lines[0]!.id, actualPackages: 4, actualWeightGrams: null }],
    });
    assert.equal(early.status, 422);
    assert.equal(early.body.code, 'ACTUAL_QUANTITY_INCOMPLETE');
    assert.deepEqual(await inventoryFingerprint(c.db), inventoryBefore);
    const confirmed = await c.send(`${c.path}/confirm`, {
      ...versions(started),
      tripId,
      lines: [{ lineId: order.lines[0]!.id, actualPackages: 4, actualWeightGrams: 1200000 }],
    });
    assert.equal(confirmed.status, 200, JSON.stringify(confirmed.body));
    const shipments = (await c.web.get(`/api/v1${c.path}/shipments`).expect(200)).body.data;
    assert.equal(shipments.items.length, 1);
    assert.equal(shipments.items[0].tripId, tripId);
    assert.equal(shipments.items[0].tripNo, 1);
    assert.equal(shipments.nextSeq, 2);
    const trips = tripListSchema.parse((await c.web.get(`/api/v1${c.path}/trips`).expect(200)).body.data);
    assert.equal(trips.items[0]?.status, 'confirmed');
    assert.equal(trips.current, null);
    const detail = tripDetailSchema.parse((await c.web.get(`/api/v1${c.path}/trips/${tripId}`).expect(200)).body.data);
    assert.equal(detail.lines[0]?.disposition, 'shipped');
    const beforeNext = await c.current();
    const next = tripListSchema.parse(
      (await c.send(`${c.path}/trips`, { ...versions(beforeNext), vehicleNo: 'P51-T2' }).expect(200)).body.data,
    );
    const secondConfirm = await c.send(`${c.path}/confirm`, {
        ...versions(next),
        tripId: next.current!.id,
        lines: [{ lineId: order.lines[0]!.id, actualPackages: 6, actualWeightGrams: 1800000 }],
      });
    assert.equal(secondConfirm.status, 200, JSON.stringify(secondConfirm.body));
    const twoTrips = (await c.web.get(`/api/v1${c.path}/shipments`).expect(200)).body.data;
    assert.equal(twoTrips.items.length, 2);
    assert.deepEqual(
      twoTrips.items.map((item: { tripNo: number; vehicleNo: string }) => [item.tripNo, item.vehicleNo]),
      [
        [1, 'P51-T1'],
        [2, 'P51-T2'],
      ],
    );
    assert.equal(twoTrips.status, 'confirmed');
    console.log('P51_TRIP confirm=ok trips=2 vehicles=kept shipment_trip=unique next=2 draft=weight_pending');
  } finally {
    await c.dispose();
  }
});

test('P5-1 多趟/换车：空车换车保留旧车号，取消后下一趟独立', async () => {
  const c = await setup();
  try {
    const inventoryBefore = await inventoryFingerprint(c.db);
    const started = tripListSchema.parse(
      (await c.send(`${c.path}/trips`, { ...versions(c.order), vehicleNo: 'P51-A' }).expect(200)).body.data,
    );
    const tripId = started.current!.id;
    const changed = await c
      .send(`${c.path}/trips/${tripId}/vehicle`, {
        ...versions(started),
        vehicleNo: 'P51-B',
        reason: '车型不合适',
      })
      .expect(200);
    assert.equal(changed.body.data.vehicleNo, 'P51-B');
    const newTrip = tripDetailSchema.parse(changed.body.data);
    assert.notEqual(newTrip.id, tripId);
    assert.equal(newTrip.tripNo, 2);
    const history = await c.db.all('SELECT old_vehicle_no,new_vehicle_no,reason FROM outbound_trip_vehicle_changes');
    assert.deepEqual(history, [{ old_vehicle_no: 'P51-A', new_vehicle_no: 'P51-B', reason: '车型不合适' }]);
    const afterVehicle = await c.current();
    assert.equal(afterVehicle.vehicleNo, 'P51-B');
    const cancelled = await c
      .send(`${c.path}/trips/${newTrip.id}/cancel`, { ...versions(afterVehicle), reason: '空车离场' })
      .expect(200);
    assert.equal(cancelled.body.data.current, null);
    const next = tripListSchema.parse(
      (await c.send(`${c.path}/trips`, { ...versions(afterVehicle), vehicleNo: 'P51-C' }).expect(200)).body.data,
    );
    assert.equal(next.current?.tripNo, 3);
    assert.equal(next.items.length, 3);
    assert.equal(next.items[0]?.status, 'cancelled');
    assert.equal(next.items[1]?.status, 'cancelled');
    assert.deepEqual(await inventoryFingerprint(c.db), inventoryBefore);
    console.log('P51_VEHICLE old=P51-A new=P51-B history=1 cancelled=2 next_trip=3');
  } finally {
    await c.dispose();
  }
});

test('P5-1 首趟确认后作业清单进入第二趟，同货主跨单同包 409 且零写入', async () => {
  const c = await setup(4);
  try {
    await c
      .send(`${c.path}/confirm`, {
        ...versions(c.order),
        lines: [{ lineId: c.order.lines[0]!.id, actualPackages: 2, actualWeightGrams: 600000 }],
      })
      .expect(200);
    const order = await c.current();
    const session = await c
      .send(`${c.path}/work-sessions`, { newAttempt: true }, 'post')
      .expect(200);
    const tripId = session.body.data.list.session.tripId;
    assert.ok(tripId);
    const trips = tripListSchema.parse((await c.web.get(`/api/v1${c.path}/trips`).expect(200)).body.data);
    assert.equal(trips.current?.id, tripId);
    assert.equal(trips.current?.tripNo, 2);

    const secondCreated = await c.send('/outbound', {
      customerCode: 'DEMO-CUST-1',
      ownerCode: 'DEMO-SUPPLIER',
      warehouseCode: 'DEMO-WH',
      vehicleNo: 'P51-2',
      lines: [{ productCode: 'ACR-032', plannedPackages: 2, plannedWeightGrams: 600000 }],
    }).expect(200);
    const secondOrder = detailSchema.parse(secondCreated.body.data);
    const scan = (orderId: string, lineId: string) =>
      c.send(`/outbound/${orderId}/scan-records`, {
        barcode: 'DEMO-032-11',
        productCode: 'ACR-032',
        lineId,
        source: 'scanner',
      });
    await scan(secondOrder.id, secondOrder.lines[0]!.id).expect(200);
    const conflict = await scan(c.order.id, order.lines[0]!.id);
    assert.equal(conflict.status, 409, JSON.stringify(conflict.body));
    assert.equal(conflict.body.code, 'PACKAGE_ALREADY_COUNTED');
    assert.equal(conflict.body.data.originalOrderNo, secondOrder.orderNo);
    const factCount = Number(
      (await c.db.get('SELECT COUNT(*) AS n FROM scan_facts WHERE plan_id=?', [c.order.id]))?.n,
    );
    assert.equal(factCount, 0);
    console.log('P51_SESSION second_trip=2 cross_order=409 original=' + secondOrder.orderNo);
  } finally {
    await c.dispose();
  }
});

test('P5-1 迟到事实归最近已确认趟次，不改变已确认实发', async () => {
  const c = await setup(2);
  try {
    await c
      .send(`${c.path}/confirm`, {
        ...versions(c.order),
        lines: [{ lineId: c.order.lines[0]!.id, actualPackages: 2, actualWeightGrams: 600000 }],
      })
      .expect(200);
    const trip = await c.db.get('SELECT id FROM outbound_trips WHERE order_id=? ORDER BY trip_no DESC LIMIT 1', [
      c.order.id,
    ]);
    const factId = randomUUID();
    const db = c.db as Database;
    await recordFact(db, {
      planId: c.order.id,
      actor,
      fact: {
        id: factId,
        barcode: 'DEMO-032-12',
        catalogVersion: 1,
        weightGrams: 297500,
        weightSource: 'catalog',
        deviceId: 'late-device',
        scannedAt: new Date().toISOString(),
        planVersion: 1,
      },
      context: { outboundLineId: c.order.lines[0]!.id, sourceSpec: '合成规格', resolvedAt: null },
    });
    const stored = await c.db.get('SELECT trip_id FROM scan_facts WHERE id=?', [factId]);
    assert.equal(stored?.trip_id, trip!.id);
    const shipmentLines = Number(
      (await c.db.get('SELECT COUNT(*) AS n FROM outbound_shipment_lines'))?.n,
    );
    assert.equal(shipmentLines, 1);
    console.log('P51_LATE fact_trip=confirmed_trip shipment_lines=1');
  } finally {
    await c.dispose();
  }
});
