import { test } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { detailSchema, shipmentListSchema, tripDetailSchema, tripListSchema } from '@wms/contracts';
import { fixture, actor } from './fixture.ts';
import { ensureActiveTripForOrder } from '../src/features/trips/policy.ts';
import type { Database } from '../src/db/mysql.ts';

async function setup(through?: string) {
  const c = await fixture(through);
  await c.db.run(
    "UPDATE stock_aggregate SET packages=200,weight_tonnes='60.0000' WHERE product_code='ACR-032'",
  );
  const web = request.agent(c.app);
  await web
    .post('/api/v1/auth/login')
    .send({ username: 'owner', password: 'test-only-password', channel: 'web' })
    .expect(200);
  const send = (path: string, input: object, method: 'post' | 'patch' = 'post', key = randomUUID()) => {
    // 064：有实际柜号确认必须先选柜型；旧 P21 柜号回归只关注柜号本身，统一显式补大柜。
    const body = method === 'post' && /\/confirm$/.test(path) && input && !('containerType' in input)
      ? { ...input, containerType: 'large' } : input;
    return web[method](`/api/v1${path}`).set('Origin', 'http://127.0.0.1:5173').set('Idempotency-Key', key).send(body);
  };
  const create = async (planContainerNo?: string, plannedPackages = 20) => {
    const created = await send('/outbound', {
      customerCode: 'DEMO-CUST-1',
      ownerCode: 'DEMO-SUPPLIER',
      warehouseCode: 'DEMO-WH',
      vehicleNo: 'P21-TRUCK',
      ...(planContainerNo === undefined ? {} : { containerNo: planContainerNo }),
      lines: [{ productCode: 'ACR-032', plannedPackages, plannedWeightGrams: plannedPackages * 300000 }],
    }).expect(200);
    return detailSchema.parse(created.body.data);
  };
  const order = (id: string) =>
    web.get(`/api/v1/outbound/${id}`).expect(200).then((r) => detailSchema.parse(r.body.data));
  return { ...c, web, send, create, order };
}

const versions = (order: { revision: number; digest: string }) => ({
  revision: order.revision,
  digest: order.digest,
});

async function inventory(db: Database) {
  return {
    stock: await db.all(
      'SELECT warehouse_code,owner_code,product_code,packages,weight_tonnes FROM stock_aggregate ORDER BY warehouse_code,owner_code,product_code',
    ),
    journal: await db.get(
      'SELECT COUNT(*) AS rows_,COALESCE(SUM(packages_delta),0) AS packages,COALESCE(SUM(tonnes_delta),0) AS tonnes FROM stock_journal',
    ),
  };
}

test('P21 多趟柜号：首趟带入计划/后续默认空/PATCH 仅柜号/确认只写本趟/清空不补回', async () => {
  const c = await setup();
  try {
    const order = await c.create('  C1  ');
    assert.equal(order.containerNo, 'C1');
    const first = tripListSchema.parse(
      (await c.send(`/outbound/${order.id}/trips`, versions(order)).expect(200)).body.data,
    );
    assert.equal(first.containerReady, true);
    assert.equal(first.current?.containerNo, 'C1');
    const trip1 = first.current!.id;
    // PATCH 仅柜号（lines 缺省）：trim 保存、状态/草稿行保持不变；空/null 清空。
    const trimmed = tripDetailSchema.parse(
      (
        await c
          .send(`/outbound/${order.id}/trips/${trip1}`, { ...versions(first), containerNo: '  C2  ' }, 'patch')
          .expect(200)
      ).body.data,
    );
    assert.equal(trimmed.containerNo, 'C2');
    assert.equal(trimmed.status, 'loading');
    assert.equal(trimmed.lines.length, 0);
    for (const cleared of [null, '', '   ']) {
      const res = await c
        .send(`/outbound/${order.id}/trips/${trip1}`, { ...versions(first), containerNo: cleared }, 'patch')
        .expect(200);
      assert.equal(res.body.data.containerNo, null);
    }
    await c
      .send(`/outbound/${order.id}/trips/${trip1}`, { ...versions(first), containerNo: 'C2' }, 'patch')
      .expect(200);
    // 空保存 / status 不随 lines 均 422。
    await c.send(`/outbound/${order.id}/trips/${trip1}`, { ...versions(first) }, 'patch').expect(422);
    await c
      .send(`/outbound/${order.id}/trips/${trip1}`, { ...versions(first), status: 'loading' }, 'patch')
      .expect(422);
    // 确认：只写本次趟；审计 tripContainerNo；发货记录返回该趟柜号。
    const detail = await c.order(order.id);
    await c
      .send(`/outbound/${order.id}/confirm`, {
        ...versions(first),
        tripId: trip1,
        containerNo: ' C4 ',
        lines: [{ lineId: detail.lines[0]!.id, actualPackages: 5, actualWeightGrams: 1500000 }],
      })
      .expect(200);
    const trips1 = tripListSchema.parse((await c.web.get(`/api/v1/outbound/${order.id}/trips`).expect(200)).body.data);
    assert.equal(trips1.items[0]?.containerNo, 'C4');
    assert.equal(trips1.items[0]?.status, 'confirmed');
    const shipments = shipmentListSchema.parse(
      (await c.web.get(`/api/v1/outbound/${order.id}/shipments`).expect(200)).body.data,
    );
    assert.equal(shipments.containerReady, true);
    assert.equal(shipments.items[0]?.containerNo, 'C4');
    assert.equal(shipments.items[0]?.vehicleNo, 'P21-TRUCK');
    const audit = await c.db.get(
      "SELECT after_json FROM operation_log WHERE target_id=? AND action='outbound.confirm' ORDER BY id DESC LIMIT 1",
      [order.id],
    );
    const after = JSON.parse(String(audit?.after_json));
    assert.equal(after.tripContainerNo, 'C4');
    assert.equal(after.containerNo, 'C1'); // 计划柜号不被覆盖
    // 后续趟默认空；确认未传 containerNo 保持该趟当前值。
    const beforeSecond = await c.order(order.id);
    const second = tripListSchema.parse(
      (
        await c
          .send(`/outbound/${order.id}/trips`, { ...versions(beforeSecond), vehicleNo: 'P21-TRUCK-2' })
          .expect(200)
      ).body.data,
    );
    assert.equal(second.current?.containerNo, null);
    const trip2 = second.current!.id;
    await c
      .send(`/outbound/${order.id}/trips/${trip2}`, { ...versions(second), containerNo: 'C5' }, 'patch')
      .expect(200);
    const beforeSecondConfirm = await c.order(order.id);
    await c
      .send(`/outbound/${order.id}/confirm`, {
        ...versions(second),
        tripId: trip2,
        lines: [{ lineId: detail.lines[0]!.id, actualPackages: 5, actualWeightGrams: 1500000 }],
      })
      .expect(200);
    const trips2 = tripListSchema.parse((await c.web.get(`/api/v1/outbound/${order.id}/trips`).expect(200)).body.data);
    assert.deepEqual(
      trips2.items.map((trip) => [trip.tripNo, trip.status, trip.containerNo]),
      [
        [1, 'confirmed', 'C4'],
        [2, 'confirmed', 'C5'],
      ],
    );
    assert.ok(beforeSecondConfirm.revision > 0);
    // 显式 null 清空当前趟，不用计划柜号补回。
    const beforeThird = await c.order(order.id);
    const third = tripListSchema.parse(
      (await c.send(`/outbound/${order.id}/trips`, versions(beforeThird)).expect(200)).body.data,
    );
    assert.equal(third.current?.containerNo, null);
    await c
      .send(`/outbound/${order.id}/trips/${third.current!.id}`, { ...versions(third), containerNo: 'C6' }, 'patch')
      .expect(200);
    const thirdConfirm = await c
      .send(`/outbound/${order.id}/confirm`, {
        ...versions(third),
        tripId: third.current!.id,
        containerNo: null,
        lines: [{ lineId: detail.lines[0]!.id, actualPackages: 5, actualWeightGrams: 1500000 }],
      })
      .expect(200);
    assert.equal(thirdConfirm.status, 200);
    const trips3 = tripListSchema.parse((await c.web.get(`/api/v1/outbound/${order.id}/trips`).expect(200)).body.data);
    assert.equal(trips3.items[2]?.containerNo, null);
    assert.equal(trips3.items[0]?.containerNo, 'C4');
    assert.equal(trips3.items[1]?.containerNo, 'C5');
    console.log('P21_TripDefaults first=C1 patch_only=ok confirm_only_this_trip=ok clear=null audit=tripContainerNo subsequent=null');
  } finally {
    await c.dispose();
  }
});

test('P21 首趟清空后确认不补计划值；lines+containerNo 同传保持四态/状态逻辑', async () => {
  const c = await setup();
  try {
    const order = await c.create('PLAN-KEEP-OUT');
    const started = tripListSchema.parse(
      (await c.send(`/outbound/${order.id}/trips`, versions(order)).expect(200)).body.data,
    );
    assert.equal(started.current?.containerNo, 'PLAN-KEEP-OUT');
    const tripId = started.current!.id;
    // 清空当前趟柜号后再确认（未传 containerNo）：保持空，不回填计划。
    await c
      .send(`/outbound/${order.id}/trips/${tripId}`, { ...versions(started), containerNo: '' }, 'patch')
      .expect(200);
    const detail = await c.order(order.id);
    await c
      .send(`/outbound/${order.id}/confirm`, {
        ...versions(started),
        tripId,
        lines: [{ lineId: detail.lines[0]!.id, actualPackages: 5, actualWeightGrams: 1500000 }],
      })
      .expect(200);
    const trips = tripListSchema.parse((await c.web.get(`/api/v1/outbound/${order.id}/trips`).expect(200)).body.data);
    assert.equal(trips.items[0]?.containerNo, null);
    // lines + containerNo 同传；weight_pending 状态逻辑保持；确认时车号不一致仍 409 且不写柜号。
    const before = await c.order(order.id);
    const second = tripListSchema.parse(
      (
        await c
          .send(`/outbound/${order.id}/trips`, { ...versions(before), vehicleNo: 'P21-TRUCK-9' })
          .expect(200)
      ).body.data,
    );
    const trip2 = second.current!.id;
    const saved = tripDetailSchema.parse(
      (
        await c
          .send(
            `/outbound/${order.id}/trips/${trip2}`,
            {
              ...versions(second),
              containerNo: 'C-LINES',
              status: 'weight_pending',
              lines: [
                {
                  lineId: detail.lines[0]!.id,
                  disposition: 'weight_pending',
                  actualPackages: 2,
                  actualWeightGrams: null,
                },
              ],
            },
            'patch',
          )
          .expect(200)
      ).body.data,
    );
    assert.equal(saved.status, 'weight_pending');
    assert.equal(saved.containerNo, 'C-LINES');
    assert.equal(saved.lines[0]?.disposition, 'weight_pending');
    const mismatch = await c.send(`/outbound/${order.id}/confirm`, {
      ...versions(second),
      tripId: trip2,
      vehicleNo: 'OTHER-TRUCK',
      containerNo: 'C-MISMATCH',
      lines: [{ lineId: detail.lines[0]!.id, actualPackages: 2, actualWeightGrams: 600000 }],
    });
    assert.equal(mismatch.status, 409);
    assert.equal(mismatch.body.code, 'TRIP_VEHICLE_MISMATCH');
    const still = tripDetailSchema.parse(
      (await c.web.get(`/api/v1/outbound/${order.id}/trips/${trip2}`).expect(200)).body.data,
    );
    assert.equal(still.containerNo, 'C-LINES');
    assert.equal(still.status, 'weight_pending');
    console.log('P21_TripClear first_plan_not_restored=ok lines_container=ok weight_pending=ok vehicle_mismatch_zero_write=ok');
  } finally {
    await c.dispose();
  }
});

test('P21 已确认/已取消趟不可改柜号：PATCH 409 TRIP_NOT_OPEN、零写入；未知字段/空 lines 422', async () => {
  const c = await setup();
  try {
    const order = await c.create('C0');
    const first = tripListSchema.parse(
      (await c.send(`/outbound/${order.id}/trips`, versions(order)).expect(200)).body.data,
    );
    const trip1 = first.current!.id;
    await c
      .send(`/outbound/${order.id}/trips/${trip1}`, { ...versions(first), containerNo: 'C1' }, 'patch')
      .expect(200);
    // 非法输入：未知字段、空 lines、超长柜号（65）。
    await c
      .send(`/outbound/${order.id}/trips/${trip1}`, { ...versions(first), containerNo: 'C1', extra: 1 }, 'patch')
      .expect(422);
    await c.send(`/outbound/${order.id}/trips/${trip1}`, { ...versions(first), lines: [] }, 'patch').expect(422);
    await c
      .send(`/outbound/${order.id}/trips/${trip1}`, { ...versions(first), containerNo: 'X'.repeat(65) }, 'patch')
      .expect(422);
    const detail = await c.order(order.id);
    await c
      .send(`/outbound/${order.id}/confirm`, {
        ...versions(first),
        tripId: trip1,
        lines: [{ lineId: detail.lines[0]!.id, actualPackages: 5, actualWeightGrams: 1500000 }],
      })
      .expect(200);
    const afterConfirm = await c.order(order.id);
    const closed = await c
      .send(`/outbound/${order.id}/trips/${trip1}`, { ...versions(afterConfirm), containerNo: 'C-CHANGED' }, 'patch')
      .expect(409);
    assert.equal(closed.body.code, 'TRIP_NOT_OPEN');
    const row = await c.db.get('SELECT status,container_no FROM outbound_trips WHERE id=?', [trip1]);
    assert.deepEqual(row, { status: 'confirmed', container_no: 'C1' });
    // 取消趟同样不可改。
    const beforeSecond = await c.order(order.id);
    const second = tripListSchema.parse(
      (await c.send(`/outbound/${order.id}/trips`, versions(beforeSecond)).expect(200)).body.data,
    );
    assert.equal(second.current?.containerNo, null);
    const trip2 = second.current!.id;
    await c
      .send(`/outbound/${order.id}/trips/${trip2}`, { ...versions(second), containerNo: 'C2' }, 'patch')
      .expect(200);
    await c
      .send(`/outbound/${order.id}/trips/${trip2}/cancel`, { ...versions(second), reason: '空车取消' })
      .expect(200);
    const cancelledEdit = await c
      .send(`/outbound/${order.id}/trips/${trip2}`, { ...versions(second), containerNo: 'C3' }, 'patch')
      .expect(409);
    assert.equal(cancelledEdit.body.code, 'TRIP_NOT_OPEN');
    const cancelledRow = await c.db.get('SELECT status,container_no FROM outbound_trips WHERE id=?', [trip2]);
    assert.deepEqual(cancelledRow, { status: 'cancelled', container_no: 'C2' });
    console.log('P21_ClosedImmutable confirmed_409=ok cancelled_409=ok zero_write=ok schema_422=ok');
  } finally {
    await c.dispose();
  }
});

test('P21 换车：旧趟保留原柜号/新趟默认空或填新值；同车号协议（未携带 200 unchanged / 携带任一 containerNo 422）', async () => {
  const c = await setup();
  try {
    const order = await c.create('PLAN-V');
    const first = tripListSchema.parse(
      (await c.send(`/outbound/${order.id}/trips`, versions(order)).expect(200)).body.data,
    );
    const trip1 = first.current!.id;
    await c
      .send(`/outbound/${order.id}/trips/${trip1}`, { ...versions(first), containerNo: 'C-OLD' }, 'patch')
      .expect(200);
    // 不同车号、未传柜号：旧趟保留 C-OLD（cancelled），新趟 null。
    const changed = tripDetailSchema.parse(
      (
        await c
          .send(`/outbound/${order.id}/trips/${trip1}/vehicle`, {
            ...versions(first),
            vehicleNo: 'P21-V2',
            reason: '换车',
          })
          .expect(200)
      ).body.data,
    );
    assert.equal(changed.tripNo, 2);
    assert.equal(changed.containerNo, null);
    const oldRow = await c.db.get('SELECT status,vehicle_no,container_no FROM outbound_trips WHERE id=?', [trip1]);
    assert.deepEqual(oldRow, { status: 'cancelled', vehicle_no: 'P21-TRUCK', container_no: 'C-OLD' });
    const history = await c.db.get('SELECT old_vehicle_no,new_vehicle_no FROM outbound_trip_vehicle_changes');
    assert.deepEqual(history, { old_vehicle_no: 'P21-TRUCK', new_vehicle_no: 'P21-V2' });
    const v2 = await c.order(order.id);
    // 同车号：未携带 containerNo → 200 unchanged（不建新趟、不写）。
    const countBefore = Number((await c.db.get('SELECT COUNT(*) AS n FROM outbound_trips'))?.n);
    const unchanged = tripDetailSchema.parse(
      (
        await c
          .send(`/outbound/${order.id}/trips/${changed.id}/vehicle`, {
            ...versions(v2),
            vehicleNo: 'P21-V2',
          })
          .expect(200)
      ).body.data,
    );
    assert.equal(unchanged.id, changed.id);
    assert.equal(unchanged.containerNo, null);
    assert.equal(Number((await c.db.get('SELECT COUNT(*) AS n FROM outbound_trips'))?.n), countBefore);
    // 同车号 + 任一显式 containerNo（非空/null/空串）→ 422 TRIP_VEHICLE_UNCHANGED，零写入。
    for (const containerNo of ['C-X', null, '']) {
      const res = await c.send(`/outbound/${order.id}/trips/${changed.id}/vehicle`, {
        ...versions(v2),
        vehicleNo: 'P21-V2',
        containerNo,
      });
      assert.equal(res.status, 422, JSON.stringify(res.body));
      assert.equal(res.body.code, 'TRIP_VEHICLE_UNCHANGED');
    }
    assert.equal(Number((await c.db.get('SELECT COUNT(*) AS n FROM outbound_trips'))?.n), countBefore);
    assert.deepEqual(
      await c.db.get('SELECT status,vehicle_no,container_no FROM outbound_trips WHERE id=?', [changed.id]),
      { status: 'loading', vehicle_no: 'P21-V2', container_no: null },
    );
    // 不同车号 + 新柜号 → 新趟写入新值；审计 oldContainerNo/containerNo。
    const third = tripDetailSchema.parse(
      (
        await c
          .send(`/outbound/${order.id}/trips/${changed.id}/vehicle`, {
            ...versions(v2),
            vehicleNo: 'P21-V3',
            containerNo: '  C-NEW  ',
            reason: '再换',
          })
          .expect(200)
      ).body.data,
    );
    assert.equal(third.tripNo, 3);
    assert.equal(third.containerNo, 'C-NEW');
    const audit = await c.db.get(
      "SELECT before_json,after_json FROM operation_log WHERE target_id=? AND action='outbound.trip.vehicle-change' ORDER BY id DESC LIMIT 1",
      [order.id],
    );
    const auditBefore = JSON.parse(String(audit?.before_json));
    const auditAfter = JSON.parse(String(audit?.after_json));
    assert.equal(auditBefore.oldContainerNo, null);
    assert.equal(auditAfter.containerNo, 'C-NEW');
    console.log('P21_Vehicle old_kept=C-OLD new_default=null same_noarg=unchanged same_arg=422 new_filled=C-NEW audit=ok');
  } finally {
    await c.dispose();
  }
});

test('P21 首趟默认覆盖所有创建路径（显式/ensureActiveTripForOrder/确认自动）；旧库 060 不套计划默认且仅显式非空 409', async () => {
  const c = await setup();
  try {
    // 显式开趟：已在其他用例覆盖；这里覆盖 ensureActiveTripForOrder（扫码/工作清单路径）与确认自动开趟。
    const orderA = await c.create('C-A');
    const implicit = await ensureActiveTripForOrder(c.db, orderA.id, actor);
    assert.equal(implicit.tripNo, 1);
    assert.equal(implicit.containerNo, 'C-A');
    const orderB = await c.create('C-B');
    await c
      .send(`/outbound/${orderB.id}/confirm`, {
        ...versions(orderB),
        lines: [{ lineId: orderB.lines[0]!.id, actualPackages: 5, actualWeightGrams: 1500000 }],
      })
      .expect(200);
    const tripsB = tripListSchema.parse((await c.web.get(`/api/v1/outbound/${orderB.id}/trips`).expect(200)).body.data);
    assert.equal(tripsB.items[0]?.containerNo, 'C-B');
    assert.equal(tripsB.items[0]?.status, 'confirmed');
  } finally {
    await c.dispose();
  }

  const old = await setup('060_display_scheme');
  try {
    const order = await old.create('PLAN-OLD');
    // 未传柜号：旧库不套计划默认；不 409；NULL。
    const started = tripListSchema.parse(
      (await old.send(`/outbound/${order.id}/trips`, versions(order)).expect(200)).body.data,
    );
    assert.equal(started.containerReady, false);
    assert.equal(started.current?.containerNo, null);
    const tripId = started.current!.id;
    // 旧库 + 显式非空：PATCH/换车同车号/确认均 409 SCHEMA_NOT_MIGRATED，零写入。
    const patch = await old
      .send(`/outbound/${order.id}/trips/${tripId}`, { ...versions(started), containerNo: 'OLD-X' }, 'patch')
      .expect(409);
    assert.equal(patch.body.code, 'SCHEMA_NOT_MIGRATED');
    const sameVehicle = await old
      .send(`/outbound/${order.id}/trips/${tripId}/vehicle`, {
        ...versions(started),
        vehicleNo: 'P21-TRUCK',
        containerNo: 'OLD-X',
      })
      .expect(409);
    assert.equal(sameVehicle.body.code, 'SCHEMA_NOT_MIGRATED');
    const sameVehicleNull = await old
      .send(`/outbound/${order.id}/trips/${tripId}/vehicle`, {
        ...versions(started),
        vehicleNo: 'P21-TRUCK',
        containerNo: null,
      })
      .expect(422);
    assert.equal(sameVehicleNull.body.code, 'TRIP_VEHICLE_UNCHANGED');
    await old
      .send(`/outbound/${order.id}/trips/${tripId}/vehicle`, {
        ...versions(started),
        vehicleNo: 'P21-TRUCK',
      })
      .expect(200);
    // PATCH 空/null 在旧库成功（无列引用）。
    await old
      .send(`/outbound/${order.id}/trips/${tripId}`, { ...versions(started), containerNo: null }, 'patch')
      .expect(200);
    const detail = await old.order(order.id);
    const confirmFail = await old
      .send(`/outbound/${order.id}/confirm`, {
        ...versions(started),
        tripId,
        containerNo: 'OLD-X',
        lines: [{ lineId: detail.lines[0]!.id, actualPackages: 5, actualWeightGrams: 1500000 }],
      })
      .expect(409);
    assert.equal(confirmFail.body.code, 'SCHEMA_NOT_MIGRATED');
    assert.equal(Number((await old.db.get('SELECT COUNT(*) AS n FROM outbound_shipments'))?.n), 0);
    assert.equal(await old.db.get("SHOW COLUMNS FROM outbound_trips LIKE 'container_no'"), undefined);
    assert.equal(
      (await old.db.get('SELECT status FROM outbound_trips WHERE id=?', [tripId]))?.status,
      'loading',
    );
    const confirmNull = await old
      .send(`/outbound/${order.id}/confirm`, {
        ...versions(started),
        tripId,
        containerNo: null,
        lines: [{ lineId: detail.lines[0]!.id, actualPackages: 5, actualWeightGrams: 1500000 }],
      })
      .expect(200);
    assert.equal(confirmNull.status, 200);
    const shipments = shipmentListSchema.parse(
      (await old.web.get(`/api/v1/outbound/${order.id}/shipments`).expect(200)).body.data,
    );
    assert.equal(shipments.containerReady, false);
    assert.equal(shipments.items[0]?.containerNo, null);
    // 不同车号 + 非空：先 409（零写入，无新趟）；未传：新趟 null。
    const beforeSecond = await old.order(order.id);
    const startsBefore = Number((await old.db.get('SELECT COUNT(*) AS n FROM outbound_trips'))?.n);
    const failNew = await old
      .send(`/outbound/${order.id}/trips`, { ...versions(beforeSecond), containerNo: 'OLD-Y' })
      .expect(409);
    assert.equal(failNew.body.code, 'SCHEMA_NOT_MIGRATED');
    assert.equal(Number((await old.db.get('SELECT COUNT(*) AS n FROM outbound_trips'))?.n), startsBefore);
    const second = tripListSchema.parse(
      (
        await old
          .send(`/outbound/${order.id}/trips`, { ...versions(beforeSecond), vehicleNo: 'P21-TRUCK-2' })
          .expect(200)
      ).body.data,
    );
    assert.equal(second.current?.containerNo, null);
    // 旧库换车不同车号 + 非空柜号：先 409（零写入）；未携带 → 新趟 null。
    const tripCountBefore = Number((await old.db.get('SELECT COUNT(*) AS n FROM outbound_trips'))?.n);
    const vehicleFail = await old
      .send(`/outbound/${order.id}/trips/${second.current!.id}/vehicle`, {
        ...versions(second),
        vehicleNo: 'P21-TRUCK-3',
        containerNo: 'OLD-Z',
      })
      .expect(409);
    assert.equal(vehicleFail.body.code, 'SCHEMA_NOT_MIGRATED');
    assert.equal(Number((await old.db.get('SELECT COUNT(*) AS n FROM outbound_trips'))?.n), tripCountBefore);
    const vehicleOk = tripDetailSchema.parse(
      (
        await old
          .send(`/outbound/${order.id}/trips/${second.current!.id}/vehicle`, {
            ...versions(second),
            vehicleNo: 'P21-TRUCK-3',
          })
          .expect(200)
      ).body.data,
    );
    assert.equal(vehicleOk.containerNo, null);
    // 隐式开趟（扫码/工作清单/确认自动路径）在旧库同样不套计划默认。
    const implicitOld = await old.create('OTHER-PLAN-2');
    const implicitTrip = await ensureActiveTripForOrder(old.db, implicitOld.id, actor);
    assert.equal(implicitTrip.containerNo, null);
    // 列表：trips 含旧趟（containerNo null）；有有效趟但无柜号 → 摘要 `—`；keyword/containerNo 只匹配计划柜号。
    const list = await old.web.get('/api/v1/web/lists/outbound').query({ keyword: order.orderNo }).expect(200);
    assert.equal(list.body.data.items.length, 1);
    const row = list.body.data.items[0];
    assert.equal(row.trips.length, 3);
    assert.ok(row.trips.every((trip: { containerNo: string | null }) => trip.containerNo === null));
    assert.equal(row.tripContainerSummary, '—');
    assert.equal(row.tripVehicleSummary, 'P21-TRUCK 等2辆');
    const planHit = await old.web
      .get('/api/v1/web/lists/outbound')
      .query({ containerNo: 'PLAN-OLD' })
      .expect(200);
    assert.equal(planHit.body.data.items.length, 1);
    const tripMiss = await old.web
      .get('/api/v1/web/lists/outbound')
      .query({ containerNo: 'OLD-Y' })
      .expect(200);
    assert.equal(tripMiss.body.data.items.length, 0);
    console.log('P21_Old060 implicit_default=off first_null=ok patch_null=ok same_vehicle_409_priority=ok confirm_409=ok list=degraded search_plan_only=ok');
  } finally {
    await old.dispose();
  }
});

test('P21 柜号不参与库存：同数据带/不带柜号的开趟/换车/确认前后库存与流水一致', async () => {
  const c = await setup();
  try {
    const before = await inventory(c.db);
    const order = await c.create('INV-C');
    const started = tripListSchema.parse(
      (await c.send(`/outbound/${order.id}/trips`, { ...versions(order), containerNo: 'INV-1' }).expect(200)).body
        .data,
    );
    await c
      .send(`/outbound/${order.id}/trips/${started.current!.id}`, {
        ...versions(started),
        containerNo: 'INV-2',
      }, 'patch')
      .expect(200);
    const afterTrips = await inventory(c.db);
    assert.deepEqual(afterTrips, before);
    const detail = await c.order(order.id);
    await c
      .send(`/outbound/${order.id}/confirm`, {
        ...versions(started),
        tripId: started.current!.id,
        containerNo: 'INV-3',
        lines: [{ lineId: detail.lines[0]!.id, actualPackages: 5, actualWeightGrams: 1500000 }],
      })
      .expect(200);
    // 确认本身的库存效果与无柜号确认一致（仅 stock_journal 1 行、包/吨扣减一次；不因柜号多写）。
    const afterConfirm = await inventory(c.db);
    assert.equal(
      Number(afterConfirm.journal?.rows_) - Number(before.journal?.rows_),
      1,
    );
    assert.equal(
      Number(afterConfirm.journal?.packages) - Number(before.journal?.packages),
      -5,
    );
    assert.equal(
      Number(afterConfirm.journal?.tonnes) - Number(before.journal?.tonnes),
      -1.5,
    );
    console.log('P21_NoInventory trip_writes=0 confirm_journal_rows=1 delta=-5packages/-1.5t');
  } finally {
    await c.dispose();
  }
});

test('P21 计划柜号编辑：/outbound/:id/plan 空串归一 null，不修改任何已创建趟次柜号', async () => {
  const c = await setup();
  try {
    const order = await c.create('PLAN-P1');
    const started = tripListSchema.parse(
      (await c.send(`/outbound/${order.id}/trips`, versions(order)).expect(200)).body.data,
    );
    assert.equal(started.current?.containerNo, 'PLAN-P1');
    const res = await c
      .send(
        `/outbound/${order.id}/plan`,
        { ...versions(order), plan: { containerNo: '   ' } },
        'patch',
      )
      .expect(200);
    const after = detailSchema.parse(res.body.data);
    assert.equal(after.containerNo, null);
    const trip = tripDetailSchema.parse(
      (await c.web.get(`/api/v1/outbound/${order.id}/trips/${started.current!.id}`).expect(200)).body.data,
    );
    assert.equal(trip.containerNo, 'PLAN-P1');
    console.log('P21_PlanEdit empty_to_null=ok trip_container_untouched=PLAN-P1');
  } finally {
    await c.dispose();
  }
});

test('P21 确认幂等：payloadFor 纳入 containerNo（同键同 body 重放；同键不同柜号 409 且不覆盖）', async () => {
  const c = await setup();
  try {
    const order = await c.create('PLAN-IDEM');
    const started = tripListSchema.parse(
      (await c.send(`/outbound/${order.id}/trips`, versions(order)).expect(200)).body.data,
    );
    const tripId = started.current!.id;
    const key = randomUUID();
    const body = {
      ...versions(started),
      tripId,
      containerNo: 'C-KEEP',
      lines: [{ lineId: order.lines[0]!.id, actualPackages: 5, actualWeightGrams: 1500000 }],
    };
    const first = await c.send(`/outbound/${order.id}/confirm`, body, 'post', key);
    assert.equal(first.status, 200, JSON.stringify(first.body));
    const replay = await c.send(`/outbound/${order.id}/confirm`, body, 'post', key);
    assert.equal(replay.status, 200);
    assert.equal(replay.body.data.shipmentId, first.body.data.shipmentId);
    assert.equal(
      Number((await c.db.get('SELECT COUNT(*) AS n FROM outbound_shipments'))?.n),
      1,
    );
    const conflict = await c.send(
      `/outbound/${order.id}/confirm`,
      { ...body, containerNo: 'C-OTHER' },
      'post',
      key,
    );
    assert.equal(conflict.status, 409);
    assert.equal(conflict.body.code, 'IDEMPOTENCY_CONFLICT');
    assert.equal(
      (await c.db.get('SELECT container_no FROM outbound_trips WHERE id=?', [tripId]))?.container_no,
      'C-KEEP',
    );
    console.log('P21_ConfirmIdempotency replay=200 same_shipment=ok different_container=409 no_overwrite=ok');
  } finally {
    await c.dispose();
  }
});
