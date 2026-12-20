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

async function addOrder(c: Awaited<ReturnType<typeof setup>>, planned = 10, vehicleNo = 'P51-X') {
  const created = await c
    .send('/outbound', {
      customerCode: 'DEMO-CUST-1',
      ownerCode: 'DEMO-SUPPLIER',
      warehouseCode: 'DEMO-WH',
      vehicleNo,
      lines: [{ productCode: 'ACR-032', plannedPackages: planned, plannedWeightGrams: planned * 300000 }],
    })
    .expect(200);
  return detailSchema.parse(created.body.data);
}

async function freshOrder(c: Awaited<ReturnType<typeof setup>>, id: string) {
  return detailSchema.parse((await c.web.get(`/api/v1/outbound/${id}`).expect(200)).body.data);
}

/** 业务拒绝零写入断言用：趟/草稿/换车历史/对应审计/幂等命令计数。 */
async function guardCounts(db: Database, orderId: string) {
  const count = async (sql: string, values: Array<string | number>) => Number((await db.get(sql, values))?.n ?? 0);
  return {
    trips: await count('SELECT COUNT(*) AS n FROM outbound_trips WHERE order_id=?', [orderId]),
    tripLines: await count('SELECT COUNT(*) AS n FROM outbound_trip_lines WHERE order_id=?', [orderId]),
    vehicleChanges: await count('SELECT COUNT(*) AS n FROM outbound_trip_vehicle_changes WHERE order_id=?', [orderId]),
    openAudit: await count("SELECT COUNT(*) AS n FROM operation_log WHERE target_id=? AND action='outbound.trip.open'", [orderId]),
    draftAudit: await count("SELECT COUNT(*) AS n FROM operation_log WHERE target_id=? AND action='outbound.trip.draft'", [orderId]),
    vehicleAudit: await count(
      "SELECT COUNT(*) AS n FROM operation_log WHERE target_id=? AND action='outbound.trip.vehicle-change'",
      [orderId],
    ),
    commands: await count('SELECT COUNT(*) AS n FROM idempotent_commands', []),
  };
}

/**
 * R1 F18 并发结单：测试连接先锁住 outbound_orders 行，在持锁事务内发起 HTTP 请求（按既有 lockPlan 等待该行锁），
 * 随后把订单置为终态 short_closed 并提交；请求恢复后必须按既有业务规则拒绝，而非绕过状态检查继续写入。
 */
async function settleWhilePending(
  c: Awaited<ReturnType<typeof setup>>,
  orderId: string,
  fire: () => Promise<{ status: number; body: any }>,
) {
  // 先以只读趟列表请求预热 schema 就绪缓存（不写库、不改版本），使并发请求在锁等待后读取最新已提交状态；
  // 否则 MySQL REPEATABLE READ 下请求会在等待前因 SHOW 检查提前建立旧快照，测不到并发结单后的状态检查。
  await c.web.get(`/api/v1/outbound/${orderId}/trips`).expect(200);
  let pending: Promise<{ status: number; body: any }> | undefined;
  await c.db.transaction(async (tx) => {
    await tx.get('SELECT id FROM outbound_orders WHERE id=? FOR UPDATE', [orderId]);
    pending = fire();
    await new Promise((resolve) => setTimeout(resolve, 150));
    await tx.run("UPDATE outbound_orders SET status='short_closed' WHERE id=?", [orderId]);
  });
  assert.ok(pending, '并发请求应在持锁事务内发起');
  return pending;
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

test('R1 F18 终态订单：开趟/保存草稿/换车在后续处理前 await 状态检查并走既有业务拒绝、零写入', async () => {
  const c = await setup(10);
  const unhandled: unknown[] = [];
  const onUnhandled = (reason: unknown) => unhandled.push(reason);
  process.on('unhandledRejection', onUnhandled);
  try {
    // O1：实际确认发完，订单结单 confirmed → startTrip 必须被 PLAN_CLOSED 拒绝。
    const o1 = await addOrder(c, 1, 'P51-F18-O1');
    const p1 = `/outbound/${o1.id}`;
    await c
      .send(`${p1}/confirm`, {
        ...versions(o1),
        lines: [{ lineId: o1.lines[0]!.id, actualPackages: 1, actualWeightGrams: 300000 }],
      })
      .expect(200);
    const o1Now = await freshOrder(c, o1.id);
    assert.equal(o1Now.status, 'confirmed', '前置：订单已实际结单');
    const inv1 = await inventoryFingerprint(c.db);
    const before1 = await guardCounts(c.db, o1.id);
    const rejectedStart = await c.send(`${p1}/trips`, { ...versions(o1Now), vehicleNo: 'P51-F18-X' });
    assert.equal(rejectedStart.status, 409);
    assert.equal(rejectedStart.body.code, 'PLAN_CLOSED', '已结单订单开趟走既有业务拒绝');
    assert.deepEqual(await guardCounts(c.db, o1.id), before1, '拒绝后不新增趟/审计/幂等命令');
    assert.deepEqual(await inventoryFingerprint(c.db), inv1, '拒绝后不写库存/流水');

    // O2：loading 草稿趟后订单进入终态 voided → saveTrip / changeTripVehicle 均在写前拒绝。
    const o2 = await addOrder(c, 10, 'P51-F18-O2');
    const p2 = `/outbound/${o2.id}`;
    const started2 = tripListSchema.parse(
      (await c.send(`${p2}/trips`, { ...versions(o2) }).expect(200)).body.data,
    );
    const trip2Id = started2.current!.id;
    await c.db.run("UPDATE outbound_orders SET status='voided' WHERE id=?", [o2.id]);
    const inv2 = await inventoryFingerprint(c.db);
    const before2 = await guardCounts(c.db, o2.id);
    const rejectedDraft = await c.send(
      `${p2}/trips/${trip2Id}`,
      {
        ...versions(started2),
        status: 'loading',
        lines: [
          {
            lineId: o2.lines[0]!.id,
            disposition: 'not_shipped',
            actualPackages: 0,
            actualWeightGrams: 0,
          },
        ],
      },
      'patch',
    );
    assert.equal(rejectedDraft.status, 409);
    assert.equal(rejectedDraft.body.code, 'PLAN_CLOSED', '终态订单保存草稿走既有业务拒绝');
    assert.deepEqual(await guardCounts(c.db, o2.id), before2, '拒绝后不写草稿行/改趟状态/审计/幂等命令');
    assert.deepEqual(await inventoryFingerprint(c.db), inv2);
    const rejectedVehicle = await c.send(`${p2}/trips/${trip2Id}/vehicle`, {
      ...versions(started2),
      vehicleNo: 'P51-F18-O2B',
      reason: 'F18 终态换车应拒绝',
    });
    assert.equal(rejectedVehicle.status, 409);
    assert.equal(rejectedVehicle.body.code, 'PLAN_CLOSED', '终态订单换车走既有业务拒绝');
    assert.deepEqual(await guardCounts(c.db, o2.id), before2, '拒绝后不新增趟/取消旧趟/换车历史/审计/幂等命令');
    assert.deepEqual(await inventoryFingerprint(c.db), inv2);
    const o2After = await c.db.get('SELECT status,vehicle_no AS vehicleNo FROM outbound_orders WHERE id=?', [o2.id]);
    assert.equal(o2After?.status, 'voided');
    assert.equal(o2After?.vehicleNo, 'P51-F18-O2', '拒绝的换车不改订单车号');
    const trip2Status = await c.db.get('SELECT status FROM outbound_trips WHERE id=?', [trip2Id]);
    assert.equal(trip2Status?.status, 'loading', '拒绝的换车不取消原趟、不建新趟');

    // O3：短关终态 short_closed → startTrip 同样被既有业务拒绝。
    const o3 = await addOrder(c, 10, 'P51-F18-O3');
    await c.db.run("UPDATE outbound_orders SET status='short_closed' WHERE id=?", [o3.id]);
    const inv3 = await inventoryFingerprint(c.db);
    const before3 = await guardCounts(c.db, o3.id);
    const rejectedShort = await c.send(`/outbound/${o3.id}/trips`, { ...versions(o3), vehicleNo: 'P51-F18-X' });
    assert.equal(rejectedShort.status, 409);
    assert.equal(rejectedShort.body.code, 'PLAN_CLOSED');
    assert.deepEqual(await guardCounts(c.db, o3.id), before3);
    assert.deepEqual(await inventoryFingerprint(c.db), inv3);
    assert.deepEqual(unhandled, [], '三处失败均被正常 await 转为业务拒绝，无未处理 Promise 拒绝');
    console.log('R1_F18_TERMINAL start=409/PLAN_CLOSED draft=409/PLAN_CLOSED vehicle=409/PLAN_CLOSED zero_write=ok unhandled=0');
  } finally {
    process.off('unhandledRejection', onUnhandled);
    await c.dispose();
  }
});

test('R1 F18 历史只读订单：LEGACY_ORDER 对开趟/保存草稿/换车在写前拒绝、无新增趟次/流水/未处理 Promise', async () => {
  const c = await setup(10);
  const unhandled: unknown[] = [];
  const onUnhandled = (reason: unknown) => unhandled.push(reason);
  process.on('unhandledRejection', onUnhandled);
  try {
    // L1：未开趟的历史只读单 → startTrip 拒绝。
    const l1 = await addOrder(c, 10, 'P51-F18-L1');
    await c.db.run("UPDATE outbound_orders SET source_id='ERP-LEGACY-F18-1' WHERE id=?", [l1.id]);
    const inv1 = await inventoryFingerprint(c.db);
    const before1 = await guardCounts(c.db, l1.id);
    const rejectedStart = await c.send(`/outbound/${l1.id}/trips`, { ...versions(l1), vehicleNo: 'P51-F18-LX' });
    assert.equal(rejectedStart.status, 409);
    assert.equal(rejectedStart.body.code, 'LEGACY_ORDER');
    assert.deepEqual(await guardCounts(c.db, l1.id), before1, '历史只读开趟零写入');
    assert.deepEqual(await inventoryFingerprint(c.db), inv1);

    // L2：已有 loading 草稿趟的历史只读单 → saveTrip / changeTripVehicle 均在写前拒绝。
    const l2 = await addOrder(c, 10, 'P51-F18-L2');
    const p2 = `/outbound/${l2.id}`;
    const started2 = tripListSchema.parse((await c.send(`${p2}/trips`, { ...versions(l2) }).expect(200)).body.data);
    const trip2Id = started2.current!.id;
    await c.db.run("UPDATE outbound_orders SET source_id='ERP-LEGACY-F18-2' WHERE id=?", [l2.id]);
    const inv2 = await inventoryFingerprint(c.db);
    const before2 = await guardCounts(c.db, l2.id);
    const rejectedDraft = await c.send(
      `${p2}/trips/${trip2Id}`,
      {
        ...versions(started2),
        lines: [
          {
            lineId: l2.lines[0]!.id,
            disposition: 'shipped',
            actualPackages: 1,
            actualWeightGrams: 300000,
          },
        ],
      },
      'patch',
    );
    assert.equal(rejectedDraft.status, 409);
    assert.equal(rejectedDraft.body.code, 'LEGACY_ORDER');
    assert.deepEqual(await guardCounts(c.db, l2.id), before2, '历史只读保存草稿零写入');
    const rejectedVehicle = await c.send(`${p2}/trips/${trip2Id}/vehicle`, {
      ...versions(started2),
      vehicleNo: 'P51-F18-L2B',
      reason: 'F18 历史只读换车应拒绝',
    });
    assert.equal(rejectedVehicle.status, 409);
    assert.equal(rejectedVehicle.body.code, 'LEGACY_ORDER');
    assert.deepEqual(await guardCounts(c.db, l2.id), before2, '历史只读换车零写入');
    assert.deepEqual(await inventoryFingerprint(c.db), inv2);
    const l2Order = await c.db.get('SELECT vehicle_no AS vehicleNo FROM outbound_orders WHERE id=?', [l2.id]);
    assert.equal(l2Order?.vehicleNo, 'P51-F18-L2', '历史只读单车号不变');
    const l2Trip = await c.db.get('SELECT status FROM outbound_trips WHERE id=?', [trip2Id]);
    assert.equal(l2Trip?.status, 'loading', '历史只读单原草稿趟保持原状态');
    assert.deepEqual(unhandled, [], '历史只读三处拒绝无未处理 Promise');
    console.log('R1_F18_LEGACY start=409/LEGACY_ORDER draft=409/LEGACY_ORDER vehicle=409/LEGACY_ORDER zero_write=ok unhandled=0');
  } finally {
    process.off('unhandledRejection', onUnhandled);
    await c.dispose();
  }
});

test('R1 F18 并发结单：等待订单锁期间被结单，开趟/保存草稿/换车均拒绝且有效订单不受影响', async () => {
  const c = await setup(10);
  const unhandled: unknown[] = [];
  const onUnhandled = (reason: unknown) => unhandled.push(reason);
  process.on('unhandledRejection', onUnhandled);
  try {
    // C1：开趟等待锁期间订单被并发结单 short_closed → 409 PLAN_CLOSED、零写入。
    const c1 = await addOrder(c, 10, 'P51-F18-C1');
    const p1 = `/outbound/${c1.id}`;
    const inv1 = await inventoryFingerprint(c.db);
    const before1 = await guardCounts(c.db, c1.id);
    const startedWhilePending = await settleWhilePending(c, c1.id, () =>
      c.send(`${p1}/trips`, { ...versions(c1), vehicleNo: 'P51-F18-C1A' }).then((response) => ({
        status: response.status,
        body: response.body,
      })),
    );
    assert.equal(startedWhilePending.status, 409, JSON.stringify(startedWhilePending.body));
    assert.equal(startedWhilePending.body.code, 'PLAN_CLOSED');
    assert.deepEqual(await guardCounts(c.db, c1.id), before1, '并发结单后开趟不落趟/审计/幂等命令');
    assert.deepEqual(await inventoryFingerprint(c.db), inv1);
    assert.equal(
      (await c.db.get('SELECT status FROM outbound_orders WHERE id=?', [c1.id]))?.status,
      'short_closed',
    );

    // C2：保存草稿等待锁期间订单被并发结单 → 409 PLAN_CLOSED、零草稿写入。
    const c2 = await addOrder(c, 10, 'P51-F18-C2');
    const p2 = `/outbound/${c2.id}`;
    const started2 = tripListSchema.parse((await c.send(`${p2}/trips`, { ...versions(c2) }).expect(200)).body.data);
    const trip2Id = started2.current!.id;
    const inv2 = await inventoryFingerprint(c.db);
    const before2 = await guardCounts(c.db, c2.id);
    const draftWhilePending = await settleWhilePending(c, c2.id, () =>
      c.send(
        `${p2}/trips/${trip2Id}`,
        {
          ...versions(started2),
          status: 'loading',
          lines: [
            {
              lineId: c2.lines[0]!.id,
              disposition: 'not_shipped',
              actualPackages: 0,
              actualWeightGrams: 0,
            },
          ],
        },
        'patch',
      ).then((response) => ({ status: response.status, body: response.body })),
    );
    assert.equal(draftWhilePending.status, 409, JSON.stringify(draftWhilePending.body));
    assert.equal(draftWhilePending.body.code, 'PLAN_CLOSED');
    assert.deepEqual(await guardCounts(c.db, c2.id), before2, '并发结单后保存草稿零写入');
    assert.deepEqual(await inventoryFingerprint(c.db), inv2);
    assert.equal(
      (await c.db.get('SELECT status FROM outbound_trips WHERE id=?', [trip2Id]))?.status,
      'loading',
    );

    // C3：换车等待锁期间订单被并发结单 → 409 PLAN_CLOSED、不取消旧趟/不建新趟/不改车号。
    const c3 = await addOrder(c, 10, 'P51-F18-C3');
    const p3 = `/outbound/${c3.id}`;
    const started3 = tripListSchema.parse((await c.send(`${p3}/trips`, { ...versions(c3) }).expect(200)).body.data);
    const trip3Id = started3.current!.id;
    const inv3 = await inventoryFingerprint(c.db);
    const before3 = await guardCounts(c.db, c3.id);
    const vehicleWhilePending = await settleWhilePending(c, c3.id, () =>
      c.send(`${p3}/trips/${trip3Id}/vehicle`, {
        ...versions(started3),
        vehicleNo: 'P51-F18-C3B',
        reason: 'F18 并发结单换车应拒绝',
      }).then((response) => ({ status: response.status, body: response.body })),
    );
    assert.equal(vehicleWhilePending.status, 409, JSON.stringify(vehicleWhilePending.body));
    assert.equal(vehicleWhilePending.body.code, 'PLAN_CLOSED');
    assert.deepEqual(await guardCounts(c.db, c3.id), before3, '并发结单后换车不新增/取消趟、不写换车历史/审计/幂等命令');
    assert.deepEqual(await inventoryFingerprint(c.db), inv3);
    const c3Order = await c.db.get('SELECT vehicle_no AS vehicleNo FROM outbound_orders WHERE id=?', [c3.id]);
    assert.equal(c3Order?.vehicleNo, 'P51-F18-C3');
    assert.equal(
      (await c.db.get('SELECT status FROM outbound_trips WHERE id=?', [trip3Id]))?.status,
      'loading',
    );

    // 对照：未并发结单的有效订单正常开趟→保存草稿→换车。
    const ok = await addOrder(c, 10, 'P51-F18-OK');
    const pOk = `/outbound/${ok.id}`;
    const startedOk = tripListSchema.parse((await c.send(`${pOk}/trips`, { ...versions(ok) }).expect(200)).body.data);
    assert.equal(startedOk.current?.tripNo, 1);
    const tripOkId = startedOk.current!.id;
    // 空车换车：有效订单正常换车生成第 2 趟。
    const changedOk = await c
      .send(`${pOk}/trips/${tripOkId}/vehicle`, {
        ...versions(startedOk),
        vehicleNo: 'P51-F18-OK2',
        reason: 'F18 有效订单换车',
      })
      .expect(200);
    const changedTrip = tripDetailSchema.parse(changedOk.body.data);
    assert.equal(changedTrip.tripNo, 2);
    assert.notEqual(changedTrip.id, tripOkId);
    assert.equal(changedTrip.vehicleNo, 'P51-F18-OK2');
    // 换车后新趟正常保存草稿（已有装车记录的趟不能再换车）。
    const okNow = await freshOrder(c, ok.id);
    const savedOk = await c
      .send(
        `${pOk}/trips/${changedTrip.id}`,
        {
          ...versions(okNow),
          status: 'loading',
          lines: [
            {
              lineId: ok.lines[0]!.id,
              disposition: 'shipped',
              actualPackages: 1,
              actualWeightGrams: 300000,
            },
          ],
        },
        'patch',
      )
      .expect(200);
    assert.equal(tripDetailSchema.parse(savedOk.body.data).lines[0]?.disposition, 'shipped');
    assert.deepEqual(unhandled, [], '并发结单拒绝均由 await 转为既有业务错误，无未处理 Promise');
    console.log('R1_F18_CONCURRENT start=409/PLAN_CLOSED draft=409/PLAN_CLOSED vehicle=409/PLAN_CLOSED zero_write=ok valid_order=ok unhandled=0');
  } finally {
    process.off('unhandledRejection', onUnhandled);
    await c.dispose();
  }
});
