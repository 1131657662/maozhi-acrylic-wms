import { test } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { detailSchema, pendingItemListSchema, pendingItemSchema, tripListSchema } from '@wms/contracts';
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

async function setup(lines = 2) {
  const c = await fixture();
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
    vehicleNo: 'P51-PLAN',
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

async function inventory(db: Database) {
  return {
    stock: await db.all('SELECT product_code,packages,weight_tonnes FROM stock_aggregate ORDER BY product_code'),
    journal: await db.get('SELECT COUNT(*) AS n FROM stock_journal'),
    shipments: await db.all('SELECT order_line_id,packages,weight_grams FROM outbound_shipment_lines ORDER BY id'),
  };
}

test('P5-1 计划变更：加量/减量/新增 006 行保留原行与已确认趟次，低于已发 422', async () => {
  const c = await setup();
  try {
    await addProduct006(c.db);
    await c
      .send(`${c.path}/confirm`, {
        ...versions(c.order),
        lines: [
          { lineId: c.order.lines[0]!.id, actualPackages: 4, actualWeightGrams: 1200000 },
          {
            lineId: c.order.lines[1]!.id,
            lineDisposition: 'not_shipped',
            actualPackages: null,
            actualWeightGrams: null,
          },
        ],
      })
      .expect(200);
    const before = await c.current();
    const shipmentBefore = await c.db.all('SELECT * FROM outbound_shipment_lines ORDER BY id');
    const below = await c.send(`${c.path}/plan-changes`, {
      ...versions(before),
      reason: '减到低于已发',
      changes: [{ kind: 'decrease_line', lineId: before.lines[0]!.id, plannedPackages: 3, plannedWeightGrams: 900000 }],
    });
    assert.equal(below.status, 422);
    assert.equal(below.body.code, 'PLAN_BELOW_SHIPPED');
    const changed = await c.send(`${c.path}/plan-changes`, {
      ...versions(before),
      reason: '通知取消两款并追加 006',
      changes: [
        { kind: 'increase_line', lineId: before.lines[0]!.id, plannedPackages: 12, plannedWeightGrams: 3600000 },
        { kind: 'decrease_line', lineId: before.lines[1]!.id, plannedPackages: 8, plannedWeightGrams: 2400000 },
        {
          kind: 'add_line',
          productCode: 'ACR-006',
          plannedPackages: 2,
          plannedWeightGrams: 600000,
          contractNo: 'HT-006',
        },
      ],
    });
    assert.equal(changed.status, 200, JSON.stringify(changed.body));
    assert.equal(changed.body.data.changeNo, 1);
    const order = detailSchema.parse(changed.body.data.order);
    assert.equal(order.lines.length, 3);
    assert.deepEqual(
      order.lines.map((line) => [line.origin, line.plannedPackages, line.plannedWeightGrams]),
      [
        ['plan', 12, 3600000],
        ['plan', 8, 2400000],
        ['added', 2, 600000],
      ],
    );
    assert.equal(order.lines[0]?.actualPackages, 4);
    assert.deepEqual(await c.db.all('SELECT * FROM outbound_shipment_lines ORDER BY id'), shipmentBefore);
    assert.deepEqual(
      (await c.db.all('SELECT operation,after_packages FROM outbound_plan_change_lines ORDER BY id')).map((row) => [
        row.operation,
        Number(row.after_packages),
      ]),
      [
        ['increase_line', 12],
        ['decrease_line', 8],
        ['add_line', 2],
      ],
    );
    const inventoryBefore = await inventory(c.db);
    const line2 = order.lines[1]!;
    const closed = await c.send(`${c.path}/lines/${line2.id}/end-pending`, {
      ...versions(order),
      reason: '上游取消 B 款余量',
    });
    assert.equal(closed.status, 200, JSON.stringify(closed.body));
    const afterClose = detailSchema.parse(closed.body.data.order);
    const line2After = afterClose.lines.find((line) => line.id === line2.id)!;
    assert.equal(line2After.pendingClosed, true);
    assert.equal(line2After.remainingPackages, 0);
    assert.equal(line2After.plannedPackages, 8);
    assert.deepEqual(await inventory(c.db), inventoryBefore);
    const closure = await c.db.get('SELECT cancelled_packages,cancelled_weight_grams,reason FROM outbound_line_closures');
    assert.deepEqual(
      { ...closure, cancelled_weight_grams: Number(closure?.cancelled_weight_grams) },
      { cancelled_packages: 8, cancelled_weight_grams: 2400000, reason: '上游取消 B 款余量' },
    );
    const list = await c.web.get('/api/v1/web/lists/outbound').expect(200);
    assert.equal(list.body.data.items.find((item: { id: string }) => item.id === c.order.id)?.remainingPackages, 10);
    const records = await c.web.get(`/api/v1${c.path}/shipments`).expect(200);
    assert.equal(records.body.data.remainingPackages, 10);
    const shortClosed = await c.send(`${c.path}/short-close`, {
      ...versions(afterClose),
      reason: '上游整单取消剩余',
    });
    assert.equal(shortClosed.status, 200, JSON.stringify(shortClosed.body));
    assert.equal(shortClosed.body.data.status, 'short_closed');
    assert.equal(Number((await c.db.get('SELECT COUNT(*) AS n FROM outbound_line_closures'))?.n), 3);
    console.log('P51_PLAN change=3 ledger=3 shipments_unchanged=1 closure=8/2400000 short_close=3');
  } finally {
    await c.dispose();
  }
});

test('P5-1 结束行待发：非最后一行可结束，最后一行 409；活动装车/低于已装拒绝', async () => {
  const c = await setup(2);
  try {
    const before = await c.current();
    const first = await c.send(`${c.path}/lines/${before.lines[0]!.id}/end-pending`, {
      ...versions(before),
      reason: '取消 A 款余量',
    });
    assert.equal(first.status, 200);
    const afterFirst = detailSchema.parse(first.body.data.order);
    const closedScan = await c.send(`${c.path}/scan-records`, {
      barcode: 'DEMO-032-11',
      productCode: 'ACR-032',
      lineId: afterFirst.lines[0]!.id,
      source: 'scanner',
    });
    assert.equal(closedScan.status, 409);
    assert.equal(closedScan.body.code, 'LINE_ALREADY_CLOSED');
    const last = await c.send(`${c.path}/lines/${afterFirst.lines[1]!.id}/end-pending`, {
      ...versions(afterFirst),
      reason: '取消最后一行',
    });
    assert.equal(last.status, 409);
    assert.equal(last.body.code, 'SHORT_CLOSE_ADMIN_REQUIRED');
    const order = await c.current();
    const session = await c.send(`${c.path}/work-sessions`, { newAttempt: true }).expect(200);
    const sessionId = session.body.data.list.session.id;
    await c
      .send(`${c.path}/work-sessions/${sessionId}/items`, {
        lineId: order.lines[1]!.id,
        barcode: null,
        unitWeightGrams: 300000,
        pieceCount: 5,
        entryMethod: 'manual',
      })
      .expect(200);
    const loaded = await c.current();
    const blocked = await c.send(`${c.path}/lines/${loaded.lines[1]!.id}/end-pending`, {
      ...versions(loaded),
      reason: '已有装车仍结束',
    });
    assert.equal(blocked.status, 409);
    assert.equal(blocked.body.code, 'LINE_HAS_ACTIVE_ITEMS');
    const belowLoaded = await c.send(`${c.path}/plan-changes`, {
      ...versions(loaded),
      reason: '减到低于已装',
      changes: [{ kind: 'decrease_line', lineId: loaded.lines[1]!.id, plannedPackages: 4, plannedWeightGrams: 1200000 }],
    });
    assert.equal(belowLoaded.status, 422);
    assert.equal(belowLoaded.body.code, 'PLAN_BELOW_LOADED');
    console.log('P51_END first=200 last=409 active_items=409 below_loaded=422');
  } finally {
    await c.dispose();
  }
});

test('P5-1 006 待归行：未归行不可确认，正式加行后归行并只扣 006 实际量', async () => {
  const c = await setup(1);
  try {
    await addProduct006(c.db);
    const stockBefore = await c.db.all(
      'SELECT product_code,packages,weight_tonnes FROM stock_aggregate ORDER BY product_code',
    );
    const order = c.order;
    const started = tripListSchema.parse(
      (await c.send(`${c.path}/trips`, { ...versions(order) }).expect(200)).body.data,
    );
    const tripId = started.current!.id;
    const pending = await c.send(`${c.path}/trips/${tripId}/pending-items`, {
      productCode: 'ACR-006',
      barcode: 'NEW-006-1',
    });
    assert.equal(pending.status, 200, JSON.stringify(pending.body));
    const pendingItem = pendingItemSchema.parse(pending.body.data);
    assert.equal(pendingItem.status, 'pending');
    assert.equal(pendingItem.weightGrams, 300000);
    const list = pendingItemListSchema.parse(
      (await c.web.get(`/api/v1${c.path}/trips/${tripId}/pending-items`).expect(200)).body.data,
    );
    assert.equal(list.totals[0]?.pendingPieces, 1);
    const early = await c.send(`${c.path}/confirm`, {
      ...versions(started),
      tripId,
      lines: [{ lineId: order.lines[0]!.id, actualPackages: 1, actualWeightGrams: 300000 }],
    });
    assert.equal(early.status, 422);
    assert.equal(early.body.code, 'PENDING_ITEMS_UNASSIGNED');
    const added = await c.send(`${c.path}/plan-changes`, {
      ...versions(started),
      reason: '正式追加 006',
      changes: [{ kind: 'add_line', productCode: 'ACR-006', plannedPackages: 1, plannedWeightGrams: 300000 }],
    });
    assert.equal(added.status, 200, JSON.stringify(added.body));
    const afterAdd = detailSchema.parse(added.body.data.order);
    const line006 = afterAdd.lines.find((line) => line.productCode === 'ACR-006')!;
    const assigned = await c.send(`${c.path}/trips/${tripId}/pending-items/${pendingItem.id}/assign`, {
      lineId: line006.id,
    });
    assert.equal(assigned.status, 200, JSON.stringify(assigned.body));
    assert.equal(assigned.body.data.status, 'assigned');
    assert.deepEqual(
      await c.db.all('SELECT product_code,packages,weight_tonnes FROM stock_aggregate ORDER BY product_code'),
      stockBefore,
    );
    const wrongDisposition = await c.send(`${c.path}/confirm`, {
      ...versions(afterAdd),
      tripId,
      lines: [
        { lineId: order.lines[0]!.id, actualPackages: 1, actualWeightGrams: 300000 },
        {
          lineId: line006.id,
          lineDisposition: 'not_shipped',
          actualPackages: null,
          actualWeightGrams: null,
        },
      ],
    });
    assert.equal(wrongDisposition.status, 422);
    assert.equal(wrongDisposition.body.code, 'PENDING_ITEMS_NOT_SHIPPED');
    const confirmed = await c.send(`${c.path}/confirm`, {
      ...versions(afterAdd),
      tripId,
      lines: [
        { lineId: order.lines[0]!.id, lineDisposition: 'not_shipped', actualPackages: null, actualWeightGrams: null },
        { lineId: line006.id, actualPackages: 1, actualWeightGrams: 300000 },
      ],
    });
    assert.equal(confirmed.status, 200, JSON.stringify(confirmed.body));
    assert.deepEqual(
      await c.db.all('SELECT product_code,packages,weight_tonnes FROM stock_aggregate ORDER BY product_code'),
      [
        { product_code: 'ACR-006', packages: 9, weight_tonnes: '2.7000' },
        { product_code: 'ACR-032', packages: 200, weight_tonnes: '60.0000' },
      ],
    );
    const shipment = await c.db.all(
      `SELECT l.product_code,sl.line_disposition,sl.packages FROM outbound_shipment_lines sl
       JOIN outbound_lines l ON l.id=sl.order_line_id ORDER BY sl.id`,
    );
    assert.deepEqual(
      shipment.map((row) => [row.product_code, row.line_disposition, Number(row.packages)]),
      [
        ['ACR-032', 'not_shipped', 0],
        ['ACR-006', 'shipped', 1],
      ],
    );
    console.log('P51_006 pending=1 unassigned=422 added=1 assigned=1 stock_006=9/2.7000');
  } finally {
    await c.dispose();
  }
});

test('P5-1 仓管员可改计划/结束非最后一行；待归行商品已在计划 422', async () => {
  const c = await setup(2);
  try {
    await c.web
      .post('/api/v1/accounts')
      .set('Origin', 'http://127.0.0.1:5173')
      .send({ username: 'p51op', displayName: 'P5-1 仓管员', password: 'Operator12345', role: 'operator' })
      .expect(200);
    await c.web.post('/api/v1/auth/logout').expect(200);
    await c.web
      .post('/api/v1/auth/login')
      .send({ username: 'p51op', password: 'Operator12345', channel: 'web' })
      .expect(200);
    const order = c.order;
    const increased = await c.send(`${c.path}/plan-changes`, {
      ...versions(order),
      reason: '仓管员加量',
      changes: [{ kind: 'increase_line', lineId: order.lines[0]!.id, plannedPackages: 11, plannedWeightGrams: 3300000 }],
    });
    assert.equal(increased.status, 200);
    const after = detailSchema.parse(increased.body.data.order);
    const ended = await c.send(`${c.path}/lines/${after.lines[0]!.id}/end-pending`, {
      ...versions(after),
      reason: '仓管员结束 A 款',
    });
    assert.equal(ended.status, 200);
    const afterEnd = detailSchema.parse(ended.body.data.order);
    const last = await c.send(`${c.path}/lines/${afterEnd.lines[1]!.id}/end-pending`, {
      ...versions(afterEnd),
      reason: '仓管员结束最后一行',
    });
    assert.equal(last.status, 409);
    assert.equal(last.body.code, 'SHORT_CLOSE_ADMIN_REQUIRED');
    const started = tripListSchema.parse(
      (await c.send(`${c.path}/trips`, { ...versions(afterEnd) }).expect(200)).body.data,
    );
    const duplicate = await c.send(`${c.path}/trips/${started.current!.id}/pending-items`, {
      productCode: 'ACR-032',
      unitWeightGrams: 300000,
    });
    assert.equal(duplicate.status, 422);
    assert.equal(duplicate.body.code, 'PENDING_ITEM_PRODUCT_IN_PLAN');
    console.log('P51_ROLE operator_plan=200 operator_end=200 last=409 product_in_plan=422');
  } finally {
    await c.dispose();
  }
});

test('P5-1 一次计划变更可同时结束一行余量并给保留行加量', async () => {
  const c = await setup(2);
  try {
    const order = c.order;
    const changed = await c.send(`${c.path}/plan-changes`, {
      ...versions(order),
      reason: '一行取消、一行加量',
      changes: [
        { kind: 'end_pending', lineId: order.lines[0]!.id },
        { kind: 'increase_line', lineId: order.lines[1]!.id, plannedPackages: 12, plannedWeightGrams: 3600000 },
      ],
    });
    assert.equal(changed.status, 200, JSON.stringify(changed.body));
    const after = detailSchema.parse(changed.body.data.order);
    assert.equal(after.lines[0]?.pendingClosed, true);
    assert.equal(after.lines[0]?.remainingPackages, 0);
    assert.equal(after.lines[1]?.plannedPackages, 12);
    assert.equal(after.lines[1]?.remainingPackages, 12);
    assert.equal(Number((await c.db.get('SELECT COUNT(*) AS n FROM outbound_line_closures'))?.n), 1);
    const operations = (
      await c.db.all('SELECT operation FROM outbound_plan_change_lines ORDER BY id')
    ).map((row) => String(row.operation));
    assert.ok(operations.includes('end_pending'));
    assert.ok(operations.includes('increase_line'));
    console.log('P51_COMBINED end_pending=1 increase=12 one_save=true');
  } finally {
    await c.dispose();
  }
});
