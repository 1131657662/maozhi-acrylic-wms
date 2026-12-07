import { test } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import {
  detailSchema,
  pendingItemSchema,
  tripDetailSchema,
  tripListSchema,
  tripVehicleChangeListSchema,
} from '@wms/contracts';
import { fixture } from './fixture.ts';
import { addCatalogEntryForWrite } from './catalog-fixture.ts';
import type { Database } from '../src/db/mysql.ts';

async function addProduct006(db: Database) {
  const id = randomUUID();
  await db.run(
    `INSERT INTO master_products(id,code,name,active,created_at,updated_at,origin_kind,inventory_eligible,owner_code)
     VALUES(?, 'ACR-006', '腈纶 006 临时规格', 1, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3), 'legacy', 1, 'DEMO-SUPPLIER')`,
    [id],
  );
  await db.run(
    `INSERT INTO stock_aggregate(warehouse_code,owner_code,product_code,product_id,packages,weight_tonnes,source_del_flag)
     VALUES('DEMO-WH','DEMO-SUPPLIER','ACR-006',?,10,'3.0000',0)`,
    [id],
  );
  await addCatalogEntryForWrite(db, {
    barcode: 'NEW-006-1',
    sourceSpec: '合成 006',
    rawWeightKg: '300',
    tonnes: '0.3000',
    productCode: 'ACR-006',
  });
}

async function setup(lines = 2, through?: string) {
  const c = await fixture(through);
  await c.db.run("UPDATE stock_aggregate SET packages=200,weight_tonnes='60.0000' WHERE product_code='ACR-032'");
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
    vehicleNo: 'P51-FIX',
    lines: Array.from({ length: lines }, () => ({
      productCode: 'ACR-032',
      plannedPackages: 10,
      plannedWeightGrams: 3000000,
    })),
  }).expect(200);
  const order = detailSchema.parse(created.body.data);
  const current = async () =>
    detailSchema.parse((await web.get(`/api/v1/outbound/${order.id}`).expect(200)).body.data);
  return { ...c, web, send, order, current, path: `/outbound/${order.id}` };
}

const versions = (order: { revision: number; digest: string }) => ({
  revision: order.revision,
  digest: order.digest,
});

test('P5-1 修复#1：052 旧库扫码/带条码作业项走旧行为，不 500', async () => {
  const c = await setup(1, '052_p50_ledger_disposition');
  try {
    const scan = await c.send(`${c.path}/scan-records`, {
      barcode: 'DEMO-032-11',
      productCode: 'ACR-032',
      lineId: c.order.lines[0]!.id,
      source: 'scanner',
    });
    assert.equal(scan.status, 200, JSON.stringify(scan.body));
    const session = await c.send(`${c.path}/work-sessions`, { newAttempt: true }).expect(200);
    const item = await c.send(`${c.path}/work-sessions/${session.body.data.list.session.id}/items`, {
      lineId: c.order.lines[0]!.id,
      barcode: 'DEMO-032-12',
      pieceCount: 1,
      entryMethod: 'scan',
    });
    assert.equal(item.status, 200, JSON.stringify(item.body));
    console.log('P51_FIX_OLD scan=200 item=200');
  } finally {
    await c.dispose();
  }
});

test('P5-1 修复#2：PATCH plan 不能绕过已装/已结束守卫', async () => {
  const c = await setup(2);
  try {
    await c.send(`${c.path}/trips`, { ...versions(c.order) }).expect(200);
    const session = await c.send(`${c.path}/work-sessions`, { newAttempt: true }).expect(200);
    await c
      .send(`${c.path}/work-sessions/${session.body.data.list.session.id}/items`, {
        lineId: c.order.lines[0]!.id,
        barcode: null,
        unitWeightGrams: 300000,
        pieceCount: 5,
        entryMethod: 'manual',
      })
      .expect(200);
    const loaded = await c.current();
    const belowLoaded = await c.send(
      `${c.path}/plan`,
      {
        ...versions(loaded),
        plan: { lines: [{ id: loaded.lines[0]!.id, plannedPackages: 4, plannedWeightGrams: 1200000 }] },
      },
      'patch',
    );
    assert.equal(belowLoaded.status, 422);
    assert.equal(belowLoaded.body.code, 'PLAN_BELOW_LOADED');
    const ended = await c.send(`${c.path}/lines/${loaded.lines[1]!.id}/end-pending`, {
      ...versions(loaded),
      reason: '结束 B 行',
    });
    assert.equal(ended.status, 200, JSON.stringify(ended.body));
    const afterEnd = detailSchema.parse(ended.body.data.order);
    const closed = await c.send(
      `${c.path}/plan`,
      {
        ...versions(afterEnd),
        plan: { lines: [{ id: afterEnd.lines[1]!.id, plannedPackages: 12, plannedWeightGrams: 3600000 }] },
      },
      'patch',
    );
    assert.equal(closed.status, 409);
    assert.equal(closed.body.code, 'LINE_ALREADY_CLOSED');
    assert.equal((await c.db.get('SELECT planned_packages FROM outbound_lines WHERE id=?', [afterEnd.lines[1]!.id]))?.planned_packages, 10);
    console.log('P51_FIX_PATCH loaded=422 closed=409');
  } finally {
    await c.dispose();
  }
});

test('P5-1 修复#3：同货主同包跨单并发只一个有效归属', async () => {
  const c = await setup(1);
  try {
    const make = async (customerCode: string) => {
      const created = await c.send('/outbound', {
        customerCode,
        ownerCode: 'DEMO-SUPPLIER',
        warehouseCode: 'DEMO-WH',
        vehicleNo: 'P51-CONCURRENT',
        lines: [{ productCode: 'ACR-032', plannedPackages: 10, plannedWeightGrams: 3000000 }],
      });
      assert.equal(created.status, 200, JSON.stringify(created.body));
      return detailSchema.parse(created.body.data);
    };
    const a = await make('DEMO-CUST-1');
    const b = await make('DEMO-CUST-2');
    const sessionA = (await c.send(`/outbound/${a.id}/work-sessions`, { newAttempt: true }).expect(200)).body.data.list
      .session.id;
    const sessionB = (await c.send(`/outbound/${b.id}/work-sessions`, { newAttempt: true }).expect(200)).body.data.list
      .session.id;
    const add = (order: typeof a, sessionId: string, key: string) =>
      c.send(`/outbound/${order.id}/work-sessions/${sessionId}/items`, {
        lineId: order.lines[0]!.id,
        barcode: 'DEMO-032-11',
        pieceCount: 1,
        entryMethod: 'scan',
        clientKey: key,
      });
    const [ra, rb] = await Promise.all([add(a, sessionA, 'concurrent-a'), add(b, sessionB, 'concurrent-b')]);
    const statuses = [ra.status, rb.status].sort((x, y) => x - y);
    assert.deepEqual(statuses, [200, 409], `${JSON.stringify(ra.body)} ${JSON.stringify(rb.body)}`);
    assert.equal(
      Number(
        (
          await c.db.get(
            "SELECT COUNT(*) AS n FROM outbound_work_items WHERE barcode='DEMO-032-11' AND status='active'",
          )
        )?.n,
      ),
      1,
    );
    console.log('P51_FIX_CONCURRENT statuses=200/409 active_rows=1');
  } finally {
    await c.dispose();
  }
});

test('P5-1 修复#4：上一趟已归行 006 不阻塞下一趟结束该行', async () => {
  const c = await setup(1);
  try {
    await addProduct006(c.db);
    let order = c.order;
    const started = tripListSchema.parse(
      (await c.send(`${c.path}/trips`, { ...versions(order) }).expect(200)).body.data,
    );
    const trip1 = started.current!.id;
    const pending = await c.send(`${c.path}/trips/${trip1}/pending-items`, {
      productCode: 'ACR-006',
      barcode: 'NEW-006-1',
    });
    assert.equal(pending.status, 200, JSON.stringify(pending.body));
    const added = await c.send(`${c.path}/plan-changes`, {
      ...versions(order),
      reason: '追加 006',
      changes: [{ kind: 'add_line', productCode: 'ACR-006', plannedPackages: 5, plannedWeightGrams: 1500000 }],
    });
    assert.equal(added.status, 200, JSON.stringify(added.body));
    order = detailSchema.parse(added.body.data.order);
    const line006 = order.lines.find((line) => line.productCode === 'ACR-006')!;
    await c
      .send(`${c.path}/trips/${trip1}/pending-items/${pendingItemSchema.parse(pending.body.data).id}/assign`, {
        lineId: line006.id,
      })
      .expect(200);
    await c
      .send(`${c.path}/confirm`, {
        ...versions(order),
        tripId: trip1,
        lines: [
          { lineId: order.lines[0]!.id, lineDisposition: 'not_shipped', actualPackages: null, actualWeightGrams: null },
          { lineId: line006.id, actualPackages: 1, actualWeightGrams: 300000 },
        ],
      })
      .expect(200);
    const after = await c.current();
    await c.send(`${c.path}/trips`, { ...versions(after) }).expect(200);
    const ended = await c.send(`${c.path}/lines/${line006.id}/end-pending`, {
      ...versions(after),
      reason: '第二趟结束 006 余量',
    });
    assert.equal(ended.status, 200, JSON.stringify(ended.body));
    console.log('P51_FIX_STALE end_pending=200');
  } finally {
    await c.dispose();
  }
});

test('P5-1 修复#5：已结束行不得确认超计划实发', async () => {
  const c = await setup(2);
  try {
    const ended = await c.send(`${c.path}/lines/${c.order.lines[0]!.id}/end-pending`, {
      ...versions(c.order),
      reason: '结束 A 行',
    });
    assert.equal(ended.status, 200, JSON.stringify(ended.body));
    const order = detailSchema.parse(ended.body.data.order);
    const before = await c.db.all('SELECT product_code,packages,weight_tonnes FROM stock_aggregate ORDER BY product_code');
    const confirmed = await c.send(`${c.path}/confirm`, {
      ...versions(order),
      lines: [
        {
          lineId: order.lines[0]!.id,
          actualPackages: 5,
          actualWeightGrams: 1500000,
          overageReason: '结束行仍确认溢发',
        },
        { lineId: order.lines[1]!.id, lineDisposition: 'not_shipped', actualPackages: null, actualWeightGrams: null },
      ],
    });
    assert.equal(confirmed.status, 409);
    assert.equal(confirmed.body.code, 'LINE_ALREADY_CLOSED');
    assert.deepEqual(
      await c.db.all('SELECT product_code,packages,weight_tonnes FROM stock_aggregate ORDER BY product_code'),
      before,
    );
    assert.equal(Number((await c.db.get('SELECT COUNT(*) AS n FROM outbound_shipments'))?.n), 0);
    console.log('P51_FIX_CLOSED_CONFIRM status=409 stock_unchanged=true');
  } finally {
    await c.dispose();
  }
});

test('P5-1 修复#6：空车换车=原趟取消+新趟新车号+历史可读', async () => {
  const c = await setup(1);
  try {
    const started = tripListSchema.parse(
      (await c.send(`${c.path}/trips`, { ...versions(c.order) }).expect(200)).body.data,
    );
    const oldTrip = started.current!;
    const changed = await c.send(`${c.path}/trips/${oldTrip.id}/vehicle`, {
      ...versions(started),
      vehicleNo: 'P51-NEW',
      reason: '司机换车',
    });
    assert.equal(changed.status, 200, JSON.stringify(changed.body));
    const current = tripDetailSchema.parse(changed.body.data);
    assert.notEqual(current.id, oldTrip.id);
    assert.equal(current.tripNo, oldTrip.tripNo + 1);
    assert.equal(current.vehicleNo, 'P51-NEW');
    assert.equal(current.status, 'loading');
    const list = tripListSchema.parse((await c.web.get(`/api/v1${c.path}/trips`).expect(200)).body.data);
    assert.equal(list.items.length, 2);
    assert.equal(list.items[0]?.status, 'cancelled');
    assert.equal(list.items[0]?.cancelReason, '司机换车');
    assert.equal(list.current?.id, current.id);
    const history = tripVehicleChangeListSchema.parse(
      (await c.web.get(`/api/v1${c.path}/trips/vehicle-changes`).expect(200)).body.data,
    );
    assert.equal(history.items.length, 1);
    assert.equal(history.items[0]?.oldTripNo, oldTrip.tripNo);
    assert.equal(history.items[0]?.oldVehicleNo, 'P51-FIX');
    assert.equal(history.items[0]?.newVehicleNo, 'P51-NEW');
    assert.equal(Number((await c.db.get('SELECT COUNT(*) AS n FROM outbound_shipments'))?.n), 0);
    console.log('P51_FIX_VEHICLE old=cancelled new_trip=2 history=1');
  } finally {
    await c.dispose();
  }
});

test('P5-1 修复#7：clientKey 在正式加行后重放仍幂等', async () => {
  const c = await setup(1);
  try {
    await addProduct006(c.db);
    const started = tripListSchema.parse(
      (await c.send(`${c.path}/trips`, { ...versions(c.order) }).expect(200)).body.data,
    );
    const tripId = started.current!.id;
    const first = await c.send(`${c.path}/trips/${tripId}/pending-items`, {
      productCode: 'ACR-006',
      barcode: 'NEW-006-1',
      clientKey: 'ck-fix',
    });
    assert.equal(first.status, 200, JSON.stringify(first.body));
    const added = await c.send(`${c.path}/plan-changes`, {
      ...versions(c.order),
      reason: '追加 006 行',
      changes: [{ kind: 'add_line', productCode: 'ACR-006', plannedPackages: 1, plannedWeightGrams: 300000 }],
    });
    assert.equal(added.status, 200, JSON.stringify(added.body));
    const replay = await c.send(`${c.path}/trips/${tripId}/pending-items`, {
      productCode: 'ACR-006',
      barcode: 'NEW-006-1',
      clientKey: 'ck-fix',
    });
    assert.equal(replay.status, 200, JSON.stringify(replay.body));
    assert.equal(replay.body.data.id, first.body.data.id);
    assert.equal(
      Number((await c.db.get("SELECT COUNT(*) AS n FROM outbound_pending_items WHERE client_key='ck-fix'"))?.n),
      1,
    );
    console.log('P51_FIX_CLIENT_KEY replay=200 same_id=true');
  } finally {
    await c.dispose();
  }
});
